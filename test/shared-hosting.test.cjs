const test = require('node:test'),
  assert = require('node:assert/strict')
const { newSeed, id, decode, open, seal } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const { verifyProof, allowedPacket } = require('../core/hosting.cjs')
const Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const wait = async (fn, time = 15000) => {
  for (let end = Date.now() + time; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 30))
  }
  throw Error('Timed out waiting for ' + fn)
}
async function setup(t, uses = 12) {
  const hostdb = db(),
    seed = newSeed(),
    owner = newSeed()
  const options = { owner: id(owner), seed, name: 'Shared', bind: '127.0.0.1' }
  const start = async () => {
    const host = await new Host(hostdb, options).start()
    t.after(() => host.stop())
    return host
  }
  const h = await start()
  const route = parse(h.makeInvite(1, uses))
  route.hosts = route.hosts.slice(-1)
  async function client(seed = newSeed(), store = db()) {
    const c = new Client(store, seed, { name: 'User' }, route).start()
    t.after(() => c.stop())
    await wait(() => c.status === 'Connected')
    return c
  }
  const a = await client(owner),
    b = await client(),
    c = await client(),
    d = await client()
  await wait(() => a.meta.members[d.me])
  const room = h.m.channels[0].id
  return { a, b, c, d, h, hostdb, client, room, start }
}
test('no-expiry links survive cleanup and restart but still respect limits and revocation', async (t) => {
  const { activeInvite } = require('../core/invites.cjs')
  const { h, a, start } = await setup(t)
  const issue = async (days, reusable = false) =>
    parse(await a.request('invite', { days, uses: 1, reusable })).code
  const single = await issue('never')
  const unlimited = await issue('never', true)
  const timed = await issue(30)
  const later = Date.now() + 400 * 86400000
  assert.equal(h.m.invites[single].expires, null)
  assert(activeInvite(h.m.invites[single], later))
  assert(!activeInvite(h.m.invites[timed], later))
  assert(!activeInvite({ uses: 1 }))
  for (const days of [null, 0, -1, 366, 'forever'])
    assert.throws(() => h.makeInvite(days), /Invalid invitation limits/)
  h.m.invites[timed].expires = Date.now() - 1
  await issue(1)
  assert(!h.m.invites[timed])
  await a.stop()
  await h.stop()
  const restarted = await start()
  const route = parse(restarted.makeInvite())
  const connect = async (code, status, seed = newSeed()) => {
    const c = new Client(
      db(),
      seed,
      { name: 'Visitor' },
      {
        ...route,
        hosts: route.hosts.slice(-1),
        code,
      },
    ).start()
    t.after(() => c.stop())
    await wait(() => c.status === status)
    return c
  }
  const owner = await connect(route.code, 'Connected', a.seed)
  await connect(single, 'Connected')
  await connect(single, 'Denied')
  await connect(unlimited, 'Connected')
  await connect(unlimited, 'Connected')
  await owner.request('revoke', { code: unlimited })
  await connect(unlimited, 'Denied')
})
test('offline reusable admission, encrypted two-way chat, then primary imports a disconnected newcomer before merging posts', async (t) => {
  const { a, b, d, h, start, room } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  const link = await a.request('invite', {
    days: 'never',
    uses: 1,
    reusable: true,
  })
  const route = parse(link)
  route.hosts = route.hosts.slice(-1)
  assert(route.fallback)
  assert(route.fallback.data.expires > Date.now())
  assert(route.fallback.data.expires <= Date.now() + 7 * 86400000)
  await wait(() => b.pool.proof?.data.admission)
  assert(!JSON.stringify(b.pool.proof).includes(route.code))
  await a.stop()
  await h.stop()
  await wait(() => d.meta.standby === b.me && b.meta.standby === b.me)
  const visitor = new Client(
    db(),
    newSeed(),
    { name: 'Visitor' },
    route,
  ).start()
  t.after(() => visitor.stop())
  await wait(() => visitor.status === 'Connected')
  assert(visitor.meta.provisional)
  await wait(() => d.meta.members[visitor.me])
  const msg = visitor.post(room, { text: 'hello while away' })
  await wait(() => d.messages.has(msg))
  const reply = d.post(room, { text: 'hello back' })
  await wait(() => visitor.messages.has(reply))
  await assert.rejects(visitor.request('listing', { on: true }), /primary/)
  await visitor.stop()
  const restarted = await start()
  await wait(() => restarted.m.members[visitor.me])
  assert.equal(restarted.m.members[visitor.me].role, 'member')
  assert.equal(restarted.m.members[visitor.me].name, 'Visitor')
  await wait(
    () =>
      restarted.db.event(restarted.scope, msg) &&
      restarted.db.event(restarted.scope, reply),
  )
  assert.equal(
    restarted.m.welcomes.filter((x) => x.user === visitor.me).length,
    1,
  )
})
test('only authorized applications reach the roster, including read-only invitations', async (t) => {
  const { a, b, c, d, h } = await setup(t)
  const { application, member, roster } = require('../core/admission.cjs')
  const settings = { mode: 'trusted', allowed: [b.me] }
  await a.request('hosting', settings)
  await wait(() => b.meta.sharing.mode === 'trusted')
  await b.pool.volunteer(true)
  const link = parse(
    await a.request('invite', { uses: 1, role: 'reader', reusable: true }),
  )
  const limited = parse(await a.request('invite', { uses: 10 }))
  assert(!limited.fallback)
  const host = link.fallback.data.hosts[0]
  const applicant = new Client(db(), newSeed(), { name: 'Reader' }, link)
  const request = application(applicant, host)
  await wait(() => b.pool.proof?.data.admission)
  const snapshot = b.pool.proof.data
  const admit = (r) => member(h.key, snapshot.admission, host.key, r)
  assert.equal(admit(request).role, 'reader')
  assert.throws(() =>
    admit({ ...request, data: { ...request.data, name: 'Changed' } }),
  )
  assert.throws(() => admit({ ...request, ticket: '' }))
  assert.throws(() => admit(application(c, host)))
  assert.throws(() =>
    admit(application({ ...applicant, route: limited }, host)),
  )
  assert.throws(() =>
    admit(application({ ...applicant, route: { publicJoin: 'join' } }, host)),
  )
  assert.throws(() => roster(snapshot, host.key, [request, request]))
  assert.throws(() => roster(snapshot, a.me, [request]))
  const expired = structuredClone(snapshot.admission)
  expired.grants[request.data.access].expires = Date.now() - 10
  assert.throws(() => member(h.key, expired, host.key, request))
  assert.equal(
    roster(snapshot, host.key, [request]).members[applicant.me].role,
    'reader',
  )
  assert(!snapshot.members[applicant.me])
  const args = { key: host.key, application: request }
  await assert.rejects(d.request('acceptJoin', args), /Unauthorized/)
  await a.request('hosting', { ...settings, offlineJoins: false })
  await assert.rejects(b.request('acceptJoin', args))
  await a.request('hosting', {
    ...settings,
    offlineJoins: true,
    inviteJoins: false,
  })
  await assert.rejects(b.request('acceptJoin', args))
  await a.request('hosting', { ...settings, inviteJoins: true })
  await b.request('acceptJoin', args)
  assert.equal(h.m.members[applicant.me].role, 'reader')
  await a.request('ban', { user: applicant.me })
  await assert.rejects(b.request('acceptJoin', args))
  await a.request('revoke', { code: link.code })
  await wait(() => !b.pool.proof?.data.admission)
  await assert.rejects(b.request('acceptJoin', args))
})
test('opted-in volunteers serve completed encrypted uploads during primary outage', async (t) => {
  const { a, b, c, d, h, room } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof && b.pool.report.ready)
  await b.request('transferPart', { action: 'cache', enable: true })
  const init = { action: 'progress', room, count: 2, hash: 'a'.repeat(64) }
  const { key } = await a.request('transferPart', init)
  const packet = {
    action: 'put',
    room,
    key,
    count: 2,
    index: 0,
    content: Buffer.alloc(262144, 9).toString('base64'),
  }
  await a.request('transferPart', packet)
  assert.equal((await a.request('transferPart', init)).next, 1)
  await a.request('transferPart', { ...packet, index: 1, content: 'dGVzdA==' })
  await wait(() => b.db.get('volunteerFiles:' + h.key)?.[key]?.next === 2)
  assert.equal(c.db.get('volunteerFiles:' + h.key), undefined)
  await a.stop()
  await h.stop()
  await wait(() => d.status === 'Connected' && d.meta.standby === b.me)
  const get = { action: 'get', room, key, count: 2, index: 0, author: a.me }
  assert.equal((await d.request('transferPart', get)).content, packet.content)
  await assert.rejects(d.request('transferPart', { ...get, author: b.me }))
})
test('Network photos require admin permission and survive community handoff', async (t) => {
  const { a, b, d, h, start } = await setup(t)
  // A solid 160 x 160 WebP. The host suite runs without platform image libraries.
  const photo =
    'data:image/webp;base64,UklGRiQAAABXRUJQVlA4TBcAAAAvn8AnAAfQkU60qP8BAEX6/58i+p/6AQA='
  await assert.rejects(b.request('networkPhoto', { photo }), /permission/)
  await assert.rejects(
    a.request('networkPhoto', { photo: photo.slice(0, -6), name: 'Invalid' }),
    /valid Network photo/,
  )
  assert.equal(h.m.name, 'Shared')
  await a.request('networkPhoto', { photo, name: 'New name' })
  await wait(() => d.meta.photo === photo && d.meta.name === 'New name')
  await a.request('networkPhoto', { photo: '' })
  await wait(() => d.meta.photo === '')
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof)
  await a.request('networkPhoto', { photo })
  await wait(
    () =>
      d.pool.proof?.data.photo === photo && b.pool.proof?.data.photo === photo,
  )
  await a.stop()
  await h.stop()
  await wait(() => d.status === 'Connected' && d.meta.standby === b.me)
  assert.equal(d.meta.photo, photo)
  const restarted = await start()
  assert.equal(restarted.m.photo, photo)
})
test('secondary roles survive handoff and restart without leaking private channels', async (t) => {
  const { a, b, c, d, h, start } = await setup(t)
  const first = await a.request('customRole', {
    name: 'Blue',
    color: '#1133AA',
  })
  const second = await a.request('customRole', {
    name: 'Writers',
    mentionRoles: true,
    color: '#22FFAA',
    post: true,
  })
  const room = await a.request('channel', {
    channel: { name: 'work', type: 'text', allow: second },
  })
  for (const user of [b.me, d.me])
    await a.request('role', { user, roles: [first, second] })
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  await wait(() =>
    d.pool.proof?.data.members[b.me].extraRoles?.includes(second),
  )
  await a.stop()
  await h.stop()
  await wait(() =>
    [b, c, d].every((x) => x.status === 'Connected' && x.meta.standby === b.me),
  )
  assert.deepEqual(d.meta.members[b.me].extraRoles, [second])
  assert(!c.meta.channels.some((x) => x.id === room))
  const message = d.post(room, {
    text: '@Writers with secondary access',
    mentions: [{ kind: 'role', id: second, start: 0, end: 8 }],
  })
  await wait(() => b.messages.has(message))
  assert(b.messages.get(message).mentions[0].hit)
  const mirrored = b.db.event(b.pool.copy, message)
  assert.deepEqual(mirrored.mentionGrants, ['role'])
  assert(
    !allowedPacket(
      b.pool.proof,
      { ...mirrored, mentionGrants: ['everyone'] },
      b.me,
    ),
  )
  assert(!c.messages.has(message))
  const restarted = await start()
  assert.deepEqual(restarted.m.members[d.me].extraRoles, [second])
})
test('synchronized members take two turns hosting, keep DMs private, reconcile and rejoin primary', async (t) => {
  const { a, b, c, d, h, room, start, client } = await setup(t)
  await assert.rejects(b.pool.volunteer(true), /permission/)
  await assert.rejects(
    b.request('hosting', { mode: 'community', allowed: [] }),
    /owner/,
  )
  await a.request('hosting', { mode: 'trusted', allowed: [b.me, c.me] })
  await wait(() => b.meta.sharing.allowed.includes(b.me))
  const dm = 'dm:' + [a.me, d.me].sort().join(',')
  const secret = a.post(dm, { text: 'Only two people' })
  await wait(() => d.messages.has(secret))
  await b.pool.volunteer(true)
  await c.pool.volunteer(true)
  await wait(() =>
    [b, c, d].every((x) => x.pool.proof?.data.hosts.length === 2),
  )
  const snapshot = b.pool.proof
  assert(!JSON.stringify(snapshot).includes(h.opts.seed))
  assert(!JSON.stringify(snapshot).includes(d.route.code))
  assert(!JSON.stringify(b.db.export()).includes(h.opts.seed))
  assert(!b.messages.has(secret))
  assert.throws(() =>
    open(b.seed, h.key, b.db.event(b.pool.copy, secret).event),
  )
  const fake = structuredClone(snapshot)
  fake.data.owner = b.me
  assert.throws(() => verifyProof(h.key, fake))
  const uid = d.post(room, { text: 'before shutdown' })
  await wait(() => c.db.event(c.pool.copy, uid) && b.db.event(b.pool.copy, uid))
  await a.stop()
  await h.stop()
  await wait(() =>
    [b, c, d].every((x) => x.status === 'Connected' && x.meta.standby === b.me),
  )
  await assert.rejects(
    b.request('channel', { channel: { type: 'text', name: 'bypass' } }),
    /primary/,
  )
  assert.equal(b.meta.owner, a.me)
  assert.equal(b.meta.members[b.me].role, 'member')
  const first = d.post(room, { text: 'on first standby' })
  await wait(() => b.messages.has(first) && c.db.event(c.pool.copy, first))
  await b.stop()
  await wait(() =>
    [c, d].every((x) => x.status === 'Connected' && x.meta.standby === c.me),
  )
  const second = c.post(room, {
    text: 'on second standby',
    file: { name: 'note.txt', url: 'data:text/plain;base64,dHdv' },
  })
  await wait(() => d.messages.get(second)?.file?.name === 'note.txt')
  await d.stop()
  const restarted = await client(d.seed, d.db)
  assert.equal(restarted.meta.standby, c.me)
  assert(restarted.messages.has(second))
  const root = await start()
  const returned = await client(a.seed, a.db)
  await wait(
    () => returned.messages.has(first) && returned.messages.has(second),
  )
  await wait(() =>
    [c, restarted].every((x) => x.status === 'Connected' && !x.meta.standby),
  )
  assert.equal(root.m.owner, a.me)
  assert.equal(
    [...root.db.rows(root.scope)].filter((r) => r.event.data.uid === first)
      .length,
    1,
  )
  const back = returned.post(room, { text: 'back online' })
  await wait(() => restarted.messages.has(back) && c.messages.has(back))
})
test('community consent, opt out, access removal and stale or protected routes', async (t) => {
  const { a, b, c, d, h } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  assert.equal(b.pool.listener, undefined)
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof)
  assert(!c.pool.listener)
  assert.equal(b.meta.members[b.me].role, 'member')
  const old = d.pool.proof
  assert(d.pool.candidates().some((x) => x.host))
  for (const prefs of [
    { mode: 'relay', relay: '127.0.0.1:1234' },
    { mode: 'tor', onion: 'a'.repeat(56) + '.onion:1234' },
  ]) {
    d.prefs = prefs
    assert(!d.pool.candidates().some((x) => x.host))
  }
  d.prefs = {}
  await b.pool.volunteer(false)
  await wait(() => !d.pool.proof)
  assert.equal(b.pool.listener, null)
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof)
  assert.throws(() => verifyProof(h.key, old, d.pool.proof.data.version))
  await a.request('hosting', { mode: 'owner', allowed: [] })
  await wait(() => !b.pool.listener && !d.pool.proof)
  assert(!b.db.get(b.pool.slot))
  assert(!d.pool.candidates().some((x) => x.host))
  await assert.rejects(b.request('publish'), /authorized/)
})
test('chunked history, restricted rooms, stale role checks and offline opt-out', async (t) => {
  const { a, b, c, d, h, room, start, client } = await setup(t)
  const hidden = await a.request('channel', {
    channel: { name: 'secret-admin-room', type: 'text', private: true },
  })
  const old = []
  for (let i = 0; i < 260; i++) {
    const event = seal(
      a.seed,
      h.key,
      room,
      'message',
      '',
      [a.me, b.me, c.me, d.me],
      { text: 'history ' + i },
    )
    h.post({ user: a.me }, event)
    old.push(event.data.uid)
  }
  await a.request('hosting', { mode: 'trusted', allowed: [b.me, c.me] })
  await wait(() => b.meta.sharing.mode === 'trusted')
  await b.pool.volunteer(true)
  assert.equal([...b.db.rows(b.pool.copy)].length, 260)
  await c.pool.volunteer(true)
  assert.equal([...c.db.rows(c.pool.copy)].length, 260)
  assert(!JSON.stringify(b.pool.proof).includes('secret-admin-room'))
  const forbidden = seal(b.seed, h.key, hidden, 'message', '', [b.me, a.me], {
    text: 'forged',
  })
  assert(!allowedPacket(b.pool.proof, { event: forbidden }, a.me))
  await a.request('role', { user: b.me, role: 'reader' })
  await wait(
    () =>
      c.meta.members[b.me].role === 'reader' &&
      b.meta.members[b.me].role === 'reader',
  )
  const unauthorized = seal(b.seed, h.key, room, 'message', '', [b.me, d.me], {
    text: 'read only',
  })
  assert(!allowedPacket(c.pool.proof, { event: unauthorized }, d.me))
  await h.stop()
  await a.stop()
  await wait(() => b.meta.standby === b.me && c.meta.standby === b.me)
  await b.pool.volunteer(false)
  await wait(() => d.meta.standby === c.me)
  assert(!b.pool.listener)
  const back = await start()
  await wait(() => !back.m.sharing.hosts.some((x) => x.user === b.me))
  assert.equal(back.m.sharing.hosts.length, 1)
})
test('all hosts offline queues a post until a volunteer restarts', async (t) => {
  const { a, b, c, d, h, room, client } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  await wait(() => c.pool.proof && d.pool.proof)
  await a.stop()
  await b.stop()
  await h.stop()
  await wait(() => d.status !== 'Connected')
  const queued = d.post(room, { text: 'all offline' })
  assert.equal(d.pending.length, 1)
  const back = await client(b.seed, b.db)
  await wait(
    () =>
      !d.pending.length && back.messages.has(queued) && c.messages.has(queued),
  )
  assert.equal(back.meta.standby, b.me)
})

