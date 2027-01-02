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
test('Game activity is a transient roster update and clears when the device disconnects', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(() => a.meta?.members[b.me] && b.status === 'Connected')
  await b.request('gameActivity', { game: 'Terraria' })
  await wait(() => a.meta.members[b.me].game === 'Terraria')
  assert.equal(h.m.members[b.me].game, undefined)
  await assert.rejects(b.request('gameActivity', { game: 'x'.repeat(70) }))
  await b.request('gameActivity', { game: '' })
  await wait(() => !a.meta.members[b.me].game)
  await b.request('gameActivity', { game: 'Rust' })
  await wait(() => a.meta.members[b.me].game === 'Rust')
  b.stop()
  await wait(() => !a.meta.members[b.me].game)
})

test('Only the owner can request a public page signature over a Network connection', async (t) => {
  const { client, owner, h } = await setup(t)
  const pages = require('../core/public-page.cjs')
  const { verify } = require('../core/crypto.cjs')
  const a = client(owner),
    b = client()
  await wait(() => [a, b].every((c) => c.status === 'Connected'))
  h.opts.internet = true
  h.m.listed = true
  const page = {
    action: 'publish',
    slug: 'my-club',
    fragment: pages.fragment({ v: 1, key: h.key, name: h.m.name }),
  }
  await assert.rejects(b.request('pageProof', page), /owner/)
  const { data, sig } = await a.request('pageProof', page)
  assert(verify(h.key, data, sig))
  assert.equal(data[5], page.fragment)
  h.m.listed = false
  await assert.rejects(a.request('pageProof', page), /public access/)
  const removal = await a.request('pageProof', { ...page, action: 'unpublish' })
  assert(verify(h.key, removal.data, removal.sig))
  assert.equal(removal.data[5], '')
})
test('Network device approvals, encrypted sync and revocation', async (t) => {
  const { client, owner, h, route } = await setup(t)
  const a = client(owner),
    b = client(owner)
  await wait(() => [a, b].every((c) => c.status === 'Connected'))
  const { online, current } = await a.request('devices', { action: 'list' })
  assert.equal(online.length, 2)
  const target = online.find((k) => k !== current)
  await a.request('devices', { action: 'update', previous: [], ids: online })
  const key = h.key + h.m.channels[0].id
  await a.request('syncDevice', {
    action: 'send',
    target,
    data: {
      theme: 'dark',
      turnPass: 'never',
      drafts: { [key]: { text: 'hello' }, other: 'no' },
    },
  })
  assert.deepEqual((await b.request('syncDevice', { action: 'get' })).data, {
    theme: 'dark',
    drafts: { [key]: { text: 'hello' } },
  })
  let changed
  b.on('syncPrefs', (d) => {
    changed = d
  })
  await b.request('syncDevice', { action: 'auto', enable: true, data: {} })
  await a.request('syncDevice', {
    action: 'send',
    target,
    data: { theme: 'light' },
  })
  await wait(() => changed?.theme === 'light')
  await b.request('syncDevice', { action: 'auto', enable: false })
  await a.request('devices', {
    action: 'update',
    previous: online,
    ids: [current],
  })
  const denied = client(owner)
  await wait(() => denied.status === 'Denied')
  assert.equal(h.m.owner, a.me)
})
test('Moving a live call requires an explicit takeover and retains attendance', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client(owner),
    other = client()
  await wait(() => [a, b, other].every((c) => c.status === 'Connected'))
  const room = h.m.channels.find((x) => x.type === 'voice').id
  await a.request('voice', { room })
  await other.request('voice', { room })
  await assert.rejects(b.request('voice', { room }), /other device/)
  await assert.rejects(b.request('voice', { room: 'wrong', takeover: true }))
  assert.equal(a.activeVoice, room)
  const switched = once(a, 'voiceSwitch'),
    reset = once(other, 'voiceSwitch')
  await b.request('voice', { room, takeover: true })
  assert.equal((await switched)[0].user, a.me)
  assert.equal((await reset)[0].user, a.me)
  assert.equal(a.activeVoice, null)
  await a.request('voice', {})
  assert.equal(b.activeVoice, room)
  assert.equal([...h.clients].filter((s) => s.voice === room).length, 2)
})
test('Approved workspace sync keeps private hosts and device permissions local', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client(owner)
  await wait(() => [a, b].every((c) => c.status === 'Connected'))
  const { online } = await a.request('devices', { action: 'list' })
  const key = id(newSeed()),
    joined = [],
    draft = key + 'general'
  const first = {
    theme: 'dark',
    turnPass: 'secret',
    drafts: { [draft]: 'hello' },
  }
  const second = { drafts: {} }
  for (const [c, prefs] of [
    [a, first],
    [b, second],
  ]) {
    c.workspace = {
      prefs: () => prefs,
      clients: new Map(),
      hosts: new Map(),
      join: (r) => joined.push(r),
    }
    c.on('syncPrefs', (data) => Object.assign(prefs, data))
  }
  a.workspace.clients.set(key, {
    key,
    meta: { members: { [a.me]: {} } },
    prefs: { internet: true },
    route: { publicDht: true, code: 'never' },
    after: 42,
  })
  await assert.rejects(
    a.request('syncDevice', { action: 'workspace', enable: true }),
  )
  await a.request('devices', { action: 'update', previous: [], ids: online })
  for (const c of [a, b]) {
    await c.request('syncDevice', { action: 'workspace', enable: true })
    await require('../core/workspace-sync.cjs').tick(c)
  }
  assert.deepEqual(joined, [
    { key, hosts: [], publicDht: true, internet: true, historyThrough: 42 },
  ])
  assert.equal(second.theme, 'dark')
  assert.equal(second.drafts[draft].text, 'hello')
  assert.equal(second.turnPass, undefined)
  const packet = h.db.get(
    'workspace:' + h.key + ':' + a.me + ':' + id(a.deviceSeed),
  )
  assert(!JSON.stringify(packet).includes('hello'))
  await a.request('syncDevice', { action: 'workspace', enable: false })
  assert(!h.db.get('workspace:' + h.key + ':' + a.me + ':' + id(a.deviceSeed)))
})
test('Adaptive power and Mesh load keep calls live while avoiding exhausted peers', () => {
  const power = require('../core/mobile-power.cjs'),
    balance = require('../core/balance.cjs')
  const c = { attempt: 10, pool: {} },
    p = {
      background: true,
      hosts: new Map(),
      prefs: {},
      level: 10,
      web: { enabled: () => false },
    }
  c.powerMode = power.mode(p, c)
  assert.equal(power.delay(c, 1), 90000)
  c.activeVoice = 'voice'
  assert.equal(power.mode(p, c), 'normal')
  const pool = { budget: { used: 99 * 1048576, config: { daily: 100 } }, c }
  assert.equal(balance.pressure(pool, []), 4)
  assert(!balance.available({ slots: 10, load: 1, pressure: 4 }))
  assert(
    balance.score({ key: 'a', slots: 10, load: 2, pressure: 3 }, 'me') >
      balance.score({ key: 'b', slots: 10, load: 4 }, 'me'),
  )
})
test('Encrypted downloads resume across clients and accept the 2 GiB boundary', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(() => [a, b].every((c) => c.status === 'Connected'))
  const parts = require('../core/parts.cjs'),
    room = h.m.channels[0].id,
    count = 8192,
    hash = 'b'.repeat(64)
  const { key } = await a.request('transferPart', {
    room,
    action: 'progress',
    count,
    hash,
  })
  const file = { id: key, count, size: 2 ** 31, hash, name: 'document' }
  assert(parts.valid(file))
  assert(!parts.valid({ ...file, count: count + 1, size: file.size + 1 }))
  await a.request('transferPart', {
    key,
    room,
    action: 'put',
    count,
    index: 0,
    content: 'YWJj',
  })
  const args = {
    author: a.me,
    room,
    key,
    count,
    hash,
    index: 0,
    action: 'get',
    resume: true,
  }
  assert.equal((await b.request('transferPart', args)).content, 'YWJj')
  const fresh = new Client(b.db, b.seed, b.profile, b.route)
  assert.equal((await fresh.request('transferPart', args)).content, 'YWJj')
  await fresh.request('transferPart', { ...args, action: 'clearDownload' })
  await assert.rejects(fresh.request('transferPart', args))
  await fresh.stop()
})
test('Network tools check authorization, transfer chunks, purge timers and pause joins', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(() =>
    [a, b].every(
      (c) =>
        c.status === 'Connected' && Object.keys(c.meta.members).length === 2,
    ),
  )
  const room = h.m.channels[0].id
  await assert.rejects(
    b.request('studio', { action: 'raid', limit: 3, minutes: 10 }),
  )
  await b.request('studio', { action: 'nickname', user: b.me, name: 'Pilot' })
  assert.equal(h.m.members[b.me].nickname, 'Pilot')
  await a.request('studio', {
    action: 'event',
    title: 'Group chat',
    at: Date.now() + 90000,
  })
  const event = h.m.studio.events[0].id
  await b.request('studio', { action: 'rsvp', event, going: true })
  assert.deepEqual(h.m.studio.events[0].going, [a.me, b.me])
  const args = { room, count: 1, hash: 'a'.repeat(64), action: 'progress' }
  const { key, next } = await b.request('transferPart', args)
  assert.equal(next, 0)
  const content = Buffer.from('test').toString('base64')
  await b.request('transferPart', {
    ...args,
    action: 'put',
    index: 0,
    key,
    content,
  })
  assert.equal((await b.request('transferPart', args)).next, 1)
  assert.equal(
    (
      await a.request('transferPart', {
        ...args,
        action: 'get',
        key,
        index: 0,
        author: b.me,
      })
    ).content,
    content,
  )
  const mid = b.post(room, { text: 'expires', expires: Date.now() + 1800 })
  await wait(() => a.messages.has(mid))
  assert.ok(!h.db.event(h.scope, mid).event.data.shareText)
  await wait(() => !a.messages.has(mid))
  await a.request('studio', { action: 'raid', limit: 3, minutes: 10 })
  const other = client()
  await wait(() => other.status === 'Denied')
  assert.equal(b.status, 'Connected')
})
test('stage, playback and moderation stay in the selected voice channel', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client(),
    c = client()
  await wait(() =>
    [a, b, c].every(
      (x) =>
        x.status === 'Connected' && Object.keys(x.meta.members).length === 3,
    ),
  )
  const room = h.m.channels.find((k) => k.type === 'voice').id
  const studio = (c, action, args = {}) =>
    c.request('studio', { action, room, ...args })
  await a.request('voice', { room })
  await b.request('voice', { room })
  await studio(a, 'stage', { on: true })
  const muted = () =>
    require('../core/studio.cjs').voiceRule(h.m, b.me, room).muted
  assert.ok(muted())
  await studio(b, 'hand', { raise: true })
  await assert.rejects(studio(b, 'speaker', { user: b.me, on: true }))
  await studio(a, 'speaker', { user: b.me, on: true })
  assert.ok(!muted())
  await studio(a, 'voiceControl', { user: b.me, control: 'muted', on: true })
  assert.ok(muted())
  const seen = []
  b.on('activity', (d) => seen.push(d))
  c.on('activity', () => assert.fail('Playback sent outside the call'))
  await a.request('watch', { command: 'seek', time: 21, room })
  await wait(() => seen.length)
  assert.equal(seen[0].time, 21)
  await assert.rejects(c.request('watch', { command: 'seek', time: 21, room }))
  const { acceptsControl } = require('../core/watch.cjs')
  const movie = { id: 'current', duration: 30 }
  const peer = { connectionState: 'connected', watching: movie.id }
  const allowed = (action, time, user = b.me, id = movie.id) =>
    acceptsControl(a.meta, room, user, peer, movie, { action, time, id })
  await wait(() => a.meta.members[b.me].voice === room)
  assert(allowed('play'))
  assert(allowed('seek', 30))
  assert(!allowed('pause', 0, c.me))
  assert(!allowed('pause', 0, b.me, 'old'))
  assert(!allowed('stop'))
  for (const bad of [NaN, Infinity, -1, 31, '2']) assert(!allowed('seek', bad))
  peer.watching = null
  assert(!allowed('pause'))
  peer.watching = movie.id
  const audience = { name: 'Audience', voice: true, color: '#334455' }
  const limited = await a.request('customRole', {
    ...audience,
    watchPlayback: false,
  })
  await a.request('role', { user: b.me, roles: [limited] })
  await wait(() => a.meta.members[b.me].role === limited)
  assert(!allowed('play'))
  await a.request('updateRole', {
    id: limited,
    ...audience,
    name: 'Audience 2',
  })
  await wait(() => a.meta.roles[limited].name === 'Audience 2')
  assert(!allowed('play'))
  const dj = await a.request('customRole', {
    ...audience,
    name: 'DJ',
    watchPlayback: true,
  })
  await a.request('role', { user: b.me, roles: [limited, dj] })
  await wait(() => a.meta.members[b.me].extraRoles?.includes(dj))
  assert(allowed('pause'))
  await studio(a, 'voiceControl', { user: b.me, control: 'disconnect' })
  await wait(() => seen[1]?.type === 'move')
  assert.equal(seen[1].room, null)
})
test('reports are sealed to moderators, can be resolved and AutoMod applies before sending', async (t) => {
  const { client, h, owner } = await setup(t)
  const a = client(owner),
    b = client(),
    c = client()
  await wait(() =>
    [a, b, c].every(
      (x) =>
        x.status === 'Connected' && Object.keys(x.meta.members).length === 3,
    ),
  )
  const room = h.m.channels[0].id
  await a.request('automod', {
    words: 'bananas',
    invites: true,
    mentions: 3,
    burst: 3,
  })
  await wait(() => b.meta.community.filter)
  assert.throws(() => b.post(room, { text: 'BANANAS' }), /AutoMod/)
  const id = b.post(room, { text: 'example post' })
  await wait(() => c.messages.has(id))
  await c.request('report', { id, note: 'private report' })
  assert.ok(
    !JSON.stringify(h.db.get('reports:' + h.key)).includes('private report'),
  )
  await assert.rejects(b.request('reports'))
  const rows = await a.request('reports')
  assert.equal(rows[0].note, 'private report')
  await a.request('resolveReport', { id: rows[0].id })
  assert.deepEqual(await a.request('reports'), [])
})
test('encrypted read positions survive restart and merge across devices without leaking to members', async (t) => {
  const { client, route, h, owner } = await setup(t)
  const a = client(owner),
    phone = client(owner),
    other = client()
  await wait(
    () =>
      other.status === 'Connected' &&
      phone.status === 'Connected' &&
      a.meta?.members[other.me],
  )
  const key = h.key,
    room = h.m.channels[0].id,
    dm = 'dm:' + [a.me, other.me].sort().join(',')
  const { counts, mark } = require('../core/unread.cjs')
  const one = other.post(room, { text: 'One' }),
    two = other.post(dm, { text: 'Two' })
  await wait(() => a.messages.has(two) && phone.messages.has(two))
  assert.deepEqual(counts([a]), { [dm]: 1, [key + room]: 1 })
  await a.stop()
  const back = new Client(a.db, owner, a.profile, route).start()
  t.after(() => back.stop())
  assert.deepEqual(counts([back]), counts([phone]))
  await wait(() => back.status === 'Connected')
  mark([back], a.me, key, dm, { [key]: two })
  mark([phone], a.me, key, room, { [key]: one })
  await wait(() => !Object.keys(counts([back, phone])).length)
  const record = h.db.get('readState:' + key + ':' + a.me)
  assert(!JSON.stringify(record).includes(dm))
  assert.throws(() => open(other.seed, key, record))
  await assert.rejects(other.request('readState', { record }))
  const next = other.post(dm, { text: 'Next' })
  await wait(() => phone.messages.has(next))
  mark([phone], phone.me, key, dm, { [key]: two })
  assert.equal(counts([phone])[dm], 1)
  const third = client(owner)
  await wait(() => third.status === 'Connected')
  assert.deepEqual(counts([third]), { [dm]: 1 })
})
test('mutually approved friends message through a private DHT after the last Network disappears', async (t) => {
  const Friends = require('../core/friends.cjs')
  const swarm = await require('hyperdht/testnet')(5)
  const prefs = { bootstrap: '127.0.0.1:' + swarm.bootstrap[0].port, poll: 500 }
  const managers = []
  t.after(async () => {
    await Promise.all(managers.map((m) => m.stop()))
    await swarm.destroy()
  })
  const link = (c) => {
    const m = new Friends(
      c.db,
      { seed: c.seed, profile: c.profile },
      () => {},
      prefs,
    )
    managers.push(m)
    c.friends = m
    return m
  }
  const { client, h, owner } = await setup(t)
  const a = client(owner),
    b = client(),
    phone = client(owner)
  const first = link(a),
    second = link(b),
    third = link(phone)
  await wait(
    () =>
      a.meta?.members[b.me] &&
      phone.status === 'Connected' &&
      b.status === 'Connected',
  )
  await a.request('friend', { user: b.me, action: 'add' })
  await wait(() => b.meta.social?.length)
  assert.equal(first.channels.size, 0)
  await b.request('friend', { user: a.me, action: 'accept' })
  await wait(() => a.meta.social?.some((f) => f.accepted))
  assert(!h.m.social[0].offer)
  assert.equal(first.channels.size, 0)
  assert.throws(
    () => a.request('friend', { user: b.me, action: 'link' }),
    /trust/,
  )
  await a.request('friend', { user: b.me, action: 'link', trusted: true })
  await wait(() => b.meta.social?.some((f) => f.offer))
  await b.request('friend', { user: a.me, action: 'link', trusted: true })
  await wait(() => [first, second, third].every((m) => m.channels.size))
  const [x, y, z] = [first, second, third].map(
    (m) => [...m.channels.values()][0],
  )
  assert(!z.pair && !z.trusted)
  assert.throws(() => z.post(z.room, { text: 'paused' }))
  third.authorize({ key: z.key, room: z.room, allow: true })
  assert(!JSON.stringify(h.m.social).includes(x.contact.secret))
  await b.request('leave')
  await a.stop()
  await b.stop()
  await phone.stop()
  await h.stop()
  await wait(
    () =>
      x.status === 'Connected' &&
      y.status === 'Connected' &&
      z.status === 'Connected',
  )
  const msg = y.post(y.room, { text: 'No Network' })
  await wait(
    () => x.messages.has(msg) && z.messages.has(msg) && !y.pending.length,
  )
  assert.equal(x.messages.get(msg).text, 'No Network')
  assert.equal(x.reads.pending.size, 1)
  x.reads.mark(x.room)
  await wait(() => !z.reads.pending.size)
  await second.stop()
  await wait(() => x.status === 'Offline')
  const pending = x.post(x.room, { text: 'Queued offline' })
  assert.equal(x.pending.length, 1)
  const restored = link(b)
  const remote = [...restored.channels.values()][0]
  await wait(() => remote.messages.has(pending) && !x.pending.length)
  assert.equal(remote.messages.get(pending).text, 'Queued offline')
  assert.throws(() => x.post('dm:' + a.me, { text: 'Bad room' }))
  // Pairing and a full encrypted backup still work with zero memberships.
  a.db.set('identity', { seed: a.seed, profile: a.profile })
  const acct = require('../core/accounts.cjs'),
    backup = require('../core/recovery.cjs')
  const linked = db(),
    clone = db()
  acct.install(
    linked,
    acct.bundle(a.db.get('identity'), [], new Map(), new Map(), a.db),
    true,
    false,
  )
  assert.equal(linked.get('friendLinks')[0].tag, x.contact.tag)
  const snap = backup.snapshot(a.db, false, { history: true })
  backup.install(clone, true, snap)
  const recovered = new Friends(clone, clone.get('identity'), () => {}, {
    internet: false,
  })
  const local = [...recovered.channels.values()][0]
  assert.equal(local.messages.get(msg).text, 'No Network')
  assert.equal(local.reads.pending.size, 0)
  await recovered.stop()
  first.configure({ ...prefs, internet: false })
  assert(!x.pair)
  first.revokeTag(x.contact.tag, 'wrong-network')
  assert.equal(first.channels.size, 1)
  first.revokeTag(x.contact.tag, h.key)
  assert.equal(first.channels.size, 0)
})
test('dedicated manager authenticates local control, persists hosts and closes the claim after ownership', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnode-control-'))
  const openManager = () =>
    require('../host/manager.cjs')({ dir, port: 0, bind: '127.0.0.1' })
  let app = await openManager()
  t.after(async () => {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const url = () => new URL(app.url)
  const query = (data, origin = url().origin) =>
    fetch(url().origin + '/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + url().hash.slice(1),
        origin,
      },
      body: JSON.stringify(data),
    })
  const call = async (data) => {
    const result = await (await query(data)).json()
    assert(!result.error, result.error)
    return result
  }
  assert.equal(
    (await fetch(url().origin + '/api', { method: 'POST' })).status,
    403,
  )
  assert.equal(
    (await query({ op: 'status' }, 'https://invalid.example')).status,
    403,
  )
  const probe = require('node:net').createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  probe.close()
  const {
    hosts: [host],
  } = await call({ op: 'create', name: 'Local', auto: true, port })
  assert(host.online && !host.claimed)
  const key = host.key
  const route = parse((await call({ op: 'claim', key })).invite)
  route.hosts = [{ host: '127.0.0.1', port }]
  const person = new Client(db(), newSeed(), { name: 'Owner' }, route).start()
  t.after(() => person.stop())
  await wait(() => person.status === 'Connected')
  assert.equal(person.meta.owner, person.me)
  assert.equal((await query({ op: 'claim', key })).status, 400)
  await person.stop()
  await call({ op: 'restart', key })
  await app.close()
  app = await openManager()
  const {
    hosts: [back],
  } = await call({ op: 'status' })
  assert(back.online && back.claimed && back.key === key)
  await call({ op: 'stop', key })
})
test('Network guide, expressions, flair, rate limits and channel references are host scoped', async (t) => {
  const { h, owner, client } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(() => a.status === 'Connected' && b.status === 'Connected')
  const room = h.m.channels[0].id
  await assert.rejects(b.request('community', { rules: 'no' }))
  const role = await a.request('customRole', {
    name: 'Photos',
    color: '#9944ff',
    post: true,
    voice: true,
  })
  const powerful = await a.request('customRole', {
    name: 'Events',
    color: '#bb7599',
    post: true,
    voice: true,
    mentionEveryone: true,
  })
  await assert.rejects(a.request('community', { interests: [powerful] }))
  await a.request('community', {
    interests: [role],
    intro: 'Welcome',
    rules: 'Be nice',
    start: room,
    burst: 3,
  })
  await wait(() => b.meta.community?.rules)
  const cfg = b.meta.community
  const event = () =>
    seal(b.seed, h.key, room, 'message', '', [a.me, b.me], { text: 'hi' })
  await assert.rejects(b.request('post', { event: event() }), /rules/)
  await assert.rejects(b.request('guide', { revision: 'expired' }))
  await assert.rejects(
    b.request('guide', { revision: cfg.revision, interests: ['admin'] }),
  )
  await b.request('guide', { revision: cfg.revision, interests: [role] })
  assert.equal(h.m.members[b.me].role, role)
  await b.request('flair', { theme: 'tide', motto: 'Here' })
  await assert.rejects(b.request('expression', { name: 'bad' }))
  await assert.rejects(
    a.request('expression', {
      name: 'bad',
      src: 'https://example.invalid/remote',
      kind: 'emoji',
    }),
  )
  await a.request('expression', {
    kind: 'emoji',
    name: 'ok',
    src: 'data:image/png;base64,YQ==',
  })
  await wait(
    () => b.meta.community.assets?.length && a.meta.members[b.me]?.flair,
  )
  assert.equal(a.meta.members[b.me].flair.theme, 'tide')
  const asset = b.meta.community.assets[0]
  await a.request('expression', {
    kind: 'sound',
    name: 'zap',
    src: 'data:audio/wav;base64,YQ==',
  })
  const sound = h.m.community.assets.find((x) => x.name === 'zap')
  const change = {
    kind: 'editSound',
    id: sound.id,
    src: 'data:audio/wav;base64,Yg==',
  }
  await assert.rejects(b.request('expression', change))
  await assert.rejects(a.request('expression', { ...change, id: asset.id }))
  await assert.rejects(a.request('expression', { ...change, src: asset.src }))
  await a.request('expression', change)
  await wait(() =>
    b.meta.community.assets.some(
      (x) => x.id === sound.id && x.src === change.src && x.name === 'zap',
    ),
  )
  await a.request('expression', { remove: sound.id })
  const draft = require('../ui/mention-draft.cjs')
  const context = { ...b.meta, channel: b.meta.channels[0], me: b.me, room }
  const target = draft.suggestions(context, 'gen', '#')[0]
  assert.equal(target.id, room)
  assert.equal(
    draft.suggestions({ ...context, room: 'dm:x' }, 'gen', '#').length,
    0,
  )
  const chosen = draft.insertTag({ text: '#gen' }, 0, 4, target)
  const full = draft.insertTag(chosen.draft, chosen.caret, chosen.caret, asset)
  const uid = b.post(room, draft.messageBody(full.draft, context))
  await wait(() => a.messages.has(uid))
  assert.deepEqual(
    a.messages.get(uid).mentions.map((m) => m.id),
    [room, asset.id],
  )
  await b.request('post', { event: event() })
  await b.request('post', { event: event() })
  await assert.rejects(b.request('post', { event: event() }), /quickly/)
  await a.request('expression', { remove: asset.id })
  assert.equal(h.m.community.assets.length, 0)
})
test('join notices default to general, respect channel choices, and skip extra devices', async (t) => {
  const { owner, h, client } = await setup(t)
  const a = client(owner)
  await wait(() => a.status === 'Connected')
  const general = h.m.channels[0].id
  assert.equal(a.meta.welcomeRoom, general)
  assert.deepEqual(a.meta.welcomes, [])
  const b = client()
  await wait(() => b.status === 'Connected' && a.meta.welcomes.length === 1)
  assert.equal(a.meta.welcomes[0].room, general)
  const linked = client(b.seed)
  await wait(() => linked.status === 'Connected')
  assert.equal(h.m.welcomes.length, 1)
  assert.equal(linked.timeline(general).length, 1)
  const settings = (welcomeRoom) => ({ photo: '', welcomeRoom })
  await assert.rejects(b.request('networkPhoto', settings('')))
  await assert.rejects(a.request('networkPhoto', settings(h.m.channels[1].id)))
  const lobby = await a.request('channel', {
    channel: { name: 'lobby', type: 'text' },
  })
  await a.request('networkPhoto', settings(lobby))
  const c = client()
  await wait(() => c.status === 'Connected')
  assert.equal(c.meta.welcomes.length, 1)
  assert.equal(c.meta.welcomes[0].room, lobby)
  assert.equal(c.meta.welcomes[0].user, c.me)
  await a.request('networkPhoto', settings(''))
  const d = client()
  await wait(() => d.status === 'Connected')
  assert.equal(h.m.welcomes.length, 2)
  assert.equal(d.meta.welcomes.length, 0)
  await a.request('networkPhoto', settings(lobby))
  await a.request('channel', {
    id: lobby,
    channel: { name: 'lobby', type: 'text', private: true },
  })
  assert.equal(h.m.welcomeRoom, '')
  assert.equal(h.m.welcomes.length, 1)
  await assert.rejects(a.request('networkPhoto', settings(lobby)))
})

