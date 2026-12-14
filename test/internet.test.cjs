const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { newSeed, id, decode } = require('../core/crypto.cjs')
const { parse, invite, routes } = require('../core/transport.cjs')
const { relay } = require('../core/rendezvous.cjs')
const Client = require('../core/client.cjs')
const Store = require('../core/store.cjs')
const Host = require('../core/host.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
async function wait(fn, ms = 24000) {
  for (let t = Date.now() + ms; Date.now() < t;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 30))
  }
  throw Error('Timed out waiting for ' + fn)
}
test('Internet invitation keeps protected modes isolated and validates relay', () => {
  const key = id(newSeed()),
    code = require('../core/crypto.cjs').token()
  const url = (bridge) =>
    invite({ key, hosts: [], publicDht: true, bridge }, code)
  const r = parse(url('127.0.0.1:4567'))
  assert.deepEqual(routes(r, { internet: true }), [
    { dht: true },
    { bridge: { host: '127.0.0.1', port: 4567 } },
  ])
  assert.throws(() => routes(r, {}))
  assert.deepEqual(
    routes(r, { internet: true, mode: 'relay', relay: 'local:1' }),
    [{ relay: { host: 'local', port: 1 } }],
  )
  assert.deepEqual(
    routes(r, { internet: true, mode: 'tor', onion: 'local:2' }),
    [{ tor: { host: 'local', port: 2 } }],
  )
  for (const bad of ['unix:///file', {}, 'x:70000', 'x:0', '127.0.0.1:22/path'])
    assert.throws(() => parse(url(bad)))
})
test('outbound relay fallback covers primary and member, return and disable', async (t) => {
  const r = relay().listen(0, '127.0.0.1')
  await once(r, 'listening')
  const bridge = '127.0.0.1:' + r.address().port
  const opts = {
    owner: id(newSeed()),
    seed: newSeed(),
    name: 'Relayed',
    hosting: 'community',
    bind: '127.0.0.1',
    bootstrap: '127.0.0.1:1',
  }
  const store = db()
  let h = await new Host(store, opts).start()
  const clients = []
  t.after(async () => {
    for (const c of clients) await c.stop()
    await h.stop()
    r.shutdown()
  })
  const direct = parse(h.makeInvite())
  assert(!direct.publicDht && !direct.bridge)
  await h.configureInternet(true, bridge)
  await wait(() => h.relayReady)
  const route = parse(h.makeInvite())
  assert.equal(route.key, direct.key)
  assert.equal(route.bridge, bridge)
  route.hosts = [{ host: '127.0.0.1', port: 1 }]
  async function join() {
    const c = new Client(db(), newSeed(), { name: 'Guest' }, route, {
      internet: true,
      bootstrap: opts.bootstrap,
    })
    const dial = c.dial.bind(c)
    c.dial = async (e) => {
      if (e.target.dht) throw Error('UDP blocked')
      return dial(e)
    }
    clients.push(c)
    c.start()
    await wait(() => c.status === 'Connected')
    assert.equal(c.via, 'Relay')
    return c
  }
  const a = await join(),
    b = await join()
  await a.pool.volunteer(true)
  await wait(() => b.pool.proof && a.pool.listener.relayReady)
  assert.deepEqual(b.pool.proof.data.hosts[0].hosts, [])
  const room = b.meta.channels[0].id
  const pre = b.post(room, { text: 'before' })
  await wait(() => a.messages.has(pre))
  await h.stop()
  await wait(() =>
    [a, b].every((c) => c.status === 'Connected' && c.meta.standby === a.me),
  )
  assert.equal(b.via, 'Relay')
  const uid = b.post(room, { text: 'from standby' })
  await wait(() => a.messages.has(uid))
  h = await new Host(store, opts).start()
  await wait(
    () =>
      h.relayReady &&
      store.event(h.scope, uid) &&
      !b.meta.standby &&
      b.status === 'Connected',
    45000,
  )
  await h.configureInternet(false)
  assert(!h.route().publicDht && !h.route().bridge && !h.relayReady)
})
