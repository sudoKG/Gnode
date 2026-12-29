// Select once before capture. A failed connection never changes the policy.
function route({ web, independent, prefs, approvedPeer, room, me }) {
  if (prefs.mode === 'tor') return 'disabled'
  if (prefs.mode === 'relay') return 'turn'
  if (web) return 'ask'
  if (independent) return 'trusted'
  if (
    approvedPeer &&
    me &&
    me !== approvedPeer &&
    room === 'dm:' + [me, approvedPeer].sort().join(',')
  )
    return 'approved'
  return /^turns?:/i.test(prefs.ice || '') ? 'turn' : 'host'
}
function config(path, prefs) {
  if (path === 'host') return { bundlePolicy: 'max-bundle', iceServers: [] }
  if (path === 'turn' && !/^turns?:[^\s/]+$/i.test(prefs.ice || ''))
    throw Error('Set a TURN server in Voice settings first.')
  if (!['turn', 'trusted', 'approved'].includes(path))
    throw Error('Calls unavailable in this mode.')
  return {
    bundlePolicy: 'max-bundle',
    iceTransportPolicy: path === 'turn' ? 'relay' : 'all',
    iceServers: prefs.ice
      ? [
          {
            urls: prefs.ice,
            username: prefs.turnUser || '',
            credential: prefs.turnPass || '',
          },
        ]
      : [],
  }
}
// Both directions: host calls exchange DTLS and ICE credentials but no
// network candidates. The only allowable ICE event comes from local Media.
function description(desc) {
  if (!['offer', 'answer'].includes(desc?.type) || typeof desc.sdp !== 'string')
    throw Error('Invalid call description')
  const lines = desc.sdp
    .split(/\r\n|\n|\r/)
    .filter(Boolean)
    .filter(
      (line) =>
        !/^a=\s*(candidate|remote-candidates|end-of-candidates|rtcp:|source-filter|x-google-flag:conference)/i.test(
          line,
        ),
    )
  return {
    type: desc.type,
    sdp:
      lines
        .map((line) => {
          if (/^c=/i.test(line)) return 'c=IN IP4 0.0.0.0'
          if (/^o=/i.test(line))
            return line.replace(/IN IP[46] .+$/i, 'IN IP4 127.0.0.1')
          return line.replace(/^(m=\S+) (?!0 )\d+ /, '$1 9 ')
        })
        .join('\r\n') + '\r\n',
  }
}
module.exports = { route, config, description }