test('a stalled route yields to a verified volunteer and queued posts survive the switch', async (t) => {
  const { a, b, c, d, h, room } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [] })
  await wait(() => b.meta.sharing.mode === 'community')
  await b.pool.volunteer(true)
  await wait(() => c.pool.proof && d.pool.proof)
  const sockets = new Set()
  const blackhole = require('node:net').createServer((s) => {
    sockets.add(s)
    s.on('error', () => {})
  })
  await new Promise((resolve) => blackhole.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    for (const s of sockets) s.destroy()
    blackhole.close()
  })
  const candidates = d.pool.candidates.bind(d.pool)
  const original = candidates()[0]
  d.pool.candidates = () => [
    original,
    {
      ...original,
      target: { host: '127.0.0.1', port: blackhole.address().port },
    },
    ...candidates().slice(1),
  ]
  await h.stop()
  await wait(() => sockets.size)
  const queued = d.post(room, { text: 'one delivery' })
  await wait(
    () =>
      d.meta.standby === b.me && !d.pending.length && b.messages.has(queued),
    2500,
  )
  assert.equal(
    [...b.db.rows(b.pool.copy)].filter((x) => x.event.data.uid === queued)
      .length,
    1,
  )
  const voice = d.meta.channels.find((x) => x.type === 'voice').id
  await d.request('voice', { room: voice })
  const probes = []
  d.pool.probe = async (entry) => {
    probes.push(entry.key)
  }
  d.pool.prefer()
  assert(probes.length)
  assert(probes.every((key) => key === d.key))
})

