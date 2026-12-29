const FriendChannel = require('./friend-channel.cjs')
const handshake = require('./friendship.cjs')
const { check, id, isKey } = require('./crypto.cjs')
const { profile } = require('./rules.cjs')
const { dht, send } = require('./transport.cjs')
class Friends {
  constructor(db, identity, attach, prefs = {}, changed = () => {}) {
    this.db = db
    this.identity = identity
    this.attach = attach
    this.channels = new Map()
    this.revoked = new Set(db.get('friendRevoked') || [])
    this.prefs = prefs
    this.changed = changed
    this.code = new (require('./friend-code.cjs'))(this)
    this.groups = new (require('./groups.cjs').Groups)(this)
    for (const f of db.get('friendLinks') || []) {
      if (
        (f.group || (isKey(f.user) && f.user !== id(identity.seed))) &&
        isKey(f.secret) &&
        /^[\w-]{24}$/.test(f.tag) &&
        !this.revoked.has(f.tag)
      )
        this.add(f)
    }
  }
  discovery() {
    return (this.node ??= dht(this.prefs))
  }
  friend(user) {
    return [...this.channels.values()].find((c) => !c.group && c.user === user)
  }
  canAdd(user) {
    check(
      isKey(user) && user !== id(this.identity.seed),
      'Use another person’s friend code.',
    )
    check(!this.prefs.blocked?.includes(user), 'Member blocked.')
    check(!this.friend(user), 'Already connected.')
    check(this.channels.size < 100, 'Connection limit reached.')
  }
  blocked(f) {
    return (f.group || [f.user]).some((u) => this.prefs.blocked?.includes(u))
  }
  get enabled() {
    const p = this.prefs
    return (
      !this.closed &&
      p.directFriends !== false &&
      p.internet !== false &&
      p.discovery !== false &&
      (!p.mode || p.mode === 'standard') &&
      (!p.isolated || !!p.bootstrap)
    )
  }
  configure(prefs) {
    const changed = this.prefs.bootstrap !== prefs.bootstrap
    this.prefs = prefs
    for (const c of this.channels.values()) {
      if (c.pair && (changed || !this.enabled || this.blocked(c.contact)))
        c.pause()
    }
    if (changed || !this.enabled) this.shutdown()
    for (const c of this.channels.values()) this.start(c)
  }
  start(c) {
    if (this.enabled && !this.blocked(c.contact)) {
      try {
        c.listen(this.discovery(), this.prefs.poll)
      } catch {
        c.refresh()
      }
    }
  }
  add(f) {
    if (
      this.closed ||
      this.revoked.has(f.tag) ||
      this.channels.has('friend:' + f.tag) ||
      this.channels.size >= 100
    )
      return
    const c = new FriendChannel(this.db, this.identity, f)
    this.channels.set(c.key, c)
    c.groups = this.groups
    this.attach(c)
    c.on('contact', () => this.save())
    c.disconnectFriend = (notify = true) => this.remove(c, notify)
    this.start(c)
    return c
  }
  all(clients) {
    return new Map([...clients, ...this.channels])
  }
  save() {
    this.db.set(
      'friendLinks',
      [...this.channels.values()].map((c) => c.contact),
    )
  }
  prepare(c, args) {
    if (args.action === 'remove') return args
    check(
      !this.prefs.blocked?.includes(args.user),
      'Unblock this member first.',
    )
    if (this.prefs.directFriends === false && args.action !== 'link')
      return args
    return handshake.prepare(c, args)
  }
  observe(c, m) {
    if (this.closed) return
    for (const f of m.social || []) {
      if (!f.accepted || !f.answer || !f.offer) continue
      const tag = f.offer.data?.uid
      if (this.revoked.has(tag) || this.channels.has('friend:' + tag)) continue
      try {
        const data = handshake.unlock(c, f)
        if (!m.members[data.user]) continue
        const old = [...this.channels.values()].find(
          (x) => x.user === data.user,
        )
        if (old && old.contact.network !== c.key) continue
        if (old) this.remove(old, false)
        this.add({ ...data, profile: profile(m.members[data.user]) })
        this.save()
      } catch {
        /* Never turn a host-provided social flag into a trusted endpoint. */
      }
    }
  }
  leaving(c) {
    let changed = false
    for (const friend of this.channels.values()) {
      if (friend.group || !c.directRooms.has(friend.room)) continue
      const map = new Map(friend.contact.former || [])
      map.set(c.key, c.meta?.name || 'Former Network')
      friend.contact.former = [...map]
      friend.saved.delete(c.key)
      changed = true
    }
    if (changed) this.save()
  }
  revokeTag(tag, network) {
    const c = this.channels.get('friend:' + tag)
    if (c && c.contact.network === network) this.remove(c, true)
  }
  revoke(tag) {
    this.revoked.add(tag)
    this.db.set('friendRevoked', [...this.revoked])
  }
  remove(c, notify) {
    if (!this.channels.delete(c.key)) return
    this.revoke(c.contact.tag)
    this.groups.remove(c)
    this.save()
    if (notify) for (const s of c.peers) send(s, { remove: true })
    c.stop()
  }
  shutdown() {
    this.code.clear()
    const old = this.node
    this.node = null
    return old?.destroy({ force: true }).catch(() => {})
  }
  stop() {
    this.closed = true
    for (const c of this.channels.values()) c.stop()
    return this.shutdown()
  }
}
module.exports = Friends
