// Default tunnel for Network calls and fallback for trusted direct calls.
// Each device presents its own local UDP socket to its own ICE
// agent. No remote address or port is accepted as a forwarding destination.
const dgram = require('node:dgram')
const os = require('node:os')
const { once } = require('node:events')
const { isIP } = require('node:net')
const { encode, decode, isKey, lock, unlock, newSeed } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { permission } = require('./rules.cjs')

function available(s) {
  return (
    s &&
    !s.destroyed &&
    !s.destroying &&
    !(s._writableState?.buffered > 192 * 1024)
  )
}

// Traffic is transient and separately budgeted. No request IDs, history,
// acknowledgements, replication or outbox entries for individual datagrams.
function forward(host, s, frame, size) {
  const now = Date.now()
  const budget = (s.mediaBudget ??= { at: now, left: 256 * 1024 })
  budget.left = Math.min(256 * 1024, budget.left + (now - budget.at) * 1024)
  budget.at = now
  if (budget.left < size + 512) return
  budget.left -= size + 512
  if (
    !s.voice ||
    size > 3200 ||
    !isKey(frame.to) ||
    frame.to === s.user ||
    typeof frame.media !== 'string' ||
    frame.media.length > 2900 ||
    (host.delegated && !(host.proof?.data.expires > now))
  )
    return
  const allowed = (user) =>
    host.m.members[user] &&
    !(host.m.members[user].until > now) &&
    permission(host.m, user, 'voice') &&
    host.allowed(user, s.voice)
  if (!allowed(s.user) || !allowed(frame.to)) return
  for (const peer of host.clients) {
    if (peer.user === frame.to && peer.voice === s.voice && available(peer))
      send(peer, { media: frame.media, from: s.user })
  }
}

// Only pin the port after a local ICE binding request for this negotiation.
function binding(packet, username) {
  if (
    packet.length < 24 ||
    packet.readUInt16BE() !== 1 ||
    packet.readUInt32BE(4) !== 0x2112a442 ||
    packet.readUInt16BE(2) !== packet.length - 20
  )
    return false
  for (let n = 20; n + 4 <= packet.length;) {
    const len = packet.readUInt16BE(n + 2)
    if (n + 4 + len > packet.length) break
    if (packet.readUInt16BE(n) === 6)
      return packet.toString('utf8', n + 4, n + 4 + len) === username
    n += 4 + ((len + 3) & ~3)
  }
  return false
}
const ufrag = (desc) =>
  /^a=ice-ufrag:([a-zA-Z0-9+/]{4,256})\r?$/m.exec(desc?.sdp)?.[1]