test('Mesh routes only with consent, repairs an ordered gap, reassigns and withdraws', async (t) => {
  const { a, b, c, d, h, room } = await setup(t)
  const settings = { mode: 'trusted', allowed: [b.me, c.me], mesh: 2 }
  await assert.rejects(d.request('hosting', settings))
  await assert.rejects(a.request('hosting', { ...settings, mesh: 4 }))
  await a.request('hosting', settings)
  await wait(() => c.meta.sharing.mesh?.copies === 2)
  for (const peer of [b, c]) {
    peer.pool.mesh.configure({ use: false, slots: 2 })
    await peer.pool.volunteer(true)
  }
  await wait(() => d.pool.mesh.health?.rows.length === 2)
  assert.equal(d.pool.mesh.route, undefined)
  assert.equal(d.pool.mesh.report().via, null)
  assert.throws(() => d.pool.mesh.configure({ use: true, slots: 100 }))
  d.pool.mesh.configure({ use: true, slots: 0 })
  await wait(() => d.pool.mesh.report().via)
  const first = d.pool.mesh.report().via === b.me ? b : c,
    second = first === b ? c : b
  const msg = a.post(room, { text: 'through a member' })
  await wait(() => d.messages.has(msg))
  assert.equal(d.pool.mesh.received, 1)
  assert.equal(first.pool.mesh.delivered, 1)
  assert.equal(d.messages.get(msg).text, 'through a member')
  await wait(() => a.pool.mesh.health?.rows.every((x) => x.stored))
  await wait(() => !a.pool.mesh.waiting.length)
  const dm = 'dm:' + [a.me, d.me].sort().join(',')
  const priv = a.post(dm, { text: 'remains on primary' })
  await wait(() => d.messages.has(priv))
  assert.equal(d.pool.mesh.received, 1)
  assert.equal(first.pool.mesh.delivered, 1)
  // A repair request may not be used to retrieve a different member's DM.
  assert.equal(await first.request('meshRepair', { uid: priv }), false)
  assert.throws(() =>
    first.pool.mesh.peer(
      { remotePublicKey: decode(d.me) },
      { version: 1, network: h.key },
    ),
  )
  const old = first.pool.mesh.forward.bind(first.pool.mesh)
  first.pool.mesh.forward = () => {
    first.pool.mesh.forward = old
  }
  const missing = a.post(room, { text: 'recover me' })
  const next = a.post(room, { text: 'after gap' })
  await wait(() => d.messages.has(next))
  assert(d.messages.has(missing))
  assert.equal(d.pool.mesh.repaired, 1)
  await wait(() => d.pool.mesh.report().via === second.me)
  await second.pool.volunteer(false)
  await wait(() => !d.pool.mesh.report().via)
  const safe = a.post(room, { text: 'back on primary' })
  await wait(() => d.messages.has(safe))
  await a.request('hosting', { ...settings, mesh: false })
  await wait(() => !first.pool.mesh.enabled && !d.pool.mesh.enabled)
  assert.equal(first.pool.mesh.feeds.size, 0)
  assert.equal(h.m.sharing.mesh, undefined)
})
test('Mesh relays signed outage posts across isolated member hosts and deduplicates on return', async (t) => {
  const { a, b, c, d, h, room, start } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 3 })
  await wait(() => c.meta.sharing.mesh)
  for (const v of [b, c]) {
    v.pool.mesh.configure({ slots: 5, use: false })
    await v.pool.volunteer(true)
  }
  await wait(
    () =>
      c.pool.mesh.links.peers.size === 1 && b.pool.mesh.links.peers.size === 1,
  )
  const right = c.pool.listener,
    left = b.pool.listener
  // Force separate fallback groups, keeping their authorized peer link.
  for (const v of [c, b, d]) {
    const original = v.pool.candidates.bind(v.pool)
    const local = v === c ? right : left
    v.pool.candidates = () =>
      original().filter((x) => !x.host || x.key === local.transport)
  }
  await a.stop()
  await h.stop()
  await wait(() =>
    [b, c, d].every((v) => v.status === 'Connected' && v.meta.standby),
  )
  assert.equal(c.meta.standby, c.me)
  const uid = d.post(room, { text: 'across the partition' })
  await wait(() => c.messages.has(uid))
  assert.equal(c.pool.mesh.links.imported, 1)
  assert.equal(c.messages.get(uid).text, 'across the partition')
  const reply = c.post(room, { text: 'cross-host reply' })
  await wait(() => d.messages.has(reply))
  const restarted = await start()
  await wait(
    () =>
      restarted.db.event(restarted.scope, reply) &&
      restarted.db.event(restarted.scope, uid),
    25000,
  )
  assert.equal(
    [...restarted.db.rows(restarted.scope)].filter(
      (x) => x.event.data.uid === uid,
    ).length,
    1,
  )
})
test('Mesh fills independent delivery slots and keeps overflow on the primary', async (t) => {
  const { a, b, c, d, h, room, client } = await setup(t)
  const other = await client(),
    extra = await client()
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 3 })
  await wait(() => c.meta.sharing.mesh)
  for (const host of [b, c]) {
    host.pool.mesh.configure({ slots: 1, use: false })
    await host.pool.volunteer(true)
  }
  const members = [d, other, extra]
  await wait(() => members.every((m) => m.pool.mesh.health?.rows.length === 2))
  d.pool.mesh.configure({ use: true, slots: 0 })
  await wait(
    () =>
      d.pool.mesh.report().via &&
      other.pool.mesh.health.rows.some((x) => x.load),
  )
  other.pool.mesh.configure({ use: true, slots: 0 })
  await wait(
    () =>
      other.pool.mesh.report().via &&
      extra.pool.mesh.health.rows.every((x) => x.load),
  )
  extra.pool.mesh.configure({ use: true, slots: 0 })
  assert.notEqual(d.pool.mesh.report().via, other.pool.mesh.report().via)
  const uid = a.post(room, { text: 'all three paths' })
  await wait(() => members.every((m) => m.messages.has(uid)))
  assert.equal(extra.pool.mesh.report().via, null)
  assert.equal(a.pool.mesh.waiting.length, 1)
  await wait(() => a.pool.mesh.waiting.length === 0)
  assert.equal(b.pool.mesh.delivered, 1)
  assert.equal(c.pool.mesh.delivered, 1)
  await a.request('hosting', { mode: 'owner', allowed: [] })
  await wait(() => !d.pool.mesh.enabled && !c.pool.options && !b.pool.options)
  assert(![...h.clients].some((s) => s.meshRoute))
  assert.equal(b.pool.mesh.links.peers.size, 0)
})
test('Mesh gateway carries an authenticated member, verified history and live traffic with direct fallback', async (t) => {
  const { a, b, c, d, h, room, client } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ slots: 4, use: false })
  await b.pool.volunteer(true)
  await wait(() => d.pool.mesh.health?.rows.length)
  const settings = { use: true, slots: 0, gateway: true }
  d.pool.mesh.configure(settings)
  await wait(() => d.via === 'Mesh' && d.pool.mesh.report().shared)
  const session = [...h.clients].find((s) => s.user === d.me)
  assert.equal(session.gatewayParent.user, b.me)
  assert.equal(session.gatewayUser, d.me)
  const uid = d.post(room, { text: 'going through a volunteer' })
  await wait(() => c.messages.has(uid) && d.messages.has(uid))
  const dm = 'dm:' + [a.me, d.me].sort().join(',')
  await d.stop()
  const missed = a.post(room, { text: 'recover from mirror' })
  const privateId = a.post(dm, { text: 'only via inner stream' })
  await wait(() => b.db.event(b.pool.copy, privateId))
  const back = await client(d.seed, d.db)
  assert.equal(back.via, 'Mesh')
  assert.equal(back.messages.get(missed)?.text, 'recover from mirror')
  assert.equal(back.messages.get(privateId)?.text, 'only via inner stream')
  assert.equal(back.pool.mesh.history, 1)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: false })
  await wait(
    () =>
      back.status === 'Connected' &&
      back.via === 'TCP' &&
      !back.meta.sharing.mesh,
  )
  assert(![...h.clients].some((s) => s.gatewayParent))
})

