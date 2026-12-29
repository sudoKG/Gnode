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
    // Device-local approval is deliberately excluded from account links and backups.
    this.trust = new Map(db.get('deviceDirectTrust') || [])
    this.revoked = new Set(db.get('friendRevoked') || [])
    this.prefs = prefs
    this.changed = changed
    this.mail = new (require('./mailbox.cjs'))(this)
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
    return this.permitted && (!this.prefs.isolated || !!this.prefs.bootstrap)
  }
  get permitted() {
    const p = this.prefs
    return (
      !this.closed &&
      p.directFriends !== false &&
      p.internet !== false &&
      p.discovery !== false &&
      (!p.mode || p.mode === 'standard')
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
  remember(f, allow) {
    if (allow) this.trust.set(f.tag, f.group?.join(',') || f.user)
    else this.trust.delete(f.tag)
    this.trust = new Map([...this.trust].slice(-256))
    this.db.set('deviceDirectTrust', [...this.trust])
  }
  authorize({ key, room, allow }) {
    const c = this.channels.get(key)
    check(
      c && c.room === room && typeof allow === 'boolean',
      'Reopen this conversation.',
    )
    check(!c.activeVoice || !allow, 'Leave the call first.')
    if (allow)
      check(
        this.permitted && !this.blocked(c.contact),
        'Enable independent friend DMs and discovery first.',
      )
    this.remember(c.contact, allow)
    if (!allow && c.user) this.pauseGroups(c.user)
    this.start(c)
    this.changed()
  }
  pauseGroups(user) {
    for (const other of this.channels.values()) {
      if (!other.group?.includes(user)) continue
      this.remember(other.contact, false)
      this.start(other)
    }
  }
  start(c) {
    const f = c.contact
    c.trusted = this.trust.get(f.tag) === (f.group?.join(',') || f.user)
    if (!c.trusted) {
      if (c.pair) c.pause()
      c.update(
        'Offline',
        'Direct access is paused on this device. Use a shared Network or review trust in this conversation.',
      )
      return
    }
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
    c.mail = this.mail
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
    // Social acceptance must never approve IP sharing, even with an older client.
    const { user, action, note } = args
    if (action !== 'link') return { user, action, note }
    check(
      args.trusted === true && this.permitted,
      'Confirm that you trust this friend before connecting directly.',
    )
    const request = handshake.prepare(c, { user, action })
    const offer =
      request.offer ||
      c.meta.social.find(
        (f) =>
          f.offer?.data.author === user && (f.to === c.me || f.from === c.me),
      )?.offer
    check(offer, 'Reopen this friendship.')
    this.remember({ tag: offer.data.uid, user }, true)
    return request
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
    this.remember({ tag }, false)
    this.revoked.add(tag)
    this.db.set('friendRevoked', [...this.revoked])
  }
  remove(c, notify) {
    if (!this.channels.delete(c.key)) return
    this.revoke(c.contact.tag)
    if (c.user) this.pauseGroups(c.user)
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
    clearTimeout(this.mail.expiry)
    for (const c of this.channels.values()) c.stop()
    return this.shutdown()
  }
}
module.exports = Friends
