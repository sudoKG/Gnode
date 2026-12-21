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
  for (const id of roleIds(member)) {
    const color = roles?.[id]?.color
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return color
  }
}

function grants(roles, member, key) {
  return roleIds(member).some(
    (id) => id === 'admin' || id === 'member' || roles?.[id]?.[key] === true,
  )
}

module.exports = { roleIds, setRoles, roleColor, grants }