test('Mesh shares 128 primary sockets among 129 distinct connected members', async (t) => {
  const { a, b, c, d, h, room } = await setup(t)
  const clients = []
  const seeds = Array.from({ length: 125 }, newSeed)
  t.after(async () => {
    await Promise.all(clients.map((x) => x.stop()))
  })
  for (const seed of seeds)
    h.m.members[id(seed)] = {
      name: 'Peer',
      role: 'member',
      presence: 'online',
      bio: '',
      pronouns: '',
      status: '',
      avatar: '',
    }
  await a.request('hosting', { mode: 'trusted', allowed: [b.me], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ slots: 4, use: false })
  await b.pool.volunteer(true)
  await wait(() => d.pool.mesh.health?.rows.length)
  d.pool.mesh.configure({ use: true, slots: 0, gateway: true })
  await wait(() => d.pool.mesh.report().shared)
  for (let i = 0; i < seeds.length; i += 16) {
    for (const seed of seeds.slice(i, i + 16))
      clients.push(new Client(db(), seed, { name: 'Peer' }, a.route).start())
    await wait(() => clients.every((x) => x.status === 'Connected'), 30000)
  }
  assert.equal(h.clients.size, 129)
  assert.equal([...h.clients].filter((x) => !x.gatewayParent).length, 128)
  assert.equal(new Set([...h.clients].map((x) => x.user)).size, 129)
  const uid = d.post(room, { text: '129 recipients' })
  await wait(
    () => [a, b, c, d, ...clients].every((x) => x.messages.has(uid)),
    30000,
  )
  // Avoid a roster broadcast for every remaining test socket during teardown.
  await h.stop()
})
test('Mesh requires the exact stored event and repairs a skipped copy without rewinding the cursor', async (t) => {
  const { a, b, h, room } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ slots: 2, use: false })
  await b.pool.volunteer(true)
  await wait(() => a.pool.mesh.health?.rows.length)
  const receive = b.pool.receive.bind(b.pool)
  let skip = true
  b.pool.receive = (item, ...args) => {
    if (skip) {
      skip = false
      return
    }
    return receive(item, ...args)
  }
  const missing = a.post(room, { text: 'skipped by replica' })
  const later = a.post(room, { text: 'newer post' })
  await wait(() => b.db.event(b.pool.copy, later))
  const cursor = b.pool.options.cursors[h.key]
  assert(!b.db.event(b.pool.copy, missing))
  await wait(() => a.pool.mesh.waiting.some((x) => x.uid === missing))
  assert(cursor > h.db.event(h.scope, missing).seq)
  await wait(
    () => b.db.event(b.pool.copy, missing) && !a.pool.mesh.waiting.length,
    20000,
  )
  assert.equal(b.pool.options.cursors[h.key], cursor)
  assert.equal(
    b.db.event(b.pool.copy, missing).event.sig,
    h.db.event(h.scope, missing).event.sig,
  )
})

