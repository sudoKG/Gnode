const test = require('node:test')
const assert = require('node:assert/strict')
const directory = require('../core/directory.cjs')
const { reorder, moveChannel } = require('../core/order.cjs')
const { decode, id, newSeed, seal } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const Store = require('../core/store.cjs')
const Host = require('../core/host.cjs')
const Client = require('../core/client.cjs')
const accounts = require('../core/accounts.cjs')
const Peer = require('../android/peer.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
async function wait(fn) {
  for (let i = 0; i < 500; i++) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 20))
  }
  throw Error('Timeout ' + fn)
}
test('Community setup once, pending joins, account opt-out and device linking', () => {
  const vault = db(),
    identity = { seed: newSeed(), profile: { name: 'J' } }
  vault.set('identity', identity)
  const route = directory.automatic(vault, [])
  assert.equal(route.key, directory.COMMUNITY)
  assert.equal(route.publicJoin, 'auto')
  assert(!directory.automatic(vault, [{ route }]))
  assert(!directory.automatic(vault, [route]))
  vault.set('communityLeft', true)
  assert(!directory.automatic(vault, []))
  const phone = db()
  accounts.install(
    phone,
    accounts.bundle(identity, [], new Map(), new Map(), vault),
    true,
    true,
  )
  assert(!directory.automatic(phone, []))
  const primary = { key: route.key, opts: {}, m: {}, save() {} }
  directory.preparePrimary(
    primary,
    () =>
      'data:image/webp;base64,' +
      require('fs').readFileSync('assets/community.webp', 'base64'),
  )
  assert(directory.isListed(primary) && primary.m.photo)
  primary.m.listed = false
  directory.preparePrimary(primary)
  assert(!directory.isListed(primary))
})
test('Community welcome is visible to late arrivals, admin-only for posts and editable', () => {
  const owner = newSeed(),
    guest = newSeed()
  const h = new Host(db(), {
    name: 'Community',
    seed: newSeed(),
    owner: id(owner),
  })
  const room = h.m.channels[0]
  Object.assign(room, { name: 'WELCOME TO GNODE', private: true })
  directory.preparePrimary(h)
  assert.equal(room.private, true)
  h.key = directory.COMMUNITY
  h.m.listed = false
  h.m.members[id(owner)] = { name: 'Owner', role: 'member' }
  directory.preparePrimary(h)
  assert.equal(h.m.listed, false)
  h.m.members[id(guest)] = { name: 'Guest', role: 'member' }
  const welcome = h.view(id(guest)).channels[0]
  assert.equal(welcome.type, 'announcement')
  assert.match(welcome.welcome, /compass/)
  assert.match(welcome.welcome, /invite/)
  assert.match(welcome.welcome, /decentralized/)
  const post = (seed) =>
    h.post(
      { user: id(seed) },
      seal(seed, h.key, room.id, 'message', '', [id(owner), id(guest)], {
        text: 'test',
      }),
    )
  assert.throws(() => post(guest), /Read-only/)
  h.handle(
    { user: id(owner) },
    { op: 'channel', id: room.id, channel: { ...room, welcome: 'My update' } },
  )
  directory.preparePrimary(h)
  assert.equal(h.view(id(guest)).channels[0].welcome, 'My update')
})
test('Android adds the default Network once, persists cancellation, and respects an unchecked signup', async () => {
  class Phone extends Peer {
    // Use the real startup and persistence paths without contacting Community.
    async connect(route) {
      this.clients.set(
        route.key,
        new Client(this.db, this.identity.seed, this.identity.profile, route),
      )
    }
  }
  const vault = db()
  const open = async (store = vault) => {
    const phone = new Phone(store, () => {}, true)
    await phone.start()
    return phone
  }
  const first = await open()
  await first.run({ op: 'identity', name: 'Alex' })
  assert.equal(first.routes[0].publicJoin, 'auto')
  const second = await open()
  assert.equal(second.routes.length, 1)
  await second.run({ op: 'cancel', key: directory.COMMUNITY })
  const third = await open()
  assert.deepEqual(third.routes, [])
  await third.run({
    op: 'joinPublic',
    key: directory.COMMUNITY,
    name: directory.NAME,
  })
  assert.equal(third.routes[0].publicJoin, 'join')
  const privatePhone = await open(db())
  await privatePhone.run({ op: 'identity', name: 'Sam', community: false })
  assert.deepEqual(privatePhone.routes, [])
})
test('stable network and cross-category ordering leaves channel attributes intact', () => {
  const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }]
  assert.deepEqual(
    reorder(items, 'a', 'b', true).map((x) => x.key),
    ['b', 'a', 'c'],
  )
  assert.deepEqual(
    reorder(items, 'c', 'a', false).map((x) => x.key),
    ['c', 'a', 'b'],
  )
  assert.throws(() => reorder(items, 'a', 'missing', true))
  const ch = [
    { id: '1', type: 'text', private: true },
    { id: '2', type: 'voice' },
    { id: '3', type: 'text' },
  ]
  const moved = moveChannel(ch, { id: '1', target: '2', after: true })
  assert.deepEqual(
    moved.map((c) => c.id),
    ['3', '2', '1'],
  )
  assert.deepEqual(moved[2], {
    id: '1',
    type: 'text',
    private: true,
    category: 'Voice channels',
  })
})
test('Community-style automatic joins catch up in general with mixed message versions', async (t) => {
  const swarm = await require('hyperdht/testnet')(4)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const owner = newSeed()
  const host = await new Host(db(), {
    owner: id(owner),
    name: 'Community test',
    seed: newSeed(),
    internet: true,
    bootstrap,
    bind: '127.0.0.1',
  }).start()
  const clients = []
  t.after(async () => {
    await Promise.all(clients.map((c) => c.stop()))
    await host.stop()
    await swarm.destroy()
  })
  const start = (seed, route) => {
    const c = new Client(db(), seed, { name: 'Test' }, route, {
      internet: true,
      bootstrap,
    })
    clients.push(c)
    return c.start()
  }
  const primary = start(owner, parse(host.makeInvite(1, 1)))
  await wait(() => primary.status === 'Connected')
  await primary.request('listing', { on: true })
  const room = host.m.channels.find((c) => c.name === 'general').id
  const legacy = seal(owner, host.key, room, 'message', '', [primary.me], {
    text: 'Before the update',
  })
  await primary.request('post', { event: legacy })
  const current = primary.post(room, { text: 'After the update' })
  await wait(() => primary.messages.has(current) && host.announced)
  // Use the automatic join flow with a disposable host on the isolated testnet.
  const fresh = start(newSeed(), directory.route(host.key, true))
  await wait(() => fresh.status === 'Connected')
  assert.equal(fresh.via, 'HyperDHT')
  fresh.history(room)
  await wait(() => !fresh.pages.get(room)?.loading)
  assert.equal(fresh.messages.get(current)?.text, 'After the update')
  assert(!fresh.messages.has(legacy.data.uid))
  const { link } = require('../core/public-page.cjs')
  const fromPage = parse(link({ v: 1, key: host.key, name: 'Public test' }))
  const visitor = start(newSeed(), fromPage)
  await wait(() => visitor.status === 'Connected')
  await primary.request('listing', { on: false })
  const stranger = start(
    newSeed(),
    parse(link({ v: 1, key: host.key, name: 'Public test' })),
  )
  await wait(() => stranger.status === 'Denied')
})
test('a signed public listing allows an initial join through a volunteer without revealing the referring user', async (t) => {
  const swarm = await require('hyperdht/testnet')(4)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const owner = newSeed()
  const host = await new Host(db(), {
    owner: id(owner),
    name: 'Public',
    hosting: 'community',
    seed: newSeed(),
    internet: true,
    bootstrap,
    bind: '127.0.0.1',
  }).start()
  const clients = []
  t.after(async () => {
    await Promise.all(clients.map((c) => c.stop()))
    if (!host.stopping) await host.stop()
    await swarm.destroy()
  })
  const start = (seed, route) => {
    const c = new Client(db(), seed, { name: 'Public user' }, route, {
      internet: true,
      bootstrap,
    })
    clients.push(c)
    return c.start()
  }
  const direct = () => ({
    ...parse(host.makeInvite()),
    hosts: [{ host: '127.0.0.1', port: host.opts.port }],
  })
  const a = start(owner, direct()),
    b = start(newSeed(), direct())
  await wait(
    () =>
      a.status === 'Connected' && b.status === 'Connected' && host.announced,
  )
  await a.request('listing', { on: true })
  await b.pool.volunteer(true)
  await wait(() => b.pool.listener.announced && b.pool.proof?.data.publicCard)
  const card = await a.request('publicCard')
  assert(!JSON.stringify(card).includes(b.me))
  assert(!JSON.stringify(card).includes('127.0.0.1'))
  const forged = structuredClone(card)
  forged.data.routes[0] = id(newSeed())
  assert(!directory.checked(forged))
  await a.request('hosting', {
    mode: 'community',
    allowed: [],
    publicJoins: false,
  })
  await wait(() => !b.pool.proof?.data.admission)
  await a.request('hosting', {
    mode: 'community',
    allowed: [],
    publicJoins: true,
  })
  await wait(() => b.pool.proof?.data.admission)
  const result = await b.pool.listener.dht.mutableGet(decode(host.key))
  assert(directory.checked(JSON.parse(result.value)))
  await a.stop()
  await host.stop()
  await wait(() => b.meta.standby === b.me)
  const visitor = start(newSeed(), directory.route(host.key, false, card))
  const automatic = start(newSeed(), directory.route(host.key, true))
  const deadline = Date.now() + 58000
  while (
    Date.now() < deadline &&
    !(visitor.meta?.standby && automatic.meta?.standby)
  )
    await new Promise((r) => setTimeout(r, 100))
  for (const c of [visitor, automatic]) {
    assert.equal(c.meta?.standby, b.me)
    assert(c.meta.provisional)
    assert.equal(c.meta.members[c.me].role, 'member')
  }
})
test('one hop directory, signed public Networks only, live discovery and joining via HyperDHT', async (t) => {
  const swarm = await require('hyperdht/testnet')(4)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const hosts = [],
    clients = []
  t.after(async () => {
    await Promise.all(clients.map((x) => x.stop()))
    await Promise.all(hosts.map((x) => x.stop()))
    await swarm.destroy()
  })
  const friend = newSeed(),
    viewer = newSeed(),
    third = newSeed()
  async function network(name, owner = friend) {
    const h = await new Host(db(), {
      owner: id(owner),
      name,
      seed: newSeed(),
      internet: true,
      bootstrap,
      bind: '127.0.0.1',
    }).start()
    hosts.push(h)
    return h
  }
  async function join(map, h, seed, publicJoin = false, denied = false) {
    const r = publicJoin ? directory.route(h.key) : parse(h.makeInvite(1, 1))
    r.hosts = r.hosts.slice(-1)
    const c = new Client(db(), seed, { name: 'Never show this' }, r, {
      internet: true,
      bootstrap,
    })
    clients.push(c)
    map.set(c.key, c)
    directory.attach(c, map)
    c.start()
    await wait(() => c.status === (denied ? 'Denied' : 'Connected'))
    return c
  }
  const a = await network('One'),
    b = await network('Two'),
    p = await network('Private'),
    d = await network('Two hops', third)
  const f = new Map(),
    v = new Map(),
    other = new Map()
  const one = await join(f, a, friend),
    two = await join(f, b, friend)
  await join(f, p, friend)
  await join(other, b, third)
  const far = await join(other, d, third)
  await far.request('listing', { on: true })
  const me = await join(v, a, viewer)
  await assert.rejects(me.request('listing', { on: true }), /owner/)
  await assert.rejects(f.get(p.key).request('publicCard'), /private/)
  await one.request('listing', { on: true })
  await two.request('listing', { on: true })
  await wait(() => two.meta.listed && b.announced)
  const { scan } = await me.request('browse')
  const forged = await two.request('publicCard')
  forged.data.name = 'Forged'
  await me.request('contribute', { scan, cards: [forged] })
  const results = await directory.browse(v)
  assert.equal(results.reached, 1)
  assert.deepEqual(
    results.rows.filter((x) => !x.community),
    [{ key: b.key, name: 'Two', members: 2 }],
  )
  const newMember = await join(v, b, viewer, true)
  assert.equal(newMember.via, 'HyperDHT')
  assert.equal(newMember.route.publicJoin, undefined)
  assert.equal(newMember.meta.members[newMember.me].role, 'member')
  await assert.rejects(
    newMember.request('moveChannel', {
      id: b.m.channels[0].id,
      target: b.m.channels[1].id,
      after: true,
    }),
    /Administrator/,
  )
  const role = await two.request('customRole', {
    name: 'Moderated',
    color: '#AABBCC',
  })
  await two.request('updateRole', {
    id: role,
    name: 'Garden',
    color: '#FFFFFF',
    post: true,
  })
  assert.equal(b.m.roles[role].name, 'Garden')
  await two.request('moveChannel', {
    id: b.m.channels[0].id,
    target: b.m.channels[1].id,
    after: true,
  })
  await wait(() => newMember.meta.channels[1].category === 'Voice channels')
  let left = false
  newMember.on('left', () => (left = true))
  await newMember.request('leave')
  await wait(() => left)
  assert(!b.m.members[id(viewer)])
  await two.request('listing', { on: false })
  const blocked = await join(new Map(), b, newSeed(), true, true)
  assert.match(blocked.error, /no longer public/)
})
