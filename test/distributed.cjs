// Independent local bootstrap infrastructure. Never contacts the public DHT.
const test = require('node:test'),
  assert = require('node:assert/strict')
const { newSeed, id, decode } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const wait = async (fn) => {
  for (let end = Date.now() + 48000; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 40))
  }
  throw Error('Timeout ' + fn)
}
test('DHT discovery of a volunteer after primary loss', async (t) => {
  const swarm = await require('hyperdht/testnet')(5)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const prefs = { internet: true, bootstrap }
  const clients = []
  const h = await new Host(db(), {
    owner: id(newSeed()),
    seed: newSeed(),
    name: 'Private swarm',
    hosting: 'community',
    bind: '127.0.0.1',
    ...prefs,
  }).start()
  t.after(async () => {
    for (const c of clients) await c.stop()
    if (!h.stopping) await h.stop()
    await swarm.destroy()
  })
  await wait(() => h.announced)
  const route = parse(h.makeInvite())
  route.hosts = []
  for (let i = 0; i < 2; i++)
    clients.push(
      new Client(db(), newSeed(), { name: 'Node' + i }, route, prefs).start(),
    )
  const [b, c] = clients
  await wait(
    () =>
      b.status === 'Connected' &&
      c.status === 'Connected' &&
      b.meta.members[c.me],
  )
  assert.equal(b.via, 'HyperDHT')
  await b.pool.volunteer(true)
  await wait(() => c.pool.proof && b.pool.listener.announced)
  assert(c.pool.proof.data.hosts[0].publicDht)
  await h.stop()
  await wait(() =>
    [b, c].every((x) => x.status === 'Connected' && x.meta.standby === b.me),
  )
  const uid = c.post(c.meta.channels[0].id, { text: 'after discovery' })
  await wait(() => b.messages.has(uid))
  console.log('Handoff transport', c.via)
})