test('Mesh reconnects two fully separated volunteer groups and merges both branches once', async (t) => {
  const { a, b, c, d, h, room, start } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  let separated = true
  for (const v of [b, c]) {
    const links = v.pool.mesh.links,
      original = links.targets.bind(links)
    links.targets = () => (separated ? [] : original())
    v.pool.mesh.configure({ slots: 4, use: false })
    await v.pool.volunteer(true)
  }
  await wait(
    () => d.pool.proof?.data.hosts.length === 2 && b.pool.mine && c.pool.mine,
  )
  // Keep each client with its own volunteer until the cable is reconnected.
  const reconnect = []
  for (const v of [b, c, d]) {
    const original = v.pool.candidates.bind(v.pool)
    const key = (v === c ? c : b).pool.listener.transport
    v.pool.candidates = () => original().filter((x) => !x.host || x.key === key)
    reconnect.push(() => {
      v.pool.candidates = original
    })
  }
  await a.stop()
  await h.stop()
  await wait(() =>
    [b, c, d].every((v) => v.status === 'Connected' && v.meta.standby),
  )
  const first = d.post(room, { text: 'left' })
  const second = c.post(room, { text: 'right' })
  await wait(() => b.messages.has(first) && c.messages.has(second))
  assert(!d.messages.has(second) && !c.messages.has(first))
  separated = false
  reconnect.forEach((f) => f())
  b.pool.mesh.tick()
  c.pool.mesh.tick()
  await wait(() => d.messages.has(second) && c.messages.has(first))
  const primary = await start()
  await wait(
    () => [first, second].every((uid) => primary.db.event(primary.scope, uid)),
    30000,
  )
  await wait(
    () => [b, c, d].every((v) => !v.delegate && v.status === 'Connected'),
    30000,
  )
  for (const uid of [first, second]) {
    assert.equal(
      [...primary.db.rows(primary.scope)].filter(
        (row) => row.event.data.uid === uid,
      ).length,
      1,
    )
    await wait(() => [b, c, d].every((v) => !v.db.event(v.pool.unsent, uid)))
  }
})
test('Mesh ignores a supplied body that does not match its primary history ticket', async (t) => {
  const { a, b, d, room, client } = await setup(t)
  await a.request('hosting', { mode: 'community', allowed: [], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ slots: 3, use: false })
  await b.pool.volunteer(true)
  await wait(() => d.pool.mesh.health?.rows.length)
  d.pool.mesh.configure({ use: true, slots: 0, gateway: true })
  await wait(() => d.pool.mesh.report().shared)
  await d.stop()
  const uid = a.post(room, { text: 'authentic' })
  await wait(() => b.db.event(b.pool.copy, uid))
  const original = b.db.event.bind(b.db)
  b.db.event = (scope, id) => {
    const item = original(scope, id)
    if (scope === b.pool.copy && id === uid && item)
      item.event.data.body = 'wrong'
    return item
  }
  const back = await client(d.seed, d.db)
  assert.equal(back.via, 'TCP')
  assert.equal(back.messages.get(uid).text, 'authentic')
  assert.equal(back.pool.mesh.history, 0)
})

