// Count independent member identities, never endpoints or repeated sockets.
module.exports = function resilience(
  sharing,
  connected,
  standby,
  offline = [],
) {
  const known = new Set(
    (sharing?.hosts || []).map((h) => h.user).filter(Boolean),
  )
  const ready =
    connected && !standby
      ? new Set(
          (sharing?.ready || []).filter(
            (u) => known.has(u) && !offline.includes(u),
          ),
        )
      : new Set()
  const n = ready.size
  const score = !connected
    ? 0
    : standby
      ? 25
      : [25, 65, 90, 100][Math.min(n, 3)]
  const label = !connected
    ? 'Offline'
    : standby
      ? 'Backup in use'
      : ['Single host', 'One backup', 'Redundant', 'Redundant'][Math.min(n, 3)]
  const hint = !connected
    ? 'Reconnect to refresh host readiness.'
    : standby
      ? 'A member is hosting. Backup readiness will refresh when the primary returns.'
      : sharing?.paired
        ? 'A paired secondary is configured. Its readiness is not measured here.'
        : sharing?.mode === 'owner'
          ? 'Enable trusted or community hosting to add a backup.'
          : known.size > n && n < 3
            ? 'Check that volunteers are online and their copies have finished syncing.'
            : n < 3
              ? 'Invite ' +
                (n ? 'another member' : 'a member') +
                ' on a different connection to host.'
              : 'Keep volunteers on different connections to reduce shared outages.'
  return { ready: n, score, label, hint }
}
