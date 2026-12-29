const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { newSeed, id, decode } = require('../core/crypto.cjs')
const Store = require('../core/store.cjs')
const Friends = require('../core/friends.cjs')
const { inbox } = require('../core/direct.cjs')
const store = () => new Store(':memory:', decode(newSeed()))
async function wait(fn) {
  for (let i = 0; i < 600; i++) {
    if (fn()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw Error('Timeout ' + fn)
}
test(
  'no Network: one-use friend codes, private calls, group consent, creator offline and recovery',
  { timeout: 85000 },
  async (t) => {
    const dht = await require('hyperdht/testnet')(5)
    const managers = []
    t.after(async () => {
      await Promise.all(managers.map((x) => x.stop()))
      await dht.destroy()
    })
    function device(name) {
      const db = store(),
        identity = { seed: newSeed(), profile: { name } }
      db.set('identity', identity)
      const f = new Friends(db, identity, () => {}, {
        bootstrap: '127.0.0.1:' + dht.bootstrap[0].port,
        poll: 300,
      })
      managers.push(f)
      f.me = id(identity.seed)
      return f
    }
    const a = device('A'),
      b = device('B'),
      c = device('C')
    await assert.rejects(a.code.run({ action: 'generate' }), /IP sharing/)
    async function pair(remote) {
      await a.code.run({ trusted: true, action: 'generate' })
      const { code } = a.code.state
      assert(code?.startsWith('gnode://friend/'))
      await assert.rejects(
        remote.code.run({
          trusted: true,
          action: 'redeem',
          code: code + 'extra',
        }),
      )
      await remote.code.run({ trusted: true, action: 'redeem', code })
      await wait(() => a.code.state.request)
      assert.equal(a.code.state.user, remote.me)
      assert(!a.friend(remote.me))
      await assert.rejects(
        a.code.run({ trusted: true, action: 'accept', request: 'stale' }),
      )
      await a.code.run({
        trusted: true,
        action: 'accept',
        request: a.code.state.request,
      })
      await wait(
        () =>
          remote.friend(a.me)?.status === 'Connected' &&
          a.friend(remote.me)?.status === 'Connected',
      )
      assert.equal(remote.friend(a.me).key, a.friend(remote.me).key)
      assert(!a.code.state.code)
      await assert.rejects(
        remote.code.run({ trusted: true, action: 'redeem', code }),
      )
    }
    await pair(b)
    const x = a.friend(b.me),
      y = b.friend(a.me)
    await assert.rejects(x.request('voice', { room: 'wrong' }))
    await x.request('voice', { room: x.room })
    await wait(() => y.meta.members[a.me].voice === y.room)
    assert.throws(() => x.signal(x.room, b.me, { state: {} }))
    await y.request('voice', { room: y.room })
    await wait(() => x.meta.members[b.me].voice === x.room)
    const received = once(y, 'signal')
    x.signal(x.room, b.me, { sdp: { type: 'offer', sdp: 'a=ice-ufrag:audio' } })
    await wait(() => y.media.paths.has(a.me))
    assert.equal((await received)[0].from, a.me)
    assert(!x.pending.length && !y.messages.size)
    await x.request('voice')
    await wait(() => !y.meta.members[a.me].voice)
    assert(!y.media.paths.size)
    await y.request('voice')
    await pair(c)
    assert.throws(() => a.groups.run({ action: 'create', users: [b.me, b.me] }))
    const { key, room } = a.groups.run({
      action: 'create',
      trusted: true,
      users: [b.me, c.me],
    })
    await wait(() => b.groups.list().length && c.groups.list().length)
    assert(!b.channels.has(key))
    assert(
      !JSON.stringify(b.groups.list()).includes(
        a.channels.get(key).contact.secret,
      ),
    )
    for (const m of [b, c])
      m.groups.run({
        trusted: true,
        action: 'accept',
        tag: m.groups.list()[0].tag,
      })
    const u = b.channels.get(key),
      v = c.channels.get(key)
    await wait(
      () =>
        u.meta.members[c.me].presence === 'online' && v.status === 'Connected',
    )
    assert(!b.friend(c.me))
    assert.throws(() => u.post(x.room, { text: 'wrong room' }))
    assert(!JSON.stringify(inbox(b.channels)).includes(u.contact.secret))
    await a.stop()
    await wait(
      () =>
        u.meta.members[a.me].presence === 'offline' &&
        v.meta.members[a.me].presence === 'offline',
    )
    const msg = u.post(room, { text: 'still here' })
    await wait(() => v.messages.has(msg) && !u.pending.length)
    assert.equal(v.messages.get(msg).text, 'still here')
    assert.equal(y.messages.size, 0)
    const backup = require('../core/recovery.cjs'),
      db = store()
    backup.install(db, true, backup.snapshot(b.db, false, { history: true }))
    const restored = new Friends(db, db.get('identity'), () => {}, {
      internet: false,
    })
    assert.equal(
      restored.channels.get(key).messages.get(msg).text,
      'still here',
    )
    assert.equal(restored.channels.get(key).trusted, false)
    await restored.stop()
    b.authorize({ key: y.key, room: y.room, allow: false })
    assert(!y.pair && !y.trusted && !u.pair && !u.trusted)
    b.groups.run({ action: 'leave', tag: u.contact.tag })
    assert(!b.channels.has(key) && b.friend(a.me))
  },
)