test('Mesh 2 offline admins renew only the signed checkpoint and apply bounded timeouts', async (t) => {
  const { a, b, c, d, h, room } = await setup(t)
  await a.request('role', { user: c.me, role: 'admin' })
  await a.request('hosting', {
    mode: 'trusted',
    allowed: [b.me],
    mesh: 2,
    delegation: true,
  })
  await wait(() => b.meta.sharing.mesh?.delegation)
  b.pool.mesh.configure({ use: false, slots: 5 })
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof && c.pool.proof)
  const base = c.pool.proof.data.expires
  await a.stop()
  await h.stop()
  await wait(() =>
    [b, c, d].every((x) => x.status === 'Connected' && x.delegate),
  )
  assert.throws(() => d.request('meshAdmin', { action: 'renew' }))
  assert.throws(() =>
    c.request('meshAdmin', { action: 'timeout', target: c.me }),
  )
  await assert.rejects(c.request('ban', { user: d.me }))
  await c.request('meshAdmin', { action: 'renew' })
  await wait(() => d.pool.proof.data.expires > base)
  assert.equal(d.pool.proof.data.expires, base + 7 * 86400000)
  const fake = structuredClone(d.pool.proof)
  fake.data.owner = c.me
  assert.throws(() => verifyProof(c.key, fake))
  const extra = structuredClone(d.pool.proof)
  extra.data.expires += 1000
  assert.throws(() => verifyProof(c.key, extra))
  await c.request('meshAdmin', { action: 'timeout', target: d.me })
  await wait(() => d.meta.members[d.me].until > Date.now())
  const blocked = seal(d.seed, h.key, room, 'message', '', [d.me, b.me], {
    text: 'no',
  })
  await assert.rejects(d.request('post', { event: blocked }), /timed out/)
  assert.equal(d.meta.owner, a.me)
})
test('Mesh 2 channel order and edit winners converge regardless of arrival order', async (t) => {
  const { a, b, c, h, room } = await setup(t)
  const at = Date.now()
  const item = (kind, ref, text, n) => ({
    event: seal(
      a.seed,
      h.key,
      room,
      kind,
      ref,
      [a.me, b.me, c.me],
      { text },
      false,
      [at, n],
    ),
    time: Date.now(),
    seq: n + 1,
  })
  const future = seal(
    a.seed,
    h.key,
    room,
    'message',
    '',
    [a.me, b.me],
    { text: 'future' },
    false,
    [Date.now() + 300000, 0],
  )
  await assert.rejects(
    a.request('post', { event: future }),
    /Invalid Mesh timestamp/,
  )
  const first = item('message', '', 'one', 1),
    second = item('message', '', 'two', 2)
  const uid = first.event.data.uid
  const early = item('edit', uid, 'early', 3),
    late = item('edit', uid, 'late', 4)
  for (const row of [first, second, early, late]) b.apply(row)
  for (const row of [second, first, late, early]) c.apply(row)
  assert.deepEqual(
    b
      .timeline(room)
      .filter((m) => [uid, second.event.data.uid].includes(m.id))
      .map((m) => m.text),
    ['late', 'two'],
  )
  assert.deepEqual(
    c
      .timeline(room)
      .filter((m) => [uid, second.event.data.uid].includes(m.id))
      .map((m) => m.text),
    ['late', 'two'],
  )
})
test('Mesh 3 call backup is authenticated before failure and takes over without a new dial', async (t) => {
  const { a, b, c, d, h } = await setup(t)
  await a.request('hosting', { mode: 'trusted', allowed: [b.me], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ use: false, slots: 6 })
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof && c.pool.proof)
  const room = h.m.channels.find((x) => x.type === 'voice').id
  for (const x of [c, d]) {
    x.pool.mesh.configure({ use: true, slots: 0 })
    await x.request('voice', { room })
  }
  await wait(() =>
    [c, d].every(
      (x) =>
        x.pool.mesh.calls.backup?.ready && x.pool.mesh.route?.mediaPeers?.size,
    ),
  )
  const ready = d.pool.mesh.calls.backup.s
  assert(![...b.pool.listener.clients].some((s) => s.voice))
  let frame
  d.media.receive = (r) => (frame = r)
  require('../core/transport.cjs').send(c.media.stream(d.me), {
    media: 'opaque',
    to: d.me,
  })
  await wait(() => frame)
  assert.equal(frame.from, c.me)
  assert.equal(b.pool.mesh.calls.forwarded, 1)
  await a.stop()
  await h.stop()
  await wait(
    () =>
      d.status === 'Connected' &&
      d.delegate &&
      c.status === 'Connected' &&
      c.delegate,
  )
  assert.equal(d.s, ready)
  assert.equal(d.pool.mesh.calls.migrations, 1)
  assert.equal(d.activeVoice, room)
  await wait(() => d.meta.members[c.me].voice === room)
})
test('Mesh 3 encrypted file copies refill a later volunteer and serve a live recipient', async (t) => {
  const { a, b, c, d, room } = await setup(t)
  await a.request('hosting', {
    mode: 'trusted',
    allowed: [b.me, c.me],
    mesh: 2,
  })
  await wait(() => b.meta.sharing.mesh)
  for (const v of [b, c]) {
    v.pool.mesh.configure({ use: false, slots: 5 })
    await v.pool.volunteer(true)
  }
  await wait(
    () => b.pool.mesh.links.peers.size && d.pool.mesh.health?.rows.length === 2,
  )
  await b.request('transferPart', { action: 'cache', enable: true })
  const { key } = await a.request('transferPart', {
    action: 'progress',
    room,
    count: 1,
    hash: 'e'.repeat(64),
  })
  await a.request('transferPart', {
    action: 'put',
    room,
    key,
    count: 1,
    index: 0,
    content: 'YWJj',
  })
  await wait(() => b.db.get('volunteerFiles:' + b.key)?.[key])
  await c.request('transferPart', { action: 'cache', enable: true })
  const file = b.db.get('volunteerFiles:' + b.key)[key]
  const copy = b.db.event('volunteerFiles:' + b.key + ':' + key, key + '.0')
  assert.equal(typeof copy.packet.data.body, 'string')
  assert.equal(copy.packet.data.content, undefined)
  const forged = { ...copy, key, index: 0, count: 1, until: file.until + 1 }
  assert.throws(() =>
    require('../core/mesh-files.cjs').peer(
      c.pool.mesh,
      { files: true, fetching: { key, index: 0 } },
      b.me,
      { fileCopy: forged },
    ),
  )
  assert(!c.db.get('volunteerFiles:' + c.key)?.[key])
  for (const peer of b.pool.mesh.links.peers.values()) peer.fileOffer = 0
  b.pool.mesh.tick()
  await wait(() => c.pool.mesh.fileCopies === 1, 20000)
  d.pool.mesh.configure({ use: true, slots: 0 })
  await wait(() => d.pool.mesh.report().via)
  const req = { action: 'get', room, key, index: 0, count: 1, author: a.me }
  assert.equal((await d.request('transferPart', req)).content, 'YWJj')
  assert.equal(d.pool.mesh.fileReads, 1)
  await c.request('transferPart', { action: 'cache', enable: false })
  assert(!c.db.get('volunteerFiles:' + c.key))
})

