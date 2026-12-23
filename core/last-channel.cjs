// The host only supplies channels visible to this account. A voice room may
// be opened explicitly, but returning to a Network should restore text chat.
function resolveChannel(channels = [], requested, remembered) {
  return (
    channels.find((c) => c.id === requested) ||
    channels.find((c) => c.type !== 'voice' && c.id === remembered) ||
    channels.find((c) => c.type !== 'voice') ||
    channels[0]
  )
}
module.exports = { resolveChannel }
