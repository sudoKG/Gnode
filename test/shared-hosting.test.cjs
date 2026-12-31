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
async function setup(t) {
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
  const route = parse(h.makeInvite(1, 12))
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