test('new members page signed channel text without replaying notifications or private history', async (t) => {
  const { owner, h, client } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(
    () =>
      a.meta?.members[b.me] &&
      b.meta?.members[a.me] &&
      b.status === 'Connected',
  )
  const room = h.m.channels[0].id
  const locked = await a.request('channel', {
    channel: { name: 'Staff', type: 'text', private: true },
  })
  await wait(() => a.meta.channels.some((x) => x.id === locked))
  const privateId = a.post(locked, { text: 'staff secret' })
  const dm = 'dm:' + [a.me, b.me].sort().join(',')
  const directId = a.post(dm, { text: 'personal' })
  const old = seal(owner, h.key, room, 'message', '', [a.me, b.me], {
    text: 'legacy',
  })
  await a.request('post', { event: old })
  const deleted = a.post(room, { text: 'removed' })
  const first = a.post(room, { text: 'first draft' })
  await wait(() => a.messages.has(first))
  a.post(room, {}, 'delete', deleted)
  a.post(room, { text: 'corrected' }, 'edit', first)
  const ids = []
  for (let n = 0; n < 26; n++) ids.push(b.post(room, { text: 'line ' + n }))
  const attachment = b.post(room, {
    text: 'caption',
    file: { name: 'photo.png', url: 'data:image/png;base64,YQ==' },
  })
  await wait(
    () =>
      a.messages.has(attachment) &&
      a.messages.get(first)?.edited &&
      !a.messages.has(deleted),
  )
  const newcomer = client()
  let alerts = 0
  newcomer.on('message', () => alerts++)
  await wait(() => newcomer.status === 'Connected')
  assert.equal(newcomer.history(dm), undefined)
  await assert.rejects(newcomer.request('history', { room: locked }))
  await assert.rejects(newcomer.request('history', { room: dm }))
  const cursor = newcomer.after
  newcomer.history(room)
  await wait(() => !newcomer.pages.get(room).loading)
  assert.equal(newcomer.messages.size, 25)
  assert.equal(newcomer.messages.get(attachment).file, undefined)
  assert.equal(newcomer.messages.get(attachment).text, 'caption')
  assert.equal(newcomer.pages.get(room).more, true)
  assert(!newcomer.messages.has(first))
  newcomer.history(room, true)
  await wait(() => !newcomer.pages.get(room).loading)
  assert.equal(newcomer.pages.get(room).more, false)
  assert.deepEqual([...newcomer.messages.keys()], [first, ...ids, attachment])
  assert.equal(newcomer.messages.get(first).text, 'corrected')
  for (const id of [privateId, directId, old.data.uid, deleted])
    assert(!newcomer.messages.has(id))
  assert.equal(newcomer.after, cursor)
  assert.equal(alerts, 0)
  assert(!h.db.event(h.scope, first).event.data.boxes[newcomer.me])
  assert(
    !JSON.stringify(h.historyIndex.get(room).byId.get(first)).includes(
      'corrected',
    ),
  )
  newcomer.post(room, { active: true, text: '+' }, 'reaction', first)
  await wait(() => a.messages.get(first).reactions['+']?.includes(newcomer.me))
  a.post(room, { text: 'latest' }, 'edit', first)
  await wait(() => newcomer.messages.get(first)?.text === 'latest')
  a.post(room, {}, 'delete', first)
  await wait(() => !newcomer.messages.has(first))
  await a.request('channel', {
    id: locked,
    channel: { name: 'Open', type: 'text', private: false },
  })
  await wait(() => newcomer.meta.channels.some((x) => x.id === locked))
  assert.deepEqual(await newcomer.request('history', { room: locked }), {
    entries: [],
  })
})