test('Mesh reads distinct chunks from two consented file caches', async (t) => {
  const { a, b, c, d, room } = await setup(t)
  await a.request('hosting', {
    mode: 'trusted',
    allowed: [b.me, c.me],
    mesh: 2,
  })
  await wait(() => b.meta.sharing.mesh)
  for (const v of [b, c]) {
    v.pool.mesh.configure({ use: false, slots: 5 })
    await v.pool.volunteer(true)
    await v.request('transferPart', { action: 'cache', enable: true })
  }
  const m = d.pool.mesh
  m.configure({ use: true, slots: 0 })
  await wait(
    () => m.report().via && m.health?.rows.filter((x) => x.files).length === 2,
  )
  const { key } = await a.request('transferPart', {
    action: 'progress',
    room,
    count: 2,
    hash: 'a'.repeat(64),
  })
  for (let index = 0; index < 2; index++)
    await a.request('transferPart', {
      action: 'put',
      room,
      key,
      count: 2,
      index,
      content: index ? 'ZGVm' : 'YWJj',
    })
  await wait(() =>
    [b, c].every((p) => p.db.get('volunteerFiles:' + p.key)?.[key]?.next === 2),
  )
  const req = { action: 'get', room, key, count: 2, author: a.me }
  assert.equal(
    (await d.request('transferPart', { ...req, index: 0 })).content,
    'YWJj',
  )
  await wait(() => m.extra?.ready)
  assert.notEqual(m.route.key, m.extra.key)
  assert.equal(
    (await d.request('transferPart', { ...req, index: 1 })).content,
    'ZGVm',
  )
  assert.equal(m.fileReads, 2)
  assert([b, c].every((p) => [...p.pool.mesh.feeds].some((s) => s.nextFile)))
  m.configure({ use: false, slots: 0 })
  assert(!m.extra)
})
test('Mesh 2 browser delivery uses an approved feed only after consent', async (t) => {
  const { a, b, d, room } = await setup(t)
  await a.request('hosting', { mode: 'trusted', allowed: [b.me], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ use: false, slots: 6 })
  await b.pool.volunteer(true)
  await wait(() => d.pool.proof?.data.hosts.length && b.pool.mesh.serving)
  // Loopback transport substitutes for the RTC data channel in this test.
  const dial = d.dial.bind(d),
    p = d.pool.proof.data
  const pool = {
    c: d,
    proof: {
      data: {
        ...p,
        webMembers: true,
        hosts: p.hosts.map((h) => ({ ...h, publicDht: true, webFeed: 1 })),
      },
    },
  }
  d.dial = (entry) =>
    entry.target?.web
      ? dial(d.pool.candidates().find((x) => x.host?.key === entry.key))
      : dial(entry)
  d.pool.mesh.disconnect()
  const BrowserMesh = require('../web/mesh.cjs')
  const mesh = (d.pool.mesh = new BrowserMesh(pool))
  mesh.refresh()
  assert(!mesh.route)
  mesh.configure(true)
  await wait(() => mesh.report().via === b.me)
  const uid = a.post(room, { text: 'in browser' })
  await wait(() => d.timeline(room).some((m) => m.id === uid))
  assert.equal(mesh.received, 1)
  mesh.configure(false)
  assert(!mesh.route)
  await wait(() => !b.pool.mesh.feeds.size)
})
test('Mesh 3 larger voice rooms enforce the configured attendance limit', async (t) => {
  const { a, b, c, d, h, client } = await setup(t, 18)
  const ch = h.m.channels.find((x) => x.type === 'voice')
  const edit = () =>
    a.request('channel', { id: ch.id, channel: { ...ch, limit: 16 } })
  await assert.rejects(edit(), /Mesh/)
  await a.request('hosting', { mode: 'trusted', allowed: [b.me], mesh: 2 })
  await edit()
  const people = [a, b, c, d]
  while (people.length < 17) people.push(await client())
  b.pool.mesh.configure({ use: false, slots: 20 })
  await b.pool.volunteer(true)
  const routed = people.slice(2, 16)
  for (const user of routed) user.pool.mesh.configure({ use: true, slots: 0 })
  for (const user of people.slice(0, 16))
    await user.request('voice', { room: ch.id })
  await assert.rejects(people[16].request('voice', { room: ch.id }), /full/)
  await wait(
    () =>
      routed.every(
        (x) => x.pool.mesh.route?.mediaPeers?.size === routed.length - 1,
      ),
    30000,
  )
  const { send } = require('../core/transport.cjs')
  const { lock, unlock, encode } = require('../core/crypto.cjs')
  const keys = new Map(),
    delivered = new Set()
  for (const u of routed) {
    u.media.receive = ({ from, media }) => {
      const pair = from + u.me
      assert.equal(unlock(keys.get(pair), decode(media)).toString(), pair)
      delivered.add(pair)
    }
  }
  for (const u of routed)
    for (const v of routed) {
      if (u === v) continue
      const pair = u.me + v.me,
        key = decode(newSeed())
      keys.set(pair, key)
      const stream = u.media.stream(v.me)
      assert.equal(stream, u.pool.mesh.route.s)
      send(stream, { media: encode(lock(key, Buffer.from(pair))), to: v.me })
    }
  await wait(() => delivered.size === keys.size)
  assert.equal(b.pool.mesh.calls.forwarded, 182)
})

