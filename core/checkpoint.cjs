const { check, verify } = require('./crypto.cjs')
const { visible, permission, admin, audience } = require('./rules.cjs')
const { mentionGrants } = require('./roles.cjs')
function verifyProof(key, proof, version = 0) {
  const d = proof?.data
  check(
    d?.network === key &&
      Number.isSafeInteger(d.version) &&
      d.version >= version &&
      d.expires > Date.now(),
    'Expired or invalid Network authorization',
  )
  return require('./mesh-grants.cjs').checked(key, proof)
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
    community: data.community,
    studio: data.studio,
    groupMentions: data.groupMentions,
    members,
    social: home?.social || [],
    standby: host.user,
    listed: !!data.publicCard,
    sharing: {
      mode: data.mode,
      ...(data.mesh && { mesh: data.mesh }),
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
module.exports = { verifyProof, delegateView, receipt, allowedPacket }
