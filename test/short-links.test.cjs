const test = require('node:test')
const assert = require('node:assert/strict')
const { decode, id, newSeed, token, encode } = require('../core/crypto.cjs')
const links = require('../core/short-links.cjs')
const { parse } = require('../core/transport.cjs')
const { joinHosts } = require('../core/directory.cjs')
const Store = require('../core/store.cjs')
const Host = require('../core/host.cjs')
const Client = require('../core/client.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wait(fn, timeout = 14000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await fn()
    if (value) return value
    await sleep(100)
  }
  throw Error('Timeout ' + fn)
}

test('short invitations are bound to a Network, exclude LAN addresses, expire, and respect privacy settings', async (t) => {
  const h = new Host(db(), {
    seed: newSeed(),
    owner: id(newSeed()),
    name: 'Demo',
    port: 7415,
  })
  const long = h.makeInvite('never', 1, 'member', true, true)
  const { code } = parse(long)
  assert(!h.m.invites[code].short)
  assert.deepEqual(await links.resolve(long, { internet: false }), parse(long))
  const key = links.tokenFor(h.key, code)
  assert.equal(key.length, 32)
  const native = 'gnode://join/s1_' + key
  await assert.rejects(links.resolve(native, { internet: false }), /discovery/)
  await assert.rejects(
    links.resolve(native, { mode: 'tor', internet: true }),
    /Standard/,
  )
  await assert.rejects(
    links.resolve(native + '?', { internet: true }),
    /Incomplete/,
  )
  h.opts.bridge = 'x'.repeat(250) + ':7777'
  h.m.sharing.hosts = Array.from({ length: 7 }, (_, i) => ({
    key: id(newSeed()),
    publicDht: i !== 0,
    hosts: [{ host: '192.168.1.9', port: 1234 }],
  }))
  const record = links.pack(h, code, h.m.invites[code], Date.now())
  assert(!record.includes(code) && !record.includes(h.key))
  const route = links.unpack(key, record)
  assert.equal(route.bridge, h.opts.bridge)
  assert.equal(joinHosts(route).length, 6)
  assert(!JSON.stringify(route).includes('192.168.1.9'))
  assert.throws(() => links.unpack(links.tokenFor(h.key, token()), record))
  record[41] ^= 1
  assert.throws(() => links.unpack(key, record))
  assert.throws(() =>
    links.unpack(
      key,
      links.pack(h, code, { expires: Date.now() - 1 }, Date.now()),
    ),
  )
  h.m.sharing.inviteJoins = false
  assert.deepEqual(
    joinHosts(
      links.unpack(key, links.pack(h, code, h.m.invites[code], Date.now())),
    ),
    [],
  )
  await h.stop()
})

test('private HyperDHT resolves short links, shares use limits with full links and supports offline volunteers', async (t) => {
  const swarm = await require('hyperdht/testnet')(5)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const prefs = { internet: true, bootstrap }
  const owner = newSeed(),
    clients = []
  const h = await new Host(db(), {
    seed: newSeed(),
    owner: id(owner),
    name: 'Short',
    hosting: 'community',
    bind: '127.0.0.1',
    ...prefs,
  }).start()
  t.after(async () => {
    await Promise.all(clients.map((c) => c.stop()))
    if (!h.stopping) await h.stop()
    await swarm.destroy()
  })
  const start = (route, seed = newSeed()) => {
    const c = new Client(db(), seed, { name: 'Tester' }, route, prefs)
    clients.push(c)
    return c.start()
  }
  const local = () => ({
    ...parse(h.makeInvite()),
    hosts: [{ host: '127.0.0.1', port: h.opts.port }],
  })
  const a = start(local(), owner),
    b = start(local())
  await wait(
    () => h.announced && a.status === 'Connected' && b.status === 'Connected',
  )
  const issue = async (reusable) => {
    const long = await a.request('invite', { days: 'never', uses: 1, reusable })
    const route = parse(long)
    assert.equal(JSON.parse(decode(long.slice(13))).short, 1)
    const key = links.tokenFor(route.key, route.code)
    const native = 'gnode://join/s1_' + key
    const result = await wait(() =>
      links.resolve(native, prefs).catch(() => null),
    )
    assert.equal(result.code, route.code)
    assert.equal(result.key, h.key)
    return { key, native, long, route: result }
  }
  const once = await issue(false)
  const c = start({ ...once.route })
  await wait(() => c.status === 'Connected')
  assert.equal(h.m.invites[once.route.code].uses, 0)
  const reuse = start({ ...parse(once.long), hosts: local().hosts })
  await wait(() => reuse.status === 'Denied')
  const revoked = await issue(true)
  await a.request('revoke', { code: revoked.route.code })
  await wait(
    async () =>
      (await h.dht.mutableGet(links.lookup(revoked.key).publicKey))?.value
        .length === 1,
  )
  await assert.rejects(links.resolve(revoked.native, prefs), /full invite/)
  await b.pool.volunteer(true)
  await wait(() => b.pool.listener.announced)
  const multi = await issue(true)
  assert.equal(joinHosts(multi.route)[0].key, b.pool.listener.transport)
  const lookup = encode(links.lookup(multi.key).publicKey)
  await wait(() => b.pool.listener.shortState?.next.has(lookup))
  assert(!JSON.stringify(b.pool.proof).includes(multi.key))
  assert(!JSON.stringify(b.pool.proof).includes(multi.route.code))
  await a.stop()
  await h.stop()
  await wait(() => b.meta.standby === b.me)
  const visitor = start(await links.resolve(multi.native, prefs))
  await wait(() => visitor.meta?.provisional, 58000)
  assert.equal(visitor.meta.standby, b.me)
})
