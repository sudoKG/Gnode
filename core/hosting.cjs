// A desktop standby only gets an authority-signed routing and access snapshot.
// Its own transport key can never sign a new roster or a Network invitation.
const net = require('node:net')
const { check, isKey, verify, sign } = require('./crypto.cjs')
const { visible, permission, admin, audience } = require('./rules.cjs')
const { mentionGrants } = require('./roles.cjs')
const lease = 7 * 86400000
function eligible(m, user) {
  const p = m.sharing
  return !!(
    p &&
    m.members[user] &&
    user !== m.owner &&
    (p.mode === 'community' ||
      (p.mode === 'trusted' && p.allowed.includes(user)))
  )
}
function policy(mode = 'owner') {
  check(
    ['owner', 'trusted', 'community'].includes(mode),
    'Unknown hosting mode',
  )
  return { mode, allowed: [], hosts: [], version: 1 }
}
function validateOffer(s, request, key) {
  const { offer, signature } = request
  check(
    offer?.network === key &&
      offer.user === s.user &&
      isKey(offer.key) &&
      offer.key !== key &&
      verify(offer.key, offer, signature),
    'Invalid hosting proof',
  )
  check(
    Number.isInteger(offer.port) && offer.port > 0 && offer.port <= 65535,
    'Invalid listening port',
  )
  // Never relay arbitrary hostnames, local socket paths or third-party IPs proposed by a peer.
  const address = s.viaBridge
    ? null
    : s.rawStream?.remoteAddress?.replace?.(/^::ffff:/, '') || s.addressSeen
  const hosts = net.isIP(address) ? [{ host: address, port: offer.port }] : []
  check(
    hosts.length || offer.publicDht === true,
    'Cannot determine a reachable address. Use direct TCP or enable Internet discovery.',
  )
  return {
    user: s.user,
    key: offer.key,
    hosts,
    publicDht: offer.publicDht === true,
  }
}
function snapshot(h) {
  const { members, owner, name, roles, channels, sharing } = h.m
  const data = {
    network: h.key,
    version: sharing.version,
    expires: Date.now() + lease,
    owner,
    name,
    photo: h.m.photo || '',
    roles,
    groupMentions: true,
    mode: sharing.mode,
    hosts: sharing.hosts,
    members: Object.fromEntries(
      Object.entries(members).map(([user, p]) => [
        user,
        {
          name: p.name,
          role: p.role,
          ...(p.extraRoles?.length && { extraRoles: p.extraRoles }),
          until: p.until || 0,
          presence: p.presence === 'invisible' ? 'offline' : p.presence,
        },
      ]),
    ),
    // Do not publish restricted titles or topics to the hosting pool.
    channels: channels.map((c) =>
      c.private
        ? {
            ...c,
            name: 'Restricted channel',
            category: '',
            topic: '',
            welcome: '',
          }
        : c,
    ),
  }
  return { data, sig: sign(h.opts.seed, data) }
}
function verifyProof(key, proof, version = 0) {
  const d = proof?.data
  check(
    d?.network === key &&
      Number.isSafeInteger(d.version) &&
      d.version >= version &&
      d.expires > Date.now() &&
      verify(key, d, proof.sig),
    'Expired or invalid Network authorization',
  )
  return d
}
function delegateView(data, live, home, user, host) {
  const members = {}
  for (const [u, p] of Object.entries(data.members)) {
    const current = live[u] || {}
    const cached = home?.members[u]
    members[u] = {
      ...cached,
      ...p,
      // A fresh single-role proof revokes any previously cached grants.
      extraRoles: p.extraRoles || [],
      presence:
        current.online && p.presence !== 'invisible' ? p.presence : 'offline',
      voice: typeof current.voice === 'string' ? current.voice : undefined,
    }
  }
  return {
    key: data.network,
    owner: data.owner,
    name: data.name,
    photo: data.photo || '',
    roles: data.roles,
    groupMentions: data.groupMentions,
    members,
    social: home?.social || [],
    standby: host.user,
    sharing: {
      mode: data.mode,
      hosts: data.hosts,
      version: data.version,
      allowed: [],
    },
    channels: data.channels
      .filter((c) => visible(data, c, user))
      .map((c) => {
        const old = home?.channels.find((x) => x.id === c.id)
        return c.private && old
          ? {
              ...c,
              name: old.name,
              category: old.category,
              topic: old.topic,
              welcome: old.welcome,
            }
          : c
      }),
  }
}
// The root can attest to history written before a permission change. A volunteer
// cannot manufacture this exemption by relabelling a new event as old history.
function receipt(key, event, time, rights) {
  const proof = ['accepted', key, event.sig, time]
  if (rights) proof.push(rights)
  return proof
}
function allowedPacket(proof, item, user) {
  const m = proof.data,
    { event, time } = item,
    d = event.data
  try {
    if (!audience(m, d.room, user).includes(user)) return false
    if (
      item.receipt &&
      verify(
        m.network,
        receipt(m.network, event, time, item.mentionGrants),
        item.receipt,
      )
    )
      return true
    if (
      !m.members[d.author] ||
      !permission(m, d.author, 'post') ||
      !d.boxes[d.author] ||
      !audience(m, d.room, d.author).includes(d.author)
    )
      return false
    const channel = m.channels.find((c) => c.id === d.room)
    if (item.mentionGrants) {
      const allowed = mentionGrants(m, d.author)
      if (
        !channel ||
        !Array.isArray(item.mentionGrants) ||
        !item.mentionGrants.every((kind) => allowed.includes(kind))
      )
        return false
    }
    if (
      channel &&
      (channel.type === 'announcement' || d.kind === 'pin') &&
      !admin(m, d.author)
    )
      return false
    return ['message', 'reaction', 'pin', 'vote', 'edit', 'delete'].includes(
      d.kind,
    )
  } catch {
    return false
  }
}
function settings(h, s, r) {
  const m = h.m
  check(
    !h.delegated && !h.opts.secondary,
    'Paired hosts use dedicated replication',
  )
  const p = m.sharing
  if (r.op === 'hosting') {
    check(s.user === m.owner, 'Only the Network owner can change hosting')
    const { mode } = policy(r.mode)
    check(
      Array.isArray(r.allowed) &&
        r.allowed.length <= 96 &&
        r.allowed.every((u) => isKey(u) && m.members[u] && u !== m.owner),
      'Invalid trusted member',
    )
    p.mode = mode
    p.allowed = mode === 'trusted' ? [...new Set(r.allowed)] : []
    h.log(s.user, 'Hosting mode', mode)
  } else if (r.op === 'withdraw') {
    if (!p.hosts.some((x) => x.user === s.user) && !s.offer) return
    p.hosts = p.hosts.filter((x) => x.user !== s.user)
    for (const c of h.clients)
      if (c.user === s.user) {
        c.offer = null
        c.mirror = false
      }
  } else {
    check(eligible(m, s.user), 'Hosting is not authorized for this member')
    if (r.op === 'more') {
      check(s.offer && s.more === r.after, 'No replica transfer in progress')
      return h.copyTo(s, r.after)
    }
    if (r.op === 'offer') {
      s.offer = validateOffer(s, r, h.key)
      check(
        p.hosts.length < 32 || p.hosts.some((x) => x.user === s.user),
        'Hosting pool full',
      )
      return h.copyTo(s, r.after)
    }
    check(
      r.op === 'publish' && s.offer && s.mirror,
      'Finish synchronization first',
    )
    const i = p.hosts.findIndex((x) => x.user === s.user)
    if (i < 0) {
      check(p.hosts.length < 32, 'Hosting pool full')
      p.hosts.push(s.offer)
    } else if (JSON.stringify(p.hosts[i]) === JSON.stringify(s.offer)) {
      h.broadcast()
      return
    } else p.hosts[i] = s.offer
  }
  h.rotate()
  h.save()
  h.broadcast()
}
module.exports = {
  receipt,
  allowedPacket,
  eligible,
  policy,
  validateOffer,
  snapshot,
  verifyProof,
  delegateView,
  settings,
  lease,
}
