// A DM may travel through several Networks. Only its conversation mute applies.
function shouldAlert(prefs, key, room, ping) {
  if (
    require('./chat-tools.cjs').muted(
      prefs,
      room.startsWith('dm:') ? room : key,
      room,
    )
  )
    return false
  if (prefs.streamer || prefs.alerts === false || prefs.muted?.includes(room))
    return false
  if (room.startsWith('dm:')) return prefs.dmAlerts !== false
  const mode = prefs.networkAlerts?.[key] || prefs.channelAlerts
  return mode !== 'off' && (mode === 'all' || !!ping)
}
module.exports = { shouldAlert }
