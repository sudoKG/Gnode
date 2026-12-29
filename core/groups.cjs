// Each fixed roster gets a private discovery topic. Invitations only travel
// on an existing authenticated friend stream. The creator is not a router.
const { check, isKey, id, newSeed, token } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { field } = require('./rules.cjs')
function clean(f, me) {
  const { group, names, secret, tag, network } = f
  check(
    Array.isArray(group) &&
      group.length >= 3 &&
      group.length <= 8 &&
      group.every(isKey) &&
      group.includes(me) &&
      group.includes(network) &&
      [...new Set(group)].sort().join(',') === group.join(',') &&
      isKey(secret) &&
      typeof tag === 'string' &&
      /^[\w-]{24}$/.test(tag),
    'Invalid group invitation',
  )
  return {
    group,
    secret,
    tag,
    network,
    names: Object.fromEntries(group.map((u) => [u, field(names[u], 32, true)])),
  }
}
class Groups {
  constructor(owner) {
    this.owner = owner
    this.me = id(owner.identity.seed)
    this.incoming = owner.db.get('groupInvites') || []
    this.outgoing = owner.db.get('groupOffers') || []
  }
  persist() {
    this.owner.db.set('groupInvites', this.incoming)
    this.owner.db.set('groupOffers', this.outgoing)
    this.owner.changed()
  }
  list() {
    return this.incoming
      .filter((f) => !this.owner.blocked(f))
      .map(({ tag, names, group, network }) => ({ tag, names, group, network }))
  }
  sync(c, s) {
    if (c.group || s.same || !s.directCalls) return
    for (const offer of this.outgoing) {
      if (!offer.to.includes(c.user)) continue
      const channel = this.owner.channels.get('friend:' + offer.tag)
      if (channel && !this.owner.blocked(channel.contact))
        send(s, { groupInvite: channel.contact })
    }
  }
  receive(c, s, r) {
    check(!c.group && !s.same && s.directCalls)
    if (r.groupReceived) {
      for (const offer of this.outgoing)
        if (offer.tag === r.groupReceived)
          offer.to = offer.to.filter((u) => u !== c.user)
      this.outgoing = this.outgoing.filter((o) => o.to.length)
      this.persist()
      return
    }
    const f = clean(r.groupInvite, this.me)
    check(f.network === c.user)
    f.names[c.user] = c.contact.profile.name
    const owner = this.owner
    if (
      !owner.revoked.has(f.tag) &&
      !owner.channels.has('friend:' + f.tag) &&
      !this.incoming.some((x) => x.tag === f.tag) &&
      !owner.blocked(f) &&
      this.incoming.length < 40
    ) {
      this.incoming.push(f)
      this.persist()
    }
    send(s, { groupReceived: f.tag })
  }
  remove(c) {
    if (c.group)
      this.outgoing = this.outgoing.filter((o) => o.tag !== c.contact.tag)
    else {
      this.incoming = this.incoming.filter((f) => f.network !== c.user)
      for (const o of this.outgoing) o.to = o.to.filter((u) => u !== c.user)
    }
    this.persist()
  }
  run({ action, users, tag, trusted }) {
    if (action === 'create' || action === 'accept')
      check(
        trusted === true,
        'Confirm IP sharing with every group member first.',
      )
    const owner = this.owner
    if (action === 'leave') {
      const c = owner.channels.get('friend:' + tag)
      check(c?.group && !c.activeVoice, 'Disconnect from the group call first.')
      owner.remove(c, false)
      return
    }
    if (action === 'create') {
      check(
        Array.isArray(users) && users.length >= 2 && users.length <= 7,
        'Select two to seven friends.',
      )
      const contacts = users.map((user) => owner.friend(user))
      check(
        contacts.every((c) => c?.trusted && !owner.blocked(c.contact)),
        'Choose direct friends only.',
      )
      const names = Object.fromEntries(
        contacts.map((c) => [c.user, c.contact.profile.name]),
      )
      names[this.me] = owner.identity.profile.name
      const f = clean(
        {
          group: [this.me, ...users].sort(),
          names,
          tag: token(),
          secret: newSeed(),
          network: this.me,
        },
        this.me,
      )
      const result = this.join(f)
      this.outgoing.push({ tag: f.tag, to: users })
      this.persist()
      for (const c of contacts) for (const s of c.peers) this.sync(c, s)
      return result
    }
    const f = this.incoming.find((x) => x.tag === tag)
    check(
      f && ['accept', 'decline'].includes(action),
      'Invitation unavailable.',
    )
    let result
    if (action === 'accept') {
      check(
        owner.friend(f.network) && !owner.blocked(f),
        'Friend connection unavailable.',
      )
      result = this.join(f)
    } else owner.revoke(tag)
    this.incoming = this.incoming.filter((x) => x !== f)
    this.persist()
    return result
  }
  join(f) {
    const owner = this.owner
    check(owner.enabled, 'Enable independent friend DMs and discovery first.')
    check(
      ![...owner.channels.values()].some(
        (c) => c.room === 'dm:' + f.group.join(','),
      ),
      'This group already exists.',
    )
    owner.remember(f, true)
    const c = owner.add(f)
    check(c, 'Group unavailable or connection limit reached.')
    owner.save()
    return { room: c.room, key: c.key }
  }
}
module.exports = { Groups, clean }