class Media {
  constructor(client) {
    this.client = client
    this.paths = new Map()
  }
  stream(user) {
    const c = this.client,
      route = c.pool?.mesh?.route
    if (
      route?.ready &&
      route.s?.mediaReady &&
      route.mediaPeers?.has(user) &&
      !route.s.destroyed &&
      !route.s.destroying &&
      route.last > Date.now() - 9000 &&
      c.activeVoice &&
      c.meta?.members[user]?.voice === c.activeVoice
    )
      return route.s
    return this.client.route?.independent
      ? this.client.mediaSocket(user)
      : this.client.s
  }
  eligible(room, user) {
    const c = this.client
    const m = c.meta?.members
    return (
      c.status === 'Connected' &&
      this.stream(user)?.mediaReady &&
      (!c.prefs.mode || c.prefs.mode === 'standard') &&
      !!room &&
      user !== c.me &&
      m?.[c.me]?.voice === room &&
      m[user]?.voice === room
    )
  }
  close(user) {
    const path = this.paths.get(user)
    if (!path) return
    this.paths.delete(user)
    for (const socket of path.sockets) socket.close()
    path.sockets.clear()
    path.tx?.fill(0)
    path.rx?.fill(0)
  }
  prune(all = false) {
    if (!all && this.client.migrating) return
    for (const [user, path] of this.paths) {
      const c = this.client,
        peer = c.meta?.members[user]
      if (
        !all &&
        c.mediaHoldUntil > Date.now() &&
        c.meta?.members[c.me]?.voice === path.room &&
        peer &&
        !peer.voice &&
        !(peer.until > Date.now())
      )
        continue
      if (all || !this.eligible(path.room, user)) this.close(user)
    }
  }
  // A separate random key in each direction travels only in the existing
  // signed and encrypted SDP exchange. The host cannot read ICE or RTP here.
  describe(room, user, value, outgoing) {
    const fragment = ufrag(value?.sdp)
    if (!fragment || !this.eligible(room, user)) return value
    if (value.sdp.type === 'offer') {
      this.close(user)
      this.paths.set(user, { room, sockets: new Set() })
    }
    const path = this.paths.get(user)
    if (!path || path.room !== room) return value
    if (outgoing) {
      path.local = fragment
      const mediaKey = newSeed()
      path.tx = decode(mediaKey)
      return { ...value, mediaKey }
    }
    path.remote = fragment
    if (isKey(value.mediaKey)) path.rx = decode(value.mediaKey)
    const { mediaKey, ...rest } = value
    return rest
  }
  async start(room, user, localIce) {
    const path = this.paths.get(user)
    if (
      !this.eligible(room, user) ||
      !path?.tx ||
      !path.rx ||
      path.room !== room ||
      path.sockets.size
    )
      return
    const ports = new Set(localIce.map((c) => c.port))
    const ips = new Set(localIce.map((c) => c.address).filter(isIP))
    if (!ips.size)
      try {
        for (const i of Object.values(os.networkInterfaces()).flat())
          if (!i.internal) ips.add(i.address)
      } catch {} // Some versions of Android restrict interface enumeration.
    const local = [...ips].filter(
      (ip) =>
        isIP(ip) &&
        ip !== '::' &&
        ip !== '0.0.0.0' &&
        // Chromium in a disconnected VM may gather only loopback. Only
        // accept a loopback endpoint explicitly gathered by our own ICE agent.
        (!(ip === '::1' || ip.startsWith('127.')) ||
          localIce.some((candidate) => candidate.address === ip)) &&
        !ip.startsWith('fe80:') &&
        !ip.includes('%'),
    )
    await Promise.all(
      local.slice(0, 12).map(async (address) => {
        const socket = dgram.createSocket(isIP(address) === 4 ? 'udp4' : 'udp6')
        socket.on('error', () => {})
        path.sockets.add(socket)
        try {
          socket.bind(0, address)
          await once(socket, 'listening')
        } catch {
          if (path.sockets.delete(socket)) socket.close()
          return
        }
        if (this.paths.get(user) !== path || !path.sockets.has(socket)) return
        const bound = socket.address()
        socket.on('message', (packet, source) => {
          if (
            packet.length > 2048 ||
            source.address !== bound.address ||
            this.paths.get(user) !== path
          )
            return
          if (!path.socket) {
            if (
              !ports.has(source.port) ||
              !binding(packet, path.remote + ':' + path.local)
            )
              return
            path.socket = socket
            path.port = source.port
            for (const other of path.sockets) {
              if (other === socket) continue
              other.close()
              path.sockets.delete(other)
            }
          }
          if (
            path.socket !== socket ||
            source.port !== path.port ||
            !this.eligible(path.room, user) ||
            !available(this.stream(user))
          )
            return
          send(this.stream(user), {
            to: user,
            media: encode(lock(path.tx, packet)),
          })
        })
        const { port } = bound
        this.client.emit('signal', {
          room,
          from: user,
          localTunnel: true,
          value: {
            ice: {
              candidate:
                'candidate:731105 1 udp 16777215 ' +
                address +
                ' ' +
                port +
                ' typ relay',
              sdpMLineIndex: 0,
            },
          },
        })
      }),
    )
  }
  receive({ from, media }) {
    const path = this.paths.get(from)
    if (
      !path?.socket ||
      !this.eligible(path.room, from) ||
      typeof media !== 'string' ||
      media.length > 2900
    )
      return
    try {
      const packet = unlock(path.rx, decode(media))
      path.socket.send(packet, path.port, path.socket.address().address)
    } catch {} // Ignore damaged, unauthenticated or late packets.
  }
}
module.exports = { Media, forward }
