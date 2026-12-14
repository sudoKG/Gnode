const { test } = require('node:test')
const assert = require('node:assert/strict')
const Store = require('../core/store.cjs')
const Host = require('../core/host.cjs')
const Client = require('../core/client.cjs')
const { parse } = require('../core/transport.cjs')
const { id, newSeed, decode, open } = require('../core/crypto.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wait(fn) {
  for (let i = 0; i < 250; i++) {
    if (fn()) return
    await sleep(20)
  }
  throw Error('Time limit: ' + fn)
}
const db = () => new Store(':memory:', decode(newSeed()))
test('admission, signed messages, roles, reconnect, bans and transfer', async (t) => {
  const a = newSeed(),
    b = newSeed()
  const h = await new Host(db(), {
    owner: id(a),
    seed: newSeed(),
    name: 'Lab',
    bind: '127.0.0.1',
  }).start()
  t.after(() => h.stop())
  const route = parse(h.makeInvite(1, 3))
  route.hosts = route.hosts.slice(-1)
  function client(seed, code = route.code) {
    const c = new Client(db(), seed, { name: 'Tester' }, { ...route, code })
    c.on('warning', (e) => console.log(e))
    t.after(() => c.stop())
    return c.start()
  }
  const alice = client(a),
    bob = client(b)
  await wait(() => alice.status === 'Connected' && bob.status === 'Connected')
  const room = alice.meta.channels[0].id
  await assert.rejects(
    bob.request('channel', { channel: { name: 'intruder', type: 'text' } }),
    /permission/,
  )
  const uid = alice.post(room, { text: 'hello Bob' })
  await wait(() => bob.messages.has(uid))
  assert.equal(bob.messages.get(uid).text, 'hello Bob')
  const dm = 'dm:' + [id(a), id(b)].sort().join(',')
  const reply = bob.post(dm, {
    text: 'secret',
    file: { name: 'hello.txt', url: 'data:text/plain;base64,SGk=' },
  })
  await wait(() => alice.messages.has(reply))
  assert.equal(alice.messages.get(reply).file.name, 'hello.txt')
  const packet = h.db.event(h.scope, reply).event
  assert.throws(() => open(h.opts.seed, h.key, packet))
  assert(!JSON.stringify(packet).includes('secret'))
  await alice.request('revoke', { code: route.code })
  const out = client(newSeed())
  await wait(() => out.status === 'Denied')
  await bob.stop()
  const queued = bob.post(room, { text: 'offline' })
  bob.start()
  await wait(() => alice.messages.has(queued) && !bob.pending.length)
  await alice.request('transfer', { user: bob.me })
  await wait(() => bob.meta.owner === bob.me)
  await bob.request('ban', { user: alice.me })
  await wait(() => alice.status === 'Denied')
  const again = client(a, parse(h.makeInvite()).code)
  await wait(() => again.status === 'Denied')
  assert.match(again.error, /banned/)
})
