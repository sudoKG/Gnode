// Background savings only affect retry pacing and non-essential polling.
// Keep established connections, signed grants and voice deadlines intact.
function mode(peer, c) {
  if (
    !peer.background ||
    peer.prefs.adaptivePower === false ||
    peer.callKey ||
    c.activeVoice ||
    c.migrating ||
    c.pool?.options ||
    peer.hosts.has(c.key) ||
    peer.web.enabled()
  )
    return 'normal'
  if (
    peer.saver ||
    peer.offline ||
    (!peer.charging && peer.level >= 0 && peer.level <= 20)
  )
    return 'save'
  return peer.charging ? 'normal' : 'idle'
}
function apply(peer) {
  for (const c of peer.clients.values()) {
    const next = mode(peer, c)
    if (c.powerMode === next) continue
    c.powerMode = next
    if (next === 'normal' && c.status === 'Offline') c.wake()
  }
}
function delay(c, n) {
  if (c.attempt % n) return 150
  const rounds = c.attempt / n - 1
  const cap =
    c.powerMode === 'save' ? 90000 : c.powerMode === 'idle' ? 30000 : 12000
  if (rounds < 4 || cap === 12000)
    return Math.min(12000, 700 * 2 ** Math.min(4, rounds))
  return Math.min(cap, 700 * 2 ** Math.min(8, rounds))
}
module.exports = { apply, mode, delay }
