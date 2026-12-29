const test = require('node:test')
const assert = require('node:assert/strict')
const { id, newSeed, decode, seal, open } = require('../core/crypto.cjs')
const Store = require('../core/store.cjs')
const Host = require('../core/host.cjs')
const { hold, settings, inspect } = require('../core/resources.cjs')
const { pack, unpack, install } = require('../core/migration.cjs')
const { reason, configure } = require('../core/moderation.cjs')
const { Bot } = require('../core/bot.cjs')
const create = () => new Store(':memory:', decode(newSeed()))
test('volunteer budget pauses overnight, on battery and at disk and daily transfer limits', () => {
  const cfg = settings({ start: 21, end: 7, storage: 2, daily: 8, battery: 30 })
  const u = { battery: 35, storage: 250, used: 1 }
  assert.match(hold(cfg, u, new Date(2026, 1, 1, 12)), /hours/)
  const t = new Date(2026, 1, 1, 23)
  assert.equal(hold(cfg, u, t), '')
  assert.match(hold(cfg, { ...u, battery: 19 }, t), /Battery/)
  assert.match(hold(cfg, { ...u, storage: 2097152 }, t), /storage/)
  assert.match(hold(cfg, { ...u, used: 8 * 1048576 }, t), /Daily/)
  assert.throws(() => settings({ start: 25 }))
})
test('joining as a volunteer while paused keeps the opt-in without opening a listener', async () => {
  const Client = require('../core/client.cjs')
  const db = create()
  const c = new Client(db, newSeed(), { name: 'Host' }, { key: id(newSeed()) })
  c.status = 'Connected'
  c.meta = {
    owner: 'owner',
    sharing: { mode: 'community' },
    members: { [c.me]: {} },
  }
  inspect(c, null, { limits: { battery: 25 } })
  await c.pool.volunteer(true)
  assert.equal(c.pool.report.enabled, true)
  assert.equal(c.pool.report.ready, false)
  assert.match(c.pool.report.problem, /Battery/)
  assert.ok(db.get(c.pool.slot))
  await c.pool.stop()
  db.close()
})
test('removing cached channel media preserves the host copy, private DMs and sync cursor', () => {
  const Client = require('../core/client.cjs')
  const db = create()
  const c = new Client(
    db,
    newSeed(),
    { name: 'Member' },
    { key: id(newSeed()) },
  )
  c.after = 42
  for (const room of ['general', 'dm:private']) {
    const post = {
      id: room,
      room,
      time: 10,
      file: { url: 'data:image/png;base64,AAAA', name: 'post.png' },
    }
    c.messages.set(post.id, post)
    for (const scope of [c.scope, 'host:' + c.key])
      db.append(scope, post.id, post)
  }
  assert.equal(inspect(c).count, 1)
  assert.throws(() => inspect(c, null, { clear: ['general', 'dm:private'] }))
  assert.ok(db.event(c.scope, 'general'))
  assert.equal(inspect(c, null, { clear: ['general'] }).count, 0)
  assert.ok(db.event(c.scope, 'dm:private'))
  assert.ok(db.event('host:' + c.key, 'general'))
  assert.ok(!db.event(c.scope, 'general'))
  assert.equal(db.get('primaryCursor:' + c.key), 42)
  db.close()
})
test('local AutoMod is scoped to channels, applies to members and respects existing community settings', () => {
  const m = {
    owner: 'owner',
    members: { peer: {} },
    community: { intro: 'hello' },
  }
  configure(m, { words: 'bad word', burst: 3, invites: true, mentions: 3 })
  assert.equal(m.community.intro, 'hello')
  for (const text of [
    'BAD WORD',
    'discord.gg/post',
    'gnode://join/test',
    '@a @b @c @d',
  ]) {
    assert.ok(reason(m, 'peer', 'room', { text }))
    assert.equal(reason(m, 'owner', 'room', { text }), '')
    assert.equal(reason(m, 'peer', 'dm:pair', { text }), '')
  }
})
test('encrypted migration is scoped to one Network and a handoff is bound to the new owner', () => {
  const db = create(),
    dest = create(),
    owner = { seed: newSeed() },
    next = { seed: newSeed() }
  const a = id(owner.seed),
    b = id(next.seed)
  const h = new Host(db, { seed: newSeed(), owner: a, name: 'Club' })
  h.m.members = {
    [a]: { name: 'Owner', role: 'admin' },
    [b]: { name: 'Next', role: 'member' },
  }
  db.set('identity', owner)
  const event = seal(
    owner.seed,
    h.key,
    h.m.channels[0].id,
    'message',
    '',
    [a, b],
    { text: 'hello' },
  )
  db.append(h.scope, event.data.uid, { time: 12, event }, 43)
  const password = 'test-only-password'
  const file = pack(h, owner, b, password)
  assert.throws(() => unpack(file, password, owner))
  assert.throws(() => unpack(file, 'invalid-password', next))
  const moved = unpack(file, password, next)
  assert.equal(moved.m.owner, b)
  assert.equal(moved.m.members[a].role, 'member')
  assert.ok(!JSON.stringify(moved).includes(owner.seed))
  dest.atomic(() => install(dest, moved))
  assert.throws(() => dest.atomic(() => install(dest, moved)))
  const row = dest.event(h.scope, event.data.uid)
  assert.equal(row.seq, 43)
  assert.equal(open(next.seed, h.key, row.event).text, 'hello')
  assert.equal(unpack(pack(h, owner, a, password), password).m.owner, a)
  db.close()
  dest.close()
})
test('offline delivery stores ciphertext, rejects false receipts and removes acknowledged envelopes', () => {
  const Mail = require('../core/mailbox.cjs')
  const make = () => {
    const seed = newSeed(),
      me = id(seed),
      links = new Map()
    const f = {
      db: create(),
      channels: links,
      identity: { seed },
      friend: (u) => links.get(u),
      blocked: () => false,
      permitted: true,
      changed: () => {},
    }
    return { me, seed, links, box: new Mail(f) }
  }
  const a = make(),
    b = make(),
    h = make()
  function connect(l, r) {
    const wire = {
      mailCap: true,
      collect: true,
      courier: true,
      write(buf) {
        this.frames.push(JSON.parse(buf).mail)
        return true
      },
      frames: [],
    }
    const c = {
      trusted: true,
      contact: {},
      user: r.me,
      seed: l.seed,
      key: 'friend:test',
      room: 'dm:' + [l.me, r.me].sort().join(','),
      pending: [],
      messages: new Map(),
      peers: new Set([wire]),
      savePending() {},
      emit() {},
      append(item) {
        this.item = item
      },
    }
    l.links.set(r.me, c)
    return { c, wire }
  }
  const ab = connect(a, b),
    ba = connect(b, a),
    ah = connect(a, h),
    ha = connect(h, a),
    bh = connect(b, h),
    hb = connect(h, b)
  a.box.options.via = h.me
  b.box.options.via = h.me
  h.box.options.host = true
  const event = seal(a.seed, ab.c.key, ab.c.room, 'message', '', [a.me, b.me], {
    text: 'do not reveal',
  })
  ab.c.messages.set(event.data.uid, { time: Date.now() })
  ab.c.pending = [{ event }]
  a.box.submit(ab.c)
  const submitted = ah.wire.frames.pop()
  h.box.receive(ha.c, ha.wire, {
    store: { ...submitted.store, time: submitted.store.time - 1 },
  })
  assert.equal(h.box.rows.length, 0)
  h.box.receive(ha.c, ha.wire, submitted)
  assert.equal(h.box.rows.length, 1)
  assert.ok(!JSON.stringify(h.box.rows).includes('do not reveal'))
  const packet = hb.wire.frames.pop()
  b.box.receive(bh.c, bh.wire, {
    delivery: { ...packet.delivery, time: packet.delivery.time + 1 },
  })
  assert.equal(ba.c.item, undefined)
  b.box.receive(bh.c, bh.wire, packet)
  assert.equal(open(b.seed, ba.c.key, ba.c.item.event).text, 'do not reveal')
  const r = bh.wire.frames.pop()
  h.box.receive(hb.c, hb.wire, { receipt: { ...r.receipt, sig: 'bad' } })
  assert.ok(h.box.rows[0].event)
  h.box.receive(hb.c, hb.wire, r)
  a.box.receive(ah.c, ah.wire, ha.wire.frames.pop())
  assert.equal(ab.c.pending.length, 0)
  h.box.receive(ha.c, ha.wire, ah.wire.frames.pop())
  assert.equal(h.box.rows.length, 0)
  for (const x of [a, b, h]) {
    clearTimeout(x.box.expiry)
    x.box.db.close()
  }
})
test(
  'Direct peers exchange a queued message and receipt through a volunteer without being online together',
  { timeout: 60000 },
  async (t) => {
    const Friends = require('../core/friends.cjs')
    const { token } = require('../core/crypto.cjs')
    const dht = await require('hyperdht/testnet')(5)
    const devices = []
    const prefs = { bootstrap: '127.0.0.1:' + dht.bootstrap[0].port, poll: 300 }
    t.after(async () => {
      await Promise.all(devices.map((f) => f.stop()))
      await dht.destroy()
      for (const f of devices) f.db.close()
    })
    const make = (name) => {
      const identity = { seed: newSeed(), profile: { name } }
      const f = new Friends(create(), identity, () => {}, prefs)
      f.me = id(identity.seed)
      devices.push(f)
      return f
    }
    const wait = async (fn) => {
      for (let i = 0; i < 500; i++) {
        if (fn()) return
        await new Promise((ok) => setTimeout(ok, 25))
      }
      throw Error('Timeout ' + fn)
    }
    const a = make('Alice'),
      b = make('Bob'),
      h = make('Volunteer')
    function link(left, right) {
      const pair = { tag: token(), secret: newSeed() }
      for (const [l, r] of [
        [left, right],
        [right, left],
      ]) {
        const contact = { ...pair, user: r.me, profile: r.identity.profile }
        l.remember(contact, true)
        l.add(contact)
      }
    }
    link(a, b)
    b.friend(a.me).pause()
    link(b, h)
    b.friend(h.me).pause()
    link(a, h)
    const x = a.friend(b.me),
      y = b.friend(a.me)
    h.mail.configure({ host: true })
    for (const f of [a, b]) f.mail.configure({ host: false, via: h.me })
    await wait(() =>
      a.mail.state.contacts.some((row) => row.user === h.me && row.ready),
    )
    assert.equal(x.status, 'Offline')
    const uid = x.post(x.room, { text: 'from yesterday' })
    await wait(() => h.mail.rows.some((row) => row.event?.data.uid === uid))
    assert(!y.messages.has(uid))
    for (const c of a.channels.values()) c.pause()
    await wait(() => h.friend(a.me).status === 'Offline')
    b.start(b.friend(h.me))
    await wait(() => y.messages.has(uid))
    assert.equal(y.messages.get(uid).text, 'from yesterday')
    assert.equal(y.status, 'Offline')
    await wait(() => h.mail.rows.some((row) => row.receipt?.data.uid === uid))
    b.friend(h.me).pause()
    a.start(a.friend(h.me))
    await wait(() => !x.pending.length && !h.mail.rows.length)
    assert.equal(x.status, 'Offline')
  },
)
test('bot commands enforce staff checks, ignore DMs and rate limit repeated commands', async () => {
  const bot = Object.create(Bot.prototype)
  Object.assign(bot, {
    me: 'bot',
    client: {
      status: 'Connected',
      meta: { owner: 'owner', members: { owner: {}, peer: {} } },
    },
    rate: new Map(),
    allowed: new Set(),
    handlers: new Map(),
  })
  let calls = 0
  bot.command(
    'mod',
    () => {
      calls++
    },
    { staff: true },
  )
  for (const [room, author] of [
    ['general', 'peer'],
    ['dm:pair', 'owner'],
    ['general', 'owner'],
    ['general', 'owner'],
  ])
    await bot.dispatch({ room, author, text: '/mod' })
  assert.equal(calls, 1)
})
