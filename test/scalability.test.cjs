const { performance } = require('node:perf_hooks')
const { id, newSeed, decode } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const Host = require('../core/host.cjs'),
  Store = require('../core/store.cjs'),
  Client = require('../core/client.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const wait = async (fn) => {
  for (let end = Date.now() + 45000; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setImmediate(r))
  }
  throw Error('Timeout ' + fn)
}
const test = require('node:test')
const assert = require('node:assert/strict')
const { bytes } = require('../core/crypto.cjs')
const roster = require('../core/roster.cjs')
const MessageIndex = require('../core/message-index.cjs')

test('2048 accounts, 128 live sessions and encrypted channel delivery', async (t) => {
  const ids = Array.from({ length: 2048 }, newSeed)
  const h = await new Host(db(), {
    owner: id(ids[0]),
    name: 'Scale',
    seed: newSeed(),
    bind: '127.0.0.1',
  }).start()
  const cs = []
  t.after(async () => {
    await Promise.all(cs.map((c) => c.stop()))
    await h.stop()
  })
  assert.equal(h.server.maxConnections, 128)
  // Leave the last spot open to exercise real admission at the boundary.
  for (const seed of ids.slice(0, -1))
    h.m.members[id(seed)] = {
      role: 'member',
      name: 'Member',
      presence: 'online',
    }
  const route = parse(h.makeInvite(1, 5))
  route.hosts = route.hosts.slice(-1)
  const online = [...ids.slice(0, 127), ids.at(-1)]
  for (let i = 0; i < online.length; i += 16) {
    for (const seed of online.slice(i, i + 16))
      cs.push(new Client(db(), seed, { name: 'Member' }, route).start())
    await wait(() => cs.every((c) => c.status === 'Connected'))
  }
  await wait(() => cs.every((c) => Object.keys(c.meta.members).length === 2048))
  assert(!cs[1].meta.invites)
  assert(cs[0].meta.invites)
  const room = h.m.channels[0].id
  const start = performance.now()
  const uid = cs[0].post(room, { text: 'Encrypted broadcast' })
  await wait(() =>
    cs.every((c) => c.messages.get(uid)?.text === 'Encrypted broadcast'),
  )
  t.diagnostic(
    '128 deliveries in ' + Math.round(performance.now() - start) + ' ms',
  )
  const last = cs.at(-1)
  const voice = h.m.channels.find((x) => x.type === 'voice').id
  const size = bytes(h.view(cs[1].me)).length
  const before = cs[1].traffic.rx
  let rosterWrites = 0
  const set = cs[1].db.set.bind(cs[1].db)
  cs[1].db.set = (key, value) => {
    if (key === cs[1].scope) rosterWrites++
    return set(key, value)
  }
  await last.request('voice', { room: voice })
  await wait(() => cs.every((c) => c.meta.members[last.me].voice === voice))
  const delta = cs[1].traffic.rx - before
  t.diagnostic('Voice update ' + delta + ' bytes, full view ' + size + ' bytes')
  assert(delta > 0 && delta < size / 4)
  assert.equal(rosterWrites, 0)
})

test('signed updates reject tampering, wrong recipients and missed revisions', () => {
  const seed = newSeed(),
    key = id(seed),
    user = id(newSeed()),
    other = id(newSeed())
  const host = {
    opts: { seed },
    key,
    clients: [],
    m: { members: { [user]: { name: 'A' }, [other]: { name: 'B' } } },
  }
  const socket = { incremental: true, user }
  function frame(extra = {}, s = socket) {
    const { versions } = roster.index(host)
    return JSON.parse(
      JSON.stringify(
        roster.packet(
          host,
          s,
          { key, members: host.m.members, ...extra },
          versions,
        ),
      ),
    )
  }
  const first = frame({ audit: ['private'] })
  assert(!frame({}, { user }).delta)
  delete host.m.members[other]
  const next = frame()
  assert(next.delta)
  assert.throws(() => roster.apply(key, other, first, next))
  const fake = structuredClone(next)
  fake.delta.fields.name = 'Tampered'
  assert.throws(() => roster.apply(key, user, first, fake))
  const merged = roster.apply(key, user, first, next)
  assert(!merged.state.members[other])
  assert(!merged.state.audit)
  assert.throws(() => roster.apply(key, user, merged, next))
  assert.equal(
    roster.packet(host, socket, merged.state, roster.index(host).versions),
    undefined,
  )
})

