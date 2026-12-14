const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { once } = require('node:events')
const { spawnSync } = require('node:child_process')
const {
  id,
  decode,
  newSeed,
  seal,
  open,
  protect,
  restore,
} = require('../core/crypto.cjs')
const { routes, parse } = require('../core/transport.cjs')
const Host = require('../core/host.cjs'),
  Store = require('../core/store.cjs'),
  Client = require('../core/client.cjs')
const relay = require('../host/relay.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const wait = async (fn) => {
  for (let i = 0; i < 800; i++) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 15))
  }
  throw Error('Timeout ' + fn)
}
async function setup(t, extra = {}) {
  const owner = newSeed()
  const h = await new Host(db(), {
    owner: id(owner),
    name: 'Test',
    seed: newSeed(),
    bind: '127.0.0.1',
    ...extra,
  }).start()
  t.after(() => h.stop())
  const route = parse(h.makeInvite(1, 30))
  route.hosts = route.hosts.slice(-1)
  const client = (seed = newSeed(), r = route, prefs = {}) => {
    const c = new Client(db(), seed, { name: 'Member' }, r, prefs).start()
    t.after(() => c.stop())
    return c
  }
  return { owner, h, route, client }
}
test('signature, recipient isolation, tamper detection, cross-network denial and backup authentication', () => {
  const a = newSeed(),
    b = newSeed(),
    network = id(newSeed())
  const envelope = seal(a, network, 'room', 'message', '', [id(a), id(b)], {
    text: 'confidential',
  })
  assert.equal(open(b, network, envelope).text, 'confidential')
  assert.throws(() => open(newSeed(), network, envelope))
  assert.throws(() => open(a, id(a), envelope))
  envelope.data.room = 'other'
  assert.throws(() => open(a, network, envelope))
  const data = protect({ a, b }, 'my passphrase')
  assert.deepEqual(restore(data, 'my passphrase'), { a, b })
  assert.throws(() => restore(data, 'bad password'))
  data[48] ^= 1
  assert.throws(() => restore(data, 'my passphrase'))
  assert.throws(() => parse('gnode://join/bad'))
})
test('durable database schema, abrupt process exit and backup migration', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnode-db-'))
  const file = path.join(dir, 'x.sqlite'),
    key = newSeed()
  const child = spawnSync(
    process.execPath,
    [
      '-e',
      `const Store=require('./core/store.cjs')
 const db=new Store(process.env.FILE,Buffer.from(process.env.KEY,'base64url'))
 db.set('profile',{name:'private content'})
 db.append('test','id',{text:'private content'})
 process.exit(17)`,
    ],
    { env: { ...process.env, FILE: file, KEY: key } },
  )
  assert.equal(child.status, 17)
  const database = new Store(file, decode(key))
  assert.equal(database.get('profile').name, 'private content')
  assert.equal(database.append('test', 'id', {}), 0)
  const copy = db()
  copy.import(
    restore(
      protect(database.export(), 'a strong password'),
      'a strong password',
    ),
  )
  assert.equal(copy.event('test', 'id').text, 'private content')
  database.close()
  assert(!fs.readFileSync(file).includes('private content'))
  assert.throws(() => new Store(file, decode(newSeed())).get('profile'))
})
test('host backup and restore into fresh storage, reconnect and replay history', async (t) => {
  const { owner, h, client, route } = await setup(t)
  const a = client(owner)
  await wait(() => a.status === 'Connected')
  const msg = a.post(h.m.channels[0].id, { text: 'from backup' })
  await wait(() => a.messages.has(msg))
  const snapshot = restore(
    protect({ db: h.db.export(), opts: h.opts }, 'network snapshot'),
    'network snapshot',
  )
  await a.stop()
  await h.stop()
  const restored = db()
  restored.import(snapshot.db)
  const h2 = await new Host(restored, snapshot.opts).start()
  t.after(() => h2.stop())
  const b = client(owner, route)
  await wait(() => b.messages.has(msg))
  assert.equal(b.messages.get(msg).text, 'from backup')
})
test('private channels, edit, pin, reaction, poll, role change, slow mode, delete, timeout', async (t) => {
  const { owner, h, client } = await setup(t)
  const a = client(owner),
    b = client(),
    other = client()
  await wait(
    () =>
      [a, b, other].every((c) => c.status === 'Connected') &&
      Object.keys(a.meta.members).length === 3,
  )
  const ch = await a.request('channel', {
    channel: { name: 'internal', type: 'text', private: true },
  })
  assert(!b.meta.channels.some((x) => x.id === ch))
  await assert.rejects(
    b.request('post', {
      event: seal(b.seed, h.key, ch, 'message', '', [b.me], { text: 'hidden' }),
    }),
    /unavailable/,
  )
  const role = await a.request('customRole', {
    name: 'Studio',
    post: true,
    voice: false,
    color: '#ffffff',
  })
  await a.request('role', { user: b.me, role })
  await a.request('channel', {
    id: ch,
    channel: { name: 'studio', type: 'text', allow: role },
  })
  await wait(() => b.meta.channels.some((x) => x.name === 'studio'))
  assert(!other.meta.channels.some((x) => x.name === 'studio'))
  await a.request('channel', {
    id: ch,
    channel: { name: 'updated', type: 'text', slow: 10 },
  })
  await a.request('move', { id: ch, up: true })
  await wait(() => b.meta.channels[1]?.name === 'updated')
  const uid = b.post(ch, { text: 'vote', poll: ['A', 'B'] })
  await wait(() => a.messages.has(uid))
  b.post(ch, { text: 'new' }, 'edit', uid)
  a.post(ch, { active: true }, 'pin', uid)
  a.post(ch, { active: true, text: '👍' }, 'reaction', uid)
  b.post(ch, { index: 1 }, 'vote', uid)
  await wait(() => {
    const m = other.messages.get(uid)
    return (
      m?.pin &&
      m.text === 'new' &&
      m.reactions['👍']?.length &&
      m.votes[b.me] === 1
    )
  })
  await assert.rejects(
    b.request('post', {
      event: seal(b.seed, h.key, ch, 'message', '', [b.me], { text: 'spam' }),
    }),
    /Slow/,
  )
  await assert.rejects(
    other.request('post', {
      event: seal(other.seed, h.key, ch, 'delete', uid, [other.me], {}),
    }),
    /author/,
  )
  await a.request('role', { user: b.me, role: 'reader' })
  await assert.rejects(
    b.request('voice', { room: h.m.channels.at(-1).id }),
    /denied/,
  )
  await a.request('timeout', { user: other.me })
  await assert.rejects(
    other.request('post', {
      event: seal(other.seed, h.key, ch, 'message', '', [other.me], {}),
    }),
    /timed out/,
  )
  a.post(ch, {}, 'delete', uid)
  await wait(() => !b.messages.has(uid))
  await a.request('remove', { id: ch })
  assert(!h.m.channels.some((x) => x.id === ch))
})
test('relay-only route, standard fallback, Tor fail-closed rules', async (t) => {
  const { owner, h, route, client } = await setup(t)
  const server = relay(0, route.hosts[0], '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const proxy = '127.0.0.1:' + server.address().port
  const options = { mode: 'relay', relay: proxy, internet: true }
  assert.deepEqual(routes(route, options), [
    { relay: { host: '127.0.0.1', port: server.address().port } },
  ])
  assert.throws(() => routes(route, { mode: 'relay' }))
  assert.throws(() => routes(route, { mode: 'tor' }))
  assert.deepEqual(routes(route, { mode: 'tor', onion: 'abc.onion:1234' }), [
    { tor: { host: 'abc.onion', port: 1234 } },
  ])
  const a = client(owner, route, options),
    b = client(
      newSeed(),
      { ...route, hosts: [{ host: '127.0.0.1', port: 1 }] },
      { relay: proxy },
    )
  await wait(() => b.status === 'Connected' && a.meta.members[b.me])
  assert.equal(a.via, 'Relay')
  assert.equal(b.via, 'Relay')
  const uid = a.post(h.m.channels[0].id, { text: 'relayed' })
  await wait(() => b.messages.has(uid))
})
test('signed LAN discovery, friend requests, group direct messages and bot replies', async (t) => {
  const { owner, h, client } = await setup(t)
  const { advertise, discover } = require('../core/discovery.cjs')
  const udp = await advertise(h, 0, '127.0.0.1')
  t.after(() => udp.close())
  const found = await discover(udp.address().port, '127.0.0.1')
  assert.equal(found[0].key, h.key)
  const a = client(owner),
    b = client(newSeed(), parse(found[0].link)),
    c = client()
  await wait(() =>
    [a, b, c].every(
      (x) =>
        x.status === 'Connected' && Object.keys(x.meta.members).length === 3,
    ),
  )
  await a.request('friend', { user: b.me, note: 'Hello' })
  await wait(() => b.meta.social?.length === 1)
  await b.request('friend', { user: a.me, action: 'accept' })
  await wait(() => a.meta.social[0].accepted)
  assert.deepEqual(c.meta.social, [])
  const dm = 'dm:' + [a.me, b.me, c.me].sort().join(',')
  const uid = b.post(dm, { text: 'all three' })
  await wait(() => a.messages.has(uid) && c.messages.has(uid))
  const bot = require('node:child_process').spawn(
    process.execPath,
    ['examples/bot.cjs'],
    {
      env: { ...process.env, BOT_SEED: newSeed(), GNODE_INVITE: found[0].link },
      stdio: 'ignore',
      windowsHide: true,
    },
  )
  t.after(() => bot.kill())
  await wait(() => Object.keys(a.meta.members).length === 4)
  const msg = a.post(a.meta.channels[0].id, { text: '/ping' })
  await wait(() =>
    [...a.messages.values()].some((x) => x.reply === msg && x.text === 'Pong!'),
  )
})
test('isolated HyperDHT bootstrap and key discovery over UDP', async (t) => {
  const swarm = await require('hyperdht/testnet')(4)
  t.after(() => swarm.destroy())
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const { owner, h, route, client } = await setup(t, {
    internet: true,
    bootstrap,
  })
  await wait(() => h.announced)
  const a = client(
    owner,
    { ...route, hosts: [] },
    { internet: true, bootstrap },
  )
  await wait(() => a.status === 'Connected')
  assert.equal(a.via, 'HyperDHT')
  const uid = a.post(h.m.channels[0].id, { text: 'over DHT' })
  await wait(() => a.messages.has(uid))
})
