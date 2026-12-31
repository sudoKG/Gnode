// Playback control is ephemeral. No path, content or file identifier is exchanged.
function position(command, time) {
  if (
    !['start', 'pause', 'play', 'seek', 'stop'].includes(command) ||
    !Number.isFinite(time) ||
    time < 0 ||
    time > 604800
  )
    throw Error('Invalid playback position')
  return { command, time }
}
module.exports = position

const { grants } = require('./roles.cjs')

function canControl(meta, user) {
  const person = meta?.members?.[user]
  return (
    !!person &&
    (meta.owner === user || grants(meta.roles, person, 'watchPlayback'))
  )
}

// Only the sharer applies commands, against the current roster and subscription.
// A DM, old invitation, or ordinary screen share never authorizes playback.
function acceptsControl(meta, room, from, peer, movie, request) {
  if (
    !movie ||
    room.startsWith('dm:') ||
    !canControl(meta, from) ||
    meta.members[from].voice !== room ||
    peer?.connectionState !== 'connected' ||
    peer.watching !== movie.id ||
    request?.id !== movie.id
  )
    return false
  return (
    request.action === 'play' ||
    request.action === 'pause' ||
    (request.action === 'seek' &&
      Number.isFinite(request.time) &&
      request.time >= 0 &&
      request.time <= movie.duration)
  )
}
module.exports.canControl = canControl
module.exports.acceptsControl = acceptsControl