test('large metadata is framed only for capable peers and reassembled in order', () => {
  const frames = []
  const state = { avatar: 'x'.repeat(9 * 1024 * 1024) }
  roster.sendState(
    { send: (_, f) => frames.push(f) },
    { incremental: true },
    { state },
  )
  assert(frames.length > 1)
  assert.throws(() => roster.receiver()(frames[1]))
  const receive = roster.receiver()
  for (const part of frames.slice(0, -1)) assert.equal(receive(part), undefined)
  assert.deepEqual(receive(frames.at(-1)), { state })
})

test('room indexes track backfilled pages, replaced messages, expiry and clearing', () => {
  const a = { room: 'a' },
    b = { room: 'b' },
    old = { room: 'a', text: 'early' }
  const m = new MessageIndex([
    ['1', old],
    ['2', b],
    ['3', a],
  ])
  assert.deepEqual(m.inRoom('a'), [old, a])
  m.set('3', b)
  assert.deepEqual(m.inRoom('a'), [old])
  m.delete('1')
  assert.equal(m.rooms.has('a'), false)
  m.clear()
  assert.equal(m.rooms.size, 0)
})

test('1,000 unique test accounts persist with no extra message recipients, welcomes or directory count', async (t) => {
  const store = db(),
    owner = id(newSeed()),
    opts = {
      name: 'Gnode Community',
      seed: newSeed(),
      owner,
      bind: '127.0.0.1',
    }
  const before = newSeed()
  store.set('identity', { seed: before })
  const h = new Host(store, opts)
  const { enroll } = require('../core/load-accounts.cjs')
  const directory = require('../core/directory.cjs')
  const { audience } = require('../core/rules.cjs')
  h.m.members[owner] = {
    name: 'AmberBadger',
    role: 'member',
    presence: 'online',
  }
  h.m.listed = true
  h.opts.internet = true
  const first = h.m.welcomes?.length || 0
  assert.throws(() => enroll(h, id(newSeed())))
  assert.equal(enroll(h, owner), 1000)
  assert.equal(h.m.welcomes?.length || 0, first)
  assert.equal(store.get('identity').seed, before)
  assert.equal(Object.keys(h.m.members).length, 1001)
  const view = h.view(owner)
  assert.equal(new Set(view.testAccounts).size, 1000)
  assert(!view.testAccounts.includes('AmberBadger'))
  assert.equal(directory.fallbackCard(h), undefined)
  assert.deepEqual(audience(h.m, h.m.channels[0].id, owner), [owner])
  const keys = store.get('loadAccounts:' + h.key)
  for (const x of keys) assert.equal(h.m.members[id(x.seed)].name, x.name)
  assert(!JSON.stringify(view).includes(keys[0].seed))
  assert.deepEqual(
    Object.keys(require('../core/hosting.cjs').snapshot(h).data.members),
    [owner],
  )
  h.opts.internet = false
  const resumed = await new Host(store, opts).start()
  const guest = new Client(
    db(),
    newSeed(),
    { name: 'Guest' },
    parse(resumed.makeInvite(1, 1)),
  )
  guest.route.hosts = guest.route.hosts.slice(-1)
  t.after(async () => {
    await guest.stop()
    await resumed.stop()
  })
  assert.equal(enroll(resumed, owner), 0)
  guest.start()
  await wait(() => guest.status === 'Connected')
  assert.deepEqual(guest.meta.testAccounts, view.testAccounts)
  assert.equal(Object.keys(guest.meta.members).length, 2)
  const post = guest.post(resumed.m.channels[0].id, { text: 'Access check' })
  await wait(() => guest.messages.has(post))
  assert.equal(
    Object.keys(store.event(resumed.scope, post).event.data.boxes).length,
    2,
  )
})
