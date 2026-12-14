// Test-only WebRTC instrumentation. With --host-only neither endpoint can
// learn the other's direct address through this desktop's signaling.
module.exports = async function observe(page, hostOnly) {
  await page.evaluate((block) => {
    window.testPCs = []
    const filter = (d) =>
      d && block
        ? new RTCSessionDescription({
            type: d.type,
            sdp: d.sdp.replace(/^a=candidate:.*\r\n/gm, ''),
          })
        : d
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) {
        super(config)
        window.testPCs.push(this)
        if (block)
          this.addEventListener(
            'icecandidate',
            (e) => {
              if (e.candidate) e.candidate.toJSON = () => null
            },
            true,
          )
      }
      get localDescription() {
        return filter(super.localDescription)
      }
      setRemoteDescription(d) {
        return super.setRemoteDescription(filter(d))
      }
      addIceCandidate(c) {
        if (block && !c.candidate.startsWith('candidate:731105 '))
          return Promise.resolve()
        return super.addIceCandidate(c)
      }
    }
  }, hostOnly)
}
