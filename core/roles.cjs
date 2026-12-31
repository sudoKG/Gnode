// Keep the primary role readable by older peers. Admin always comes first,
// followed by custom roles in name-color preference order.
function roleIds(member) {
  if (!member?.role) return []
  return member.extraRoles?.length
    ? [member.role, ...member.extraRoles]
    : [member.role]
}

function setRoles(member, ids) {
  const ordered = ids.includes('admin')
    ? ['admin', ...ids.filter((id) => id !== 'admin')]
    : ids
  member.role = ordered[0]
  if (ordered.length > 1) member.extraRoles = ordered.slice(1)
  else delete member.extraRoles
}

function roleColor(roles, member) {
  for (const id of roleIds(member).sort(
    (a, b) => (roles?.[a]?.rank || 100) - (roles?.[b]?.rank || 100),
  )) {
    const color = roles?.[id]?.color
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return color
  }
}

function grants(roles, member, key) {
  return roleIds(member).some(
    (id) =>
      id === 'admin' ||
      (id === 'member' &&
        (key === 'post' || key === 'voice' || key === 'watchPlayback')) ||
      // Existing call-capable roles predate the playback switch.
      (key === 'watchPlayback' &&
        roles?.[id]?.voice &&
        roles[id].watchPlayback === undefined) ||
      roles?.[id]?.[key] === true,
  )
}

function visible(meta, channel, user) {
  const bot = meta.members[user]?.bot
  if (bot && (bot.paused || !bot.rooms.includes(channel.id))) return false
  return (
    !channel.private ||
    meta.owner === user ||
    meta.members[user]?.role === 'admin' ||
    (!!channel.allow && roleIds(meta.members[user]).includes(channel.allow))
  )
}

const builtIn = {
  member: 'Member',
  admin: 'Administrator',
  reader: 'Read only',
}
const mentionPermissions = {
  role: 'mentionRoles',
  everyone: 'mentionEveryone',
  here: 'mentionHere',
}

function mentionGrants(meta, user) {
  const person = meta?.members?.[user]
  if (!person) return []
  return Object.keys(mentionPermissions).filter(
    (kind) =>
      meta.owner === user ||
      grants(meta.roles, person, mentionPermissions[kind]),
  )
}

function mentioned(message, me) {
  return message.mentions?.some((tag) => (tag.kind ? tag.hit : tag.id === me))
}

// Self-selection is limited to roles equivalent to a normal member.
// Recheck against the complete channel list on the primary at acceptance.
function interestRole(m, id) {
  const role = m.roles?.[id]
  return (
    !!role &&
    role.post &&
    role.voice &&
    !Object.values(mentionPermissions).some((k) => role[k]) &&
    !m.channels.some((ch) => ch.allow === id)
  )
}
module.exports = {
  interestRole,
  mentioned,
  roleIds,
  setRoles,
  roleColor,
  grants,
  visible,
  builtIn,
  mentionPermissions,
  mentionGrants,
}
