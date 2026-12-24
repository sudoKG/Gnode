const { isKey } = require('../core/crypto.cjs')
const lease = 7 * 86400000

// These are routing hints only. The browser always checks a fresh signed
// checkpoint before accepting any state or messages from the selected host.
function hints(network, data, expires = data?.expires) {
  if (
    !Number.isSafeInteger(data?.version) ||
    data.version < 1 ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() ||
    !Array.isArray(data.hosts) ||
    data.hosts.length > 32
  )
    return
  return {
    version: data.version,
    expires: Math.min(expires, Date.now() + lease),
    hosts:
      data.webMembers === false
        ? []
        : data.hosts
            .filter(
              (h) =>
                h?.publicDht === true &&
                isKey(h.user) &&
                isKey(h.key) &&
                h.key !== network,
            )
            .map(({ key, user }) => ({ key, user, publicDht: true })),
  }
}
function restored(snapshot, route) {
  const key = route.key
  // Desktop 0.4.15 already includes the member's Network view. Retain
  // only public transport IDs, never private addresses or the member list.
  const meta = snapshot.records?.find?.((x) => x?.key === key)?.meta
  if (meta?.key === key && meta.sharing)
    return hints(key, meta.sharing, snapshot.date + lease)
  return hints(key, route.webHosts)
}
module.exports = { hints, restored }