test('Mesh 2 peers retain signed renewal and timeout across stale snapshots', async (t) => {
  const { a, b, c, d, h } = await setup(t)
  await a.request('role', { user: c.me, role: 'admin' })
  await a.request('hosting', {
    mode: 'trusted',
    allowed: [b.me, c.me],
    mesh: 2,
    delegation: true,
  })
  await wait(() => b.meta.sharing.mesh?.delegation)
  for (const x of [b, c]) {
    x.pool.mesh.configure({ use: false, slots: 4 })
    await x.pool.volunteer(true)
  }
  await wait(
    () =>
      b.pool.mesh.links.peers.size &&
      c.pool.mesh.links.peers.size &&
      b.pool.proof.sig === c.pool.proof.sig,
  )
  const prior = structuredClone(b.pool.proof)
  await a.stop()
  await h.stop()
  await wait(() => [b, c].every((x) => x.delegate && x.status === 'Connected'))
  await c.request('meshAdmin', { action: 'renew' })
  await c.request('meshAdmin', { action: 'timeout', target: d.me })
  await wait(() =>
    [b, c].every(
      (x) =>
        x.pool.listener.proof.extension &&
        x.pool.listener.m.members[d.me].until > Date.now(),
    ),
  )
  const grants = require('../core/mesh-grants.cjs')
  const current = grants.merge(b.pool.proof, prior)
  assert.equal(
    verifyProof(h.key, current).expires,
    prior.data.expires + 7 * 86400000,
  )
  assert(verifyProof(h.key, current).members[d.me].until > Date.now())
  const changed = structuredClone(current)
  changed.sanctions[0].data.until += 1
  assert.throws(() => verifyProof(h.key, changed))
  await assert.rejects(c.request('meshAdmin', { action: 'renew' }))
})
test('Mesh 3 reservations try another address and close on member opt out', async (t) => {
  const { a, b, c, h } = await setup(t)
  await a.request('hosting', { mode: 'trusted', allowed: [b.me], mesh: 2 })
  await wait(() => b.meta.sharing.mesh)
  b.pool.mesh.configure({ use: false, slots: 3 })
  await b.pool.volunteer(true)
  await wait(() => c.pool.proof?.data.hosts.length)
  const candidates = c.pool.candidates.bind(c.pool)
  const bad = {
    ...candidates().find((x) => x.host),
    target: { host: '127.0.0.1', port: 1 },
  }
  c.pool.candidates = () => [bad, ...candidates()]
  const dial = c.dial.bind(c)
  let missed = 0
  c.dial = (entry) => {
    if (entry === bad) {
      missed++
      throw Error('No route')
    }
    return dial(entry)
  }
  c.pool.mesh.configure({ use: true, slots: 0 })
  const room = h.m.channels.find((x) => x.type === 'voice').id
  await c.request('voice', { room })
  await wait(() => missed)
  await wait(() => c.pool.mesh.calls.backup?.ready)
  const backup = c.pool.mesh.calls.backup.s
  c.pool.mesh.configure({ use: false, slots: 0 })
  await wait(() => backup.destroyed)
  assert.equal(c.activeVoice, room)
})

test('Mesh topology is symmetric and bounded at 32 volunteers', () => {
  const { neighbors } = require('../core/mesh-links.cjs')
  for (let n = 1; n <= 32; n++) {
    const hosts = Array.from({ length: n }, (_, i) => ({
      key: String(i),
      mesh: 1,
    }))
    for (const h of hosts) {
      const list = neighbors(hosts, h.key)
      assert(list.length <= 6 && !list.includes(h))
      assert(list.every((x) => neighbors(hosts, x.key).includes(h)))
    }
  }
})
