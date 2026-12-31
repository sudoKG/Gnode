const test = require('node:test'),
  assert = require('node:assert/strict')
const Store = require('../core/store.cjs'),
  Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs')
const follow = require('../host/replica.cjs')
const { newSeed, id, decode } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const net = require('node:net')
const { once } = require('node:events')
const wait = async (fn) => {
  for (let j = 0; j < 400; j++) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 25))
  }
  throw Error('Timeout ' + fn)
}
const db = () => new Store(':memory:', decode(newSeed()))
test('authorized secondary promotes after primary loss, preserves state and resumes delivery', async (t) => {
  const owner = newSeed(),
    seed = newSeed(),
    mirror = newSeed()
  const socket = net.createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  const h = await new Host(db(), {
    owner: id(owner),
    seed,
    name: 'paired',
    bind: '127.0.0.1',
    secondary: id(mirror),
  }).start()
  const source = { host: '127.0.0.1', port: h.opts.port }
  const route = parse(h.makeInvite(1, 1))
  route.hosts = [source, { host: '127.0.0.1', port }]
  const next = follow(db(), {
    source,
    primary: h.key,
    seed: mirror,
    options: { port, bind: '127.0.0.1' },
  })
  // Even if an assertion fails before promotion, stop the follower that
  // starts listening as soon as the primary closes.
  t.after(async () => {
    await h.stop()
    await (await next).stop()
  })
  await wait(() => h.synced)
  const a = new Client(db(), owner, { name: 'Owner' }, route).start()
  const b = new Client(db(), newSeed(), { name: 'Friend' }, route).start()
  t.after(() => {
    a.stop()
    b.stop()
  })
  await wait(
    () =>
      a.status === 'Connected' &&
      b.status === 'Connected' &&
      a.meta.members[b.me],
  )
  const room = await a.request('channel', {
    channel: { type: 'text', name: 'test' },
  })
  const first = a.post(room, { text: 'before failure' })
  await wait(() => b.messages.has(first) && a.pending.length === 0)
  await h.stop()
  const backup = await next
  assert.equal(backup.m.invites[route.code].uses, 0)
  assert.ok(backup.db.event(backup.scope, first))
  await wait(
    () =>
      backup.clients.size >= 2 &&
      b.status === 'Connected' &&
      a.status === 'Connected',
  )
  const after = b.post(room, { text: 'after failure' })
  await wait(() => a.messages.has(after))
  assert.equal(a.messages.get(after).text, 'after failure')
})
