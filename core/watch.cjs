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
