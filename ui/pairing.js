// Signaling happens via the two user-exchanged codes. No accounts or chat
// records are sent to the web host. The codes contain DTLS fingerprints.
export function connection(internet, close) {
  const pc = new RTCPeerConnection({
    iceServers: internet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
  })
  const timeout = setTimeout(close, 180000)
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') clearTimeout(timeout)
    if (['failed', 'closed'].includes(pc.connectionState)) close()
  }
  return {
    pc,
    end() {
      clearTimeout(timeout)
      pc.close()
    },
  }
}
export function parseCode(text, type) {
  if (!text.startsWith('gnode-web-') || text.length > 32768)
    throw Error('Invalid code')
  const { sdp, kind, internet } = JSON.parse(atob(text.trim().slice(10)))
  if (
    kind !== type ||
    typeof sdp !== 'string' ||
    !/^m=application /m.test(sdp) ||
    /^m=(audio|video) /m.test(sdp)
  )
    throw Error('Invalid code')
  return { sdp, type, internet: internet === true }
}
export async function code(pc, internet) {
  await pc.setLocalDescription()
  if (pc.iceGatheringState !== 'complete')
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 4500)
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(t)
          resolve()
        }
      }
    })
  const { type: kind, sdp } = pc.localDescription
  return 'gnode-web-' + btoa(JSON.stringify({ kind, sdp, internet }))
}
export async function match(pc) {
  const fingerprints = [pc.localDescription, pc.remoteDescription]
    .map((d) => d.sdp.match(/^a=fingerprint:sha-256 ([a-f0-9:]+)/im)[1])
    .sort()
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(fingerprints.join(' ')),
  )
  return [...new Uint8Array(hash, 0, 5)]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .replace(/^(.{5})/, '$1 ')
}
// RTCDataChannel is ordered. Chunk large history and attachment payloads,
// applying backpressure so a slow browser cannot queue unbounded data.
export function wire(channel, receive, close) {
  let parts = [],
    size = 0,
    queue = [],
    bytes = 0
  const max = 64 * 1024 * 1024
  channel.binaryType = 'arraybuffer'
  channel.onclose = channel.onerror = close
  channel.onmessage = ({ data }) => {
    try {
      if (!(data instanceof ArrayBuffer) || (size += data.byteLength) > max)
        return close()
      if (data.byteLength) {
        parts.push(data)
        return
      }
      const all = new Uint8Array(size)
      let at = 0
      for (const part of parts) {
        all.set(new Uint8Array(part), at)
        at += part.byteLength
      }
      parts = []
      size = 0
      receive(JSON.parse(new TextDecoder().decode(all)))
    } catch {
      close()
    }
  }
  function pump() {
    try {
      while (
        queue.length &&
        channel.readyState === 'open' &&
        channel.bufferedAmount < 512 * 1024
      ) {
        const part = queue.shift()
        channel.send(part)
        bytes -= part.byteLength
      }
    } catch {
      close()
    }
  }
  channel.bufferedAmountLowThreshold = 128 * 1024
  channel.onbufferedamountlow = pump
  return (packet) => {
    if (channel.readyState !== 'open') return
    const data = new TextEncoder().encode(JSON.stringify(packet))
    if ((bytes += data.length) > max) return close()
    for (let i = 0; i < data.length; i += 16384)
      queue.push(data.subarray(i, i + 16384))
    queue.push(new Uint8Array(0))
    pump()
  }
}
