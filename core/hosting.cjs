const capacity = require('./capacity.cjs')
// A desktop standby only gets an authority-signed routing and access snapshot.
// Offline members supply their own signatures under its admission policy.
const net = require('node:net')
const { check, isKey, verify, sign } = require('./crypto.cjs')
const {
  verifyProof,
  delegateView,
  receipt,
  allowedPacket,
} = require('./checkpoint.cjs')
const admission = require('./admission.cjs')
const { lease } = admission
function eligible(m, user) {
  const p = m.sharing
  return !!(
    p &&
    m.members[user] &&
    !m.members[user].bot &&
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
  check(!s.gatewayParent, 'Connect directly before volunteering')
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
    ...(offer.mesh === 1 && {
      mesh: 1,
      ...(offer.gateway === 1 && { gateway: 1 }),
      ...(offer.reserve === 1 && { reserve: 1 }),
      ...(offer.webFeed === 1 && { webFeed: 1 }),
    }),
  }
}
function snapshot(h) {
  const { members, owner, name, roles, channels, sharing } = h.m
  const expires = Date.now() + lease
  const data = {
    network: h.key,
    version: sharing.version,
    expires,
    ...(sharing.mesh?.delegation && { meshBase: expires }),
    webMembers: h.m.sharing.webMembers === true && !!h.opts.internet,
    owner,
    name,
    locks: h.m.locks,
    studio: h.m.studio ? { ...h.m.studio, events: [] } : undefined,
    photo: h.m.photo || '',
    roles,
    ...(h.m.community && { community: h.m.community }),
    groupMentions: true,
    mode: sharing.mode,
    ...(sharing.mesh && { mesh: sharing.mesh }),
    admission: admission.policy(h),
    publicCard: require('./directory.cjs').fallbackCard(h),
    hosts: sharing.hosts,
    members: Object.fromEntries(
      Object.entries(members)
        .filter(([, p]) => !capacity.parked(p))
        .map(([user, p]) => [
          user,
          {
            name: p.name,
            ...(p.nickname && { nickname: p.nickname }),
            ...(p.bot && { bot: p.bot }),
            ...(p.flair && { flair: p.flair }),
            ...(p.status &&
              (!p.statusUntil || p.statusUntil > Date.now()) && {
                status: p.status,
                statusUntil: p.statusUntil,
              }),
            ...(p.acceptedGuide && { acceptedGuide: p.acceptedGuide }),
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
    if (r.mesh !== undefined)
      check(
        r.mesh === false || [1, 2, 3].includes(r.mesh),
        'Choose a Mesh copy target',
      )
    check(
      Array.isArray(r.allowed) &&
        r.allowed.length <= capacity.members &&
        r.allowed.every((u) => isKey(u) && m.members[u] && u !== m.owner),
      'Invalid trusted member',
    )
    for (const flag of ['offlineJoins', 'inviteJoins', 'publicJoins']) {
      if (r[flag] !== undefined) check(typeof r[flag] === 'boolean')
    }
    for (const flag of ['offlineJoins', 'inviteJoins', 'publicJoins']) {
      if (r[flag] !== undefined) p[flag] = r[flag]
    }
    if (mode === 'owner' || r.mesh === false) delete p.mesh
    else if (r.mesh) p.mesh = { ...p.mesh, version: 1, copies: r.mesh }
    if (p.mesh && r.delegation !== undefined) {
      check(typeof r.delegation === 'boolean')
      if (r.delegation) p.mesh.delegation = true
      else delete p.mesh.delegation
    }
    p.mode = mode
    p.allowed = mode === 'trusted' ? [...new Set(r.allowed)] : []
    h.log(
      s.user,
      'Hosting mode',
      p.mesh ? mode + ' · Mesh ×' + p.mesh.copies : mode,
    )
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
