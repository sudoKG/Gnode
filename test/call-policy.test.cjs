const test = require('node:test')
const assert = require('node:assert/strict')
const { route, config, description } = require('../core/call-policy.cjs')
test('call privacy stays bound to the selected route', () => {
  const prefs = { mode: 'standard', ice: 'stun:example.org' }
  assert.equal(route({ prefs }), 'host')
  assert.equal(route({ prefs, web: true }), 'ask')
  assert.equal(
    route({ prefs, me: 'a', approvedPeer: 'b', room: 'dm:a,b' }),
    'approved',
  )
  assert.equal(
    route({ prefs, me: 'a', approvedPeer: 'b', room: 'dm:a,c' }),
    'host',
  )
  assert.equal(
    route({ prefs, me: 'a', approvedPeer: 'b', room: 'dm:a,b,c' }),
    'host',
  )
  assert.equal(route({ prefs, web: true, independent: true }), 'ask')
  assert.equal(route({ prefs, independent: true }), 'trusted')
  assert.equal(route({ prefs: { ...prefs, mode: 'tor' } }), 'disabled')
  assert.equal(route({ prefs: { ice: 'turns:example.org' } }), 'turn')
  assert.throws(() => config('ask', prefs))
  assert.throws(() => config('turn', prefs))
  assert.throws(() => config('disabled', prefs))
  assert.deepEqual(config('host', prefs).iceServers, [])
  const turn = config('turn', {
    ice: 'turns:example.org',
    turnUser: 'guest',
    turnPass: 'secret',
  })
  assert.equal(turn.iceTransportPolicy, 'relay')
  assert.equal(turn.iceServers.length, 1)
  assert.equal(config('approved', prefs).iceTransportPolicy, 'all')
})
test('tunnel offer and answer remove transport addresses even when ICE gathering already finished', () => {
  for (const type of ['offer', 'answer']) {
    const sdp = [
      'v=0',
      'o=- 1 2 IN IP4 192.0.2.50',
      'm=audio 10500 UDP/TLS/RTP/SAVPF 111',
      'c=IN IP4 192.0.2.50',
      'a=rtcp:10501 IN IP4 192.0.2.50',
      'a=candidate:731105 1 udp 123 192.0.2.50 4567 typ relay',
      'a=remote-candidates:1 192.0.2.50 4567',
      'a=end-of-candidates',
      'a=ice-ufrag:example',
      'a=fingerprint:sha-256 11:22',
      'm=video 0 UDP/TLS/RTP/SAVPF 100',
      'c=IN IP6 2001:db8::1',
    ].join('\r\n')
    const d = description({ type, sdp })
    assert.doesNotMatch(d.sdp, /192\.0|2001:db8|candidate|1050/)
    assert.match(d.sdp, /m=audio 9 /)
    assert.match(d.sdp, /m=video 0 /)
    assert.match(d.sdp, /a=ice-ufrag:example/)
    assert.match(d.sdp, /a=fingerprint:/)
    assert.deepEqual(description(d), d)
  }
})