test('mentions remain private, use recipient IDs and are replaced on edit', async (t) => {
  const { owner, client, h } = await setup(t)
  const a = client(owner),
    b = client(),
    outsider = client()
  await wait(() =>
    [a, b, outsider].every(
      (c) => c.meta?.members[outsider.me] && c.meta.members[b.me],
    ),
  )
  const room = 'dm:' + [a.me, b.me].sort().join(',')
  const tag = { id: b.me, start: 0, end: 7 }
  const body = {
    text: '@Member hey',
    mentions: [tag, { ...tag, id: outsider.me }],
  }
  const uid = a.post(room, body)
  assert.deepEqual(a.outbox().find((m) => m.id === uid).mentions, [tag])
  const event = a.pending.find((p) => p.event.data.uid === uid).event
  assert(!JSON.stringify(event).includes('@Member'))
  assert.equal(event.data.mentions, undefined)
  assert.deepEqual(open(b.seed, h.key, event).mentions, [tag])
  await wait(() => b.messages.has(uid))
  assert.deepEqual(b.messages.get(uid).mentions, [tag])
  assert(!outsider.messages.has(uid))
  a.post(room, { text: '@Member hey' }, 'edit', uid)
  await wait(() => b.messages.get(uid).edited)
  assert.equal(b.messages.get(uid).mentions, undefined)
  const forged = seal(a.seed, h.key, room, 'message', '', [a.me, b.me], {
    text: '@Member hey',
    mentions: [
      null,
      { ...tag, id: outsider.me },
      { ...tag, end: 999 },
      { ...tag, start: 1 },
      tag,
      tag,
    ],
  })
  await a.request('post', { event: forged })
  await wait(() => b.messages.has(forged.data.uid))
  assert.deepEqual(b.messages.get(forged.data.uid).mentions, [tag])
})
test('group mentions enforce independent host grants across roles and exclude DMs and offline users', async (t) => {
  const { owner, client, h, route } = await setup(t)
  const a = client(owner),
    b = client(),
    c = client(),
    d = client()
  const people = [a, b, c, d]
  await wait(() =>
    people.every(
      (x) =>
        x.status === 'Connected' && people.every((p) => x.meta.members[p.me]),
    ),
  )
  const room = h.m.channels[0].id
  const tag = (kind, id = kind, label = kind) => ({
    text: '@' + label,
    mentions: [{ id, kind, start: 0, end: 1 + label.length }],
  })
  const everyone = tag('everyone'),
    here = tag('here')
  assert.throws(() => b.post(room, everyone), /permission/)
  assert.throws(
    () => a.post('dm:' + [a.me, b.me].sort().join(','), here),
    /permission/,
  )
  const inject = async (payload) => {
    const event = seal(
      b.seed,
      h.key,
      room,
      'message',
      '',
      people.map((x) => x.me),
      payload,
    )
    await b.request('post', { event })
    await wait(() => a.messages.has(event.data.uid))
    return a.messages.get(event.data.uid)
  }
  assert.equal((await inject(everyone)).mentions, undefined)
  const staff = await a.request('customRole', {
    name: 'Staff',
    color: '#112233',
    post: true,
    mentionHere: true,
  })
  const artist = await a.request('customRole', {
    name: 'Artist',
    color: '#aabbcc',
    mentionRoles: true,
  })
  await a.request('role', { user: b.me, roles: [staff, artist] })
  await a.request('role', { user: c.me, roles: [staff, artist] })
  await wait(() => b.meta.members[c.me].extraRoles?.includes(artist))
  assert.throws(() => b.post(room, everyone), /permission/)
  assert.equal((await inject(everyone)).mentions, undefined)
  const role = b.post(room, tag('role', artist, 'Artist'))
  await wait(() => people.every((x) => x.messages.has(role)))
  const hit = (x, id) => x.messages.get(id).mentions[0].hit
  assert(hit(c, role))
  assert(!hit(b, role))
  assert(!hit(d, role))
  assert(!hit(a, role))
  const stored = h.db.event(h.scope, role)
  assert(!JSON.stringify(stored).includes(artist))
  assert.deepEqual(stored.mentionGrants, ['role', 'here'])
  await d.request('profile', {
    profile: { name: 'Quiet', presence: 'invisible' },
  })
  await wait(() => d.meta.members[d.me].presence === 'invisible')
  const online = b.post(room, here)
  await wait(() => c.messages.has(online) && d.messages.has(online))
  assert(!hit(d, online))
  assert(hit(c, online))
  await a.request('updateRole', {
    id: staff,
    name: 'Staff',
    color: '#112233',
    post: true,
    mentionEveryone: true,
    mentionHere: false,
  })
  await wait(() => b.meta.roles[staff].mentionEveryone)
  assert.throws(() => b.post(room, here), /permission/)
  assert.equal((await inject(here)).mentions, undefined)
  await d.stop()
  await wait(() => b.meta.members[d.me].presence === 'offline')
  const all = b.post(room, everyone)
  const away = a.post(room, here)
  await wait(() => b.messages.has(away) && a.messages.has(all))
  const back = client(d.seed, route)
  await wait(() => back.messages.has(away) && back.messages.has(all))
  assert(hit(back, all))
  assert(!hit(back, away))
  assert(!hit(back, online))
  await a.request('role', { user: b.me, roles: ['admin'] })
  await wait(() => b.meta.members[b.me].role === 'admin')
  const adminTag = b.post(room, here)
  await wait(() => a.messages.has(adminTag))
  assert(hit(a, adminTag))
})
test('device link is temporary, requires approval and never shares primary or volunteer keys', async (t) => {
  const { h, owner, client } = await setup(t)
  const a = client(owner)
  await wait(() => a.status === 'Connected')
  const Linking = require('../core/link.cjs')
  const accounts = require('../core/accounts.cjs')
  const identity = { seed: owner, profile: { name: 'River' } }
  let exports = 0
  const source = new Linking(
    () => {},
    () => {
      exports++
      return accounts.bundle(
        identity,
        [{ route: a.route, options: h.opts }],
        new Map([[h.key, h]]),
        new Map([[h.key, a]]),
      )
    },
  )
  const phone = new Linking(() => {}, null)
  t.after(() => {
    source.cancel()
    phone.cancel()
  })
  await assert.rejects(phone.receive('gnode://join/invalid', false))
  const pair = async () => {
    await source.offer(false)
    const link = source.state.link
    assert.equal(
      JSON.stringify(
        Buffer.from(link.split('/').pop(), 'base64url').toString(),
      ).includes(owner),
      false,
    )
    await phone.receive(link, false)
    await wait(() => phone.state.stage === 'code')
    assert.equal(source.state.stage, 'verify')
  }
  await pair()
  assert.throws(() => phone.take(), /expired/)
  source.approve('00000000')
  await wait(() => phone.state.stage === 'error')
  assert.equal(exports, 0)
  await pair()
  source.approve(phone.state.code)
  await wait(() => source.state.stage === 'done')
  assert.equal(phone.state.stage, 'review')
  assert(!JSON.stringify(phone.state).includes(owner))
  const data = phone.take()
  assert.throws(() => phone.take())
  assert.equal(exports, 1)
  assert(!JSON.stringify(data).includes(h.opts.seed))
  assert(!JSON.stringify(data).includes(a.route.code))
  const mobile = db()
  const original = { seed: newSeed(), profile: { name: 'Phone' } }
  mobile.set('identity', original)
  mobile.set('pending:' + h.key, ['original'])
  mobile.set('routes', [{ key: h.key, local: { seed: newSeed() } }])
  const key = accounts.install(mobile, data, true, false)
  accounts.select(mobile, key)
  const scope = accounts.active(mobile)
  assert.equal(scope.get('identity').seed, owner)
  assert.equal(scope.get('pending:' + h.key), undefined)
  assert(!scope.get('routes')[0].local)
  accounts.select(mobile, id(original.seed))
  assert.deepEqual(accounts.active(mobile).get('pending:' + h.key), [
    'original',
  ])
  assert.equal(accounts.list(mobile).length, 2)
})
test('one member on two devices shares DMs, signed profile changes and one voice slot', async (t) => {
  const { owner, h, client, route } = await setup(t)
  const desktop = client(owner),
    other = client()
  await wait(
    () => other.status === 'Connected' && desktop.meta?.members[other.me],
  )
  const dm = 'dm:' + [other.me, desktop.me].sort().join(',')
  other.post(dm, { text: 'Before link' })
  await wait(() => desktop.messages.size === 1)
  const alerts = []
  const phone = client(owner, {
    ...route,
    code: undefined,
    historyThrough: desktop.after,
  })
  phone.on('message', (m) => alerts.push(m.text))
  await wait(() => phone.status === 'Connected' && phone.messages.size === 1)
  assert.deepEqual(alerts, [])
  assert.equal(Object.keys(h.m.members).length, 2)
  phone.post(dm, { text: 'Phone' })
  desktop.post(dm, { text: 'Desktop' })
  await wait(() => [phone, desktop, other].every((c) => c.messages.size === 3))
  assert.equal(alerts.length, 2)
  const accounts = require('../core/accounts.cjs')
  const a = { seed: owner, profile: phone.profile }
  const b = { ...a }
  desktop.on('profile', (p, r) =>
    accounts.update(desktop.db, b, [desktop], p, r),
  )
  accounts.update(phone.db, a, [phone], {
    name: 'Violet',
    presence: 'invisible',
  })
  await wait(() => b.profile.name === 'Violet')
  await assert.rejects(
    desktop.request('profile', {
      profile: { name: 'Impostor' },
      stamp: phone.profileData().stamp,
    }),
    /Invalid profile/,
  )
  const voice = h.m.channels.find((x) => x.type === 'voice').id
  await desktop.request('voice', { room: voice })
  await assert.rejects(phone.request('voice', { room: voice }), /other device/)
  await desktop.request('voice', {})
  await phone.request('voice', { room: voice })
  await desktop.stop()
  await wait(() => phone.meta.members[phone.me].voice === voice)
  other.post(dm, { text: 'Still here' })
  await wait(() => phone.messages.size === 4)
})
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
test('only the owner can change their own role and ownership still grants chat and voice', async (t) => {
  const { owner, h, client } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(() => a.meta?.members[b.me] && b.meta?.members[a.me])
  const role = await a.request('customRole', {
    name: 'Gold',
    color: '#ffa044',
    post: false,
    voice: false,
  })
  await assert.rejects(b.request('role', { user: b.me, role }))
  await a.request('role', { user: b.me, role: 'admin' })
  await assert.rejects(b.request('role', { user: a.me, role }))
  await assert.rejects(b.request('role', { user: b.me, role }))
  for (const op of ['kick', 'ban', 'timeout', 'transfer']) {
    await assert.rejects(a.request(op, { user: a.me }), /Protected/)
  }
  await assert.rejects(a.request('role', { user: a.me, role: 'unknown' }))
  await a.request('role', { user: a.me, role })
  await wait(() => b.meta.members[a.me].role === role)
  assert.equal(b.meta.owner, a.me)
  assert.equal(b.meta.roles[role].color, '#ffa044')
  const msg = a.post(h.m.channels[0].id, { text: 'Still the owner' })
  await wait(() => b.messages.has(msg))
  await a.request('voice', {
    room: h.m.channels.find((c) => c.type === 'voice').id,
  })
  await a.request('dropRole', { id: role })
  await wait(
    () => b.meta.members[a.me].role === 'member' && !b.meta.roles[role],
  )
  assert.equal(h.m.owner, a.me)
})
test('multiple roles combine grants, keep access isolated and revoke independently', async (t) => {
  const { roleIds, roleColor } = require('../core/roles.cjs')
  const { owner, h, client } = await setup(t)
  const a = client(owner),
    b = client(),
    other = client()
  await wait(() =>
    [a, b, other].every(
      (c) => c.meta?.members[other.me] && c.meta.members[b.me],
    ),
  )
  const writer = await a.request('customRole', {
    name: 'Writer',
    color: '#113355',
    post: true,
    voice: false,
  })
  const speaker = await a.request('customRole', {
    name: 'Speaker',
    color: '#7799ff',
    post: false,
    voice: true,
  })
  const room = await a.request('channel', {
    channel: { name: 'writers', type: 'text', allow: writer },
  })
  const lounge = await a.request('channel', {
    channel: { name: 'stage', type: 'voice', allow: speaker },
  })
  const assigned = () => roleIds(h.m.members[b.me])
  const assign = (roles, extra) =>
    a.request('role', { user: b.me, roles, ...extra })
  await a.request('role', { user: b.me, role: speaker })
  await assert.rejects(
    b.request('role', { user: b.me, roles: [speaker, 'admin'] }),
  )
  await assign([speaker, writer], { previousRoles: [speaker] })
  await wait(() => b.meta.members[b.me].extraRoles?.includes(writer))
  assert.deepEqual(assigned(), [speaker, writer])
  assert.equal(roleColor(b.meta.roles, b.meta.members[b.me]), '#7799ff')
  await b.request('voice', { room: lounge })
  const message = b.post(room, { text: 'Private draft' })
  await wait(() => a.messages.has(message))
  assert(!other.messages.has(message))
  assert(!other.meta.channels.some((c) => c.id === room || c.id === lounge))
  for (const roles of [
    [],
    [writer, writer],
    [writer, 'unknown'],
    [writer, 'member'],
    ['reader', speaker],
    null,
    'admin',
  ]) {
    await assert.rejects(assign(roles), /Invalid role/)
  }
  await assert.rejects(
    a.request('role', { user: b.me, role: 'member' }),
    /Update Gnode/,
  )
  await assert.rejects(
    assign([speaker], { previousRoles: [speaker] }),
    /another device/,
  )
  assert.deepEqual(assigned(), [speaker, writer])
  await assign([writer, speaker])
  await wait(() => b.meta.members[b.me].role === writer)
  assert.equal(roleColor(b.meta.roles, b.meta.members[b.me]), '#113355')
  assert.equal(b.meta.members[b.me].voice, lounge)
  await assign([writer])
  await wait(() => !b.meta.members[b.me].voice)
  assert(!b.meta.channels.some((c) => c.id === lounge))
  assert(b.meta.channels.some((c) => c.id === room))
  await assert.rejects(b.request('voice', { room: lounge }))
  await assign([writer, speaker])
  await a.request('dropRole', { id: writer })
  await wait(() => !b.meta.roles[writer])
  assert.deepEqual(assigned(), [speaker])
  assert(!b.meta.channels.some((c) => c.id === room))
  await b.request('voice', { room: lounge })
  await assign([speaker, 'admin'])
  assert.deepEqual(assigned(), ['admin', speaker])
  await b.request('rename', { name: 'Studio' })
  await a.request('role', { user: a.me, role: speaker })
  await a.request('transfer', { user: b.me })
  assert.deepEqual(roleIds(h.m.members[a.me]), ['admin', speaker])
  assert.deepEqual(assigned(), [speaker])
  assert.equal(h.m.owner, b.me)
})
test('editing a role updates live access without replacing the role or exposing its channels', async (t) => {
  const { owner, h, client } = await setup(t)
  const a = client(owner),
    b = client(),
    other = client()
  await wait(() =>
    [a, b, other].every(
      (c) => c.meta?.members[other.me] && c.meta.members[b.me],
    ),
  )
  const role = await a.request('customRole', {
    name: 'Studio',
    color: '#ABCDEF',
    post: true,
    voice: true,
  })
  await a.request('role', { user: b.me, role })
  const room = await a.request('channel', {
    channel: { name: 'review', type: 'text', allow: role },
  })
  const lounge = h.m.channels.find((c) => c.type === 'voice').id
  await b.request('voice', { room: lounge })
  await wait(() => b.meta.members[b.me].voice === lounge)
  const changes = {
    id: role,
    name: 'Designers',
    color: '#43D9AA',
    post: false,
    voice: false,
  }
  await a.request('role', { user: other.me, role: 'admin' })
  await assert.rejects(other.request('updateRole', changes), /Owner/)
  await a.request('role', { user: other.me, role: 'member' })
  assert.equal(await a.request('updateRole', changes), role)
  await wait(
    () =>
      b.meta.roles[role].name === changes.name && !b.meta.members[b.me].voice,
  )
  assert.equal(b.meta.roles[role].color, changes.color)
  assert.equal(b.meta.members[b.me].role, role)
  assert.equal(b.meta.channels.find((c) => c.id === room).allow, role)
  await wait(() => !other.meta.channels.some((c) => c.id === room))
  assert.equal(h.m.audit[0].op, 'updateRole')
  assert.equal(h.m.audit[0].target, role)
  await assert.rejects(b.request('voice', { room: lounge }), /denied/)
  await assert.rejects(
    b.request('post', {
      event: seal(b.seed, h.key, room, 'message', '', [a.me, b.me], {
        text: 'restricted',
      }),
    }),
    /Read-only/,
  )
  await a.request('updateRole', { ...changes, post: true, voice: true })
  await wait(() => b.meta.roles[role].post)
  await b.request('voice', { room: lounge })
  const message = b.post(room, { text: 'Allowed again' })
  await wait(() => a.messages.has(message))
  await a.request('dropRole', { id: role })
  await wait(() => !b.meta.roles[role])
  assert.equal(b.meta.members[b.me].role, 'reader')
  assert(!b.meta.channels.some((c) => c.id === room))
  assert(h.m.channels.find((c) => c.id === room).private)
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
test('the local inbox combines identities across Networks without mixing recipients or replaying history', async (t) => {
  const { inbox, history } = require('../core/direct.cjs')
  const first = await setup(t),
    second = await setup(t)
  const same = first.owner,
    contact = newSeed()
  const a = first.client(same),
    b = first.client(contact),
    c = first.client()
  const x = second.client(same),
    y = second.client(contact),
    secondOwner = second.client(second.owner)
  const clients = new Map([
    [a.key, a],
    [x.key, x],
  ])
  await wait(
    () =>
      [a, b, c, x, y, secondOwner].every((v) => v.status === 'Connected') &&
      a.meta.members[b.me] &&
      a.meta.members[c.me] &&
      x.meta.members[y.me],
  )
  const room = 'dm:' + [a.me, b.me].sort().join(',')
  const group = 'dm:' + [a.me, b.me, c.me].sort().join(',')
  const one = a.post(room, { text: 'original' })
  await wait(() => b.messages.has(one) && a.messages.has(one))
  const two = y.post(room, { text: 'other Network' })
  const three = c.post(group, { text: 'group only' })
  await wait(() => x.messages.has(two) && a.messages.has(three))
  assert.equal(inbox(clients).threads.length, 2)
  assert.equal(inbox(clients, [b.me]).threads.length, 0)
  assert.deepEqual(inbox(clients).contacts[b.me].keys, [
    first.h.key,
    second.h.key,
  ])
  assert.deepEqual(
    history(clients, room).map((row) => row.source),
    [a.key, x.key],
  )
  assert.deepEqual(
    history(clients, group).map((row) => row.id),
    [three],
  )
  assert(!x.messages.has(one) && !a.messages.has(two) && !c.messages.has(one))
  a.post(room, { text: 'edited' }, 'edit', one)
  await wait(() => history(clients, room).some((row) => row.text === 'edited'))
  await a.request('kick', { user: b.me })
  await wait(() => !a.meta.members[b.me])
  assert.deepEqual(inbox(clients).contacts[b.me].keys, [second.h.key])
  assert.equal(history(clients, room).length, 2)
  y.post(room, {}, 'delete', two)
  await wait(() => !x.messages.has(two))
  assert.equal(
    inbox(clients).threads.find((row) => row.room === room).key,
    a.key,
  )
  await secondOwner.request('kick', { user: y.me })
  await wait(() => !x.meta.members[y.me])
  assert(!inbox(clients).contacts[b.me])
  assert.throws(() => x.post(room, { text: 'cannot send' }), /unavailable/)
  assert.equal(history(clients, room)[0].text, 'edited')
})
test('device linking over isolated HyperDHT with direct TCP unavailable', async (t) => {
  const Linking = require('../core/link.cjs')
  const { encode, decode, bytes } = require('../core/crypto.cjs')
  const swarm = await require('hyperdht/testnet')(4)
  const config = { bootstrap: '127.0.0.1:' + swarm.bootstrap[0].port }
  const seed = newSeed()
  const a = new Linking(
    () => {},
    () => ({ v: 1, seed, profile: { name: 'Test' }, routes: [], revision: 0 }),
    config,
  )
  const b = new Linking(() => {}, null, config)
  t.after(async () => {
    a.cancel()
    b.cancel()
    await swarm.destroy()
  })
  await a.offer(true)
  const info = JSON.parse(decode(a.state.link.split('/').pop()))
  info.hosts = [{ host: '127.0.0.1', port: 1 }]
  await b.receive('gnode://device/' + encode(bytes(info)), true)
  await wait(() => b.state.stage === 'code')
  a.approve(b.state.code)
  await wait(() => a.state.stage === 'done')
  assert.equal(b.take().seed, seed)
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

test('bounded replay includes new posts between pages, skips unrelated boxes and resumes from its cursor', async (t) => {
  const { owner, h, client } = await setup(t)
  const room = h.m.channels[0].id,
    me = id(owner),
    other = id(newSeed())
  const add = (i, to) => {
    const event = seal(owner, h.key, room, 'message', '', [to], {
      text: 'item ' + i,
    })
    h.db.append(h.scope, event.data.uid, { event, time: Date.now() })
    return event.data.uid
  }
  for (let i = 0; i < 135; i++) add(i, i === 12 ? other : me)
  let pages = 0,
    last
  const page = h.replayPage.bind(h)
  h.replayPage = (s, context) => {
    page(s, context)
    if (++pages === 1) last = add(135, me)
  }
  const c = client(owner)
  await wait(() => c.status === 'Connected')
  assert.equal(pages, 3)
  assert.equal(c.messages.size, 135)
  assert.equal(c.messages.get(last).text, 'item 135')
  const stream = c.s
  c.wake()
  await wait(() => !c.waking)
  assert.equal(c.s, stream)
  c.s.destroy()
  await wait(() => c.status === 'Offline')
  c.wake()
  await wait(() => c.status === 'Connected')
  assert.equal(pages, 4)
  assert.equal(c.messages.size, 135)
})
test('approved devices resume queued edits after reconnect and exclude private drafts', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client(owner)
  await wait(() => a.status === 'Connected' && b.status === 'Connected')
  const { online, current } = await a.request('devices', { action: 'list' })
  const target = online.find((x) => x !== current)
  await a.request('devices', { action: 'update', previous: [], ids: online })
  const room = h.key + h.m.channels[0].id,
    dm = h.key + 'dm:private'
  const base = { theme: 'dark', drafts: { [room]: 'saved' } }
  await b.request('syncDevice', { action: 'auto', enable: true, data: base })
  await b.request('syncDevice', { action: 'now', data: base })
  b.s.destroy()
  await wait(() => b.status === 'Offline')
  clearTimeout(b.timer)
  require('../core/sync.cjs').queue(b, {
    theme: 'dark',
    drafts: { [room]: 'offline', [dm]: 'private' },
    turnPass: 'secret',
  })
  await a.request('syncDevice', {
    action: 'send',
    target,
    data: { theme: 'light', drafts: { [room]: 'stale' } },
  })
  b.wake()
  await wait(
    () => b.status === 'Connected' && !b.db.get('pendingSync:' + h.key),
  )
  const { data } = await a.request('syncDevice', { action: 'get' })
  assert.deepEqual(data, {
    theme: 'light',
    drafts: { [room]: { text: 'offline' } },
  })
  await b.request('syncDevice', { action: 'auto', enable: false })
  assert(!b.db.get('syncBase:' + h.key))
})
test('Network emoji references survive renames, and member profile details are validated', async (t) => {
  const { client, owner, h } = await setup(t)
  const a = client(owner),
    b = client()
  await wait(
    () =>
      a.status === 'Connected' &&
      b.status === 'Connected' &&
      a.meta.members[b.me],
  )
  await a.request('expression', {
    name: 'wave',
    kind: 'emoji',
    src: 'data:image/png;base64,AAAA',
  })
  const asset = h.m.community.assets[0]
  await assert.rejects(
    b.request('expression', { rename: asset.id, name: 'hello' }),
  )
  const room = h.m.channels[0].id,
    uid = a.post(room, { text: 'Hey' })
  await wait(() => b.messages.has(uid))
  const text = ':gnode:' + asset.id
  b.post(room, { text, active: true }, 'reaction', uid)
  await wait(() => a.messages.get(uid)?.reactions[text]?.includes(b.me))
  await a.request('expression', { rename: asset.id, name: 'hello' })
  assert.equal(h.m.community.assets[0].id, asset.id)
  assert.equal(h.m.community.assets[0].name, 'hello')
  await assert.rejects(
    b.request('flair', { theme: '', website: 'http://example.invalid' }),
  )
  await b.request('flair', {
    theme: 'leaf',
    interests: ['Games', 'Music', 'Games'],
    website: 'https://example.invalid',
  })
  assert.deepEqual(h.m.members[b.me].flair.interests, ['Games', 'Music'])
  const accounts = require('../core/accounts.cjs')
  const p = {
    name: 'Sam',
    status: '🎧 Listening',
    statusUntil: Date.now() + 60000,
  }
  const stamp = accounts.proof(b.seed, p, Date.now())
  assert(accounts.authentic(b.me, p, stamp))
  assert(
    !accounts.authentic(b.me, { ...p, statusUntil: p.statusUntil + 1 }, stamp),
  )
  await b.request('profile', { profile: p, stamp })
  await wait(() => a.meta.members[b.me].statusUntil === p.statusUntil)
  const plain = { name: 'Sam', status: '' }
  await b.request('profile', {
    profile: plain,
    stamp: accounts.proof(b.seed, plain, stamp.revision + 1),
  })
  await wait(() => !a.meta.members[b.me].statusUntil)
})
test('resilience excludes repeated sockets, stale reports and simulated outages', () => {
  const score = require('../core/resilience.cjs')
  const p = {
    hosts: [{ user: 'a' }, { user: 'b' }],
    ready: ['a', 'a', 'b', 'other'],
  }
  assert.equal(score(p, true).score, 90)
  assert.equal(score(p, true, null, ['a']).score, 65)
  assert.equal(score(p, false).score, 0)
  assert.equal(score(p, true, 'b').score, 25)
})
