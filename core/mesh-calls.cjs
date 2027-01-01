const { check, encode, sign, token, id, isKey } = require('./crypto.cjs')
const { send, read } = require('./transport.cjs')
const { permission } = require('./rules.cjs')
class Calls {
  constructor(mesh) {
    this.mesh = mesh
    this.forwarded = 0
    this.migrations = 0
    this.attempt = 0
  }
  get eligible() {
    const m = this.mesh,
      c = m.c
    return (
      m.online &&
      !!c.activeVoice &&
      !c.activeVoice.startsWith('dm:') &&
      (m.config.use || m.serving) &&
      !c.closed
    )
  }
  clear() {
    const old = this.backup
    this.backup = null
    old?.s?.destroy()
  }
  tick() {
    const m = this.mesh,
      c = m.c
    if (!this.eligible) return this.clear()
    const hosts = m.pool.proof.data.hosts.filter(
      (h) => h.reserve === 1 && h.mesh === 1,
    )
    if (
      this.backup?.room === c.activeVoice &&
      hosts.some((h) => h.key === this.backup.key)
    )
      return
    this.clear()
    // Try the same volunteer first across the room, then alternate routes
    // (including Internet discovery) and other hosts after a failed dial.
    const entries = m.pool
      .candidates()
      .filter((x) => hosts.some((h) => h.key === x.host?.key))
    if (!entries.length) return
    const entry = entries[this.attempt++ % entries.length]
    const b = (this.backup = { key: entry.key, room: c.activeVoice, entry })
    this.open(b).catch(() => {
      if (this.backup === b) this.clear()
    })
  }
  async open(b) {
    const m = this.mesh,
      c = m.c,
      s = (b.s = await c.dial(b.entry))
    s.on('error', () => {})
    if (b !== this.backup || !this.eligible) return s.destroy()
    s.gnodeMeter = c.traffic
    s.setKeepAlive(4000)
    s.setTimeout(15000)
    const timeout = setTimeout(
      () => s.destroy(),
      b.entry.target.dht ? 14000 : 3800,
    )
    s.once('close', () => {
      clearTimeout(timeout)
      if (this.backup === b) {
        this.backup = null
        m.pool.notify()
      }
    })
    s.once('connect', () => {
      if (encode(s.remotePublicKey) !== b.key || b !== this.backup)
        return s.destroy()
      send(s, {
        op: 'hello',
        rid: token(),
        network: c.key,
        reserve: b.room,
        device: c.deviceSeed ? id(c.deviceSeed) : undefined,
      })
    })
    b.read = (buf) => {
      try {
        const packet = read(buf),
          q = packet.deviceChallenge
        if (q && c.deviceSeed && !b.challenged) {
          check(
            q.type === 'gnode-device-v1' &&
              q.network === c.key &&
              q.user === c.me &&
              q.device === id(c.deviceSeed) &&
              /^[\w-]{24}$/.test(q.nonce) &&
              Object.keys(q).length === 5,
          )
          b.challenged = true
          send(s, {
            op: 'deviceProof',
            rid: token(),
            signature: sign(c.deviceSeed, q),
          })
          return
        }
        check(packet.reserved === b.room && this.backup === b && this.eligible)
        b.ready = true
        this.attempt = 0
        clearTimeout(timeout)
        m.pool.notify()
      } catch {
        s.destroy()
      }
    }
    s.on('data', b.read)
  }
  take() {
    const b = this.backup,
      m = this.mesh
    if (
      !b?.ready ||
      !this.eligible ||
      b.room !== m.c.activeVoice ||
      b.s.destroyed ||
      b.s.destroying ||
      !m.pool.proof.data.hosts.some((h) => h.key === b.key && h.reserve === 1)
    )
      return
    this.backup = null
    b.s.removeListener('data', b.read)
    return { ...b.entry, reserved: b.s, room: b.room }
  }
  reserve(s, hello) {
    const m = this.mesh,
      h = m.pool.listener,
      user = encode(s.remotePublicKey),
      room = hello.reserve
    check(
      m.serving &&
        !s.reserved &&
        hello.network === m.c.key &&
        h.proof.data.members[user] &&
        h.allowed(user, room) &&
        h.m.channels.some((x) => x.type === 'voice' && x.id === room) &&
        permission(h.m, user, 'voice') &&
        !(h.m.members[user].until > Date.now()) &&
        [...h.clients].filter((x) => x.reserved).length < 64,
      'Call backup unavailable',
    )
    s.reserved = room
    s.reservedUser = user
    send(s, { reserved: room })
  }
  // Only the authenticated feed fixes the sender. The member host forwards
  // existing pairwise encrypted datagrams without terminating WebRTC.
  peers(s) {
    const m = this.mesh,
      meta = m.c.meta,
      room = meta.members[s.feed]?.voice
    if (
      !room ||
      room.startsWith('dm:') ||
      !m.serving ||
      !m.online ||
      !s.callRoute
    )
      return []
    const allowed = (u) =>
      meta.members[u]?.voice === room &&
      !(meta.members[u].until > Date.now()) &&
      permission(meta, u, 'voice') &&
      m.pool.listener.allowed(u, room)
    if (!allowed(s.feed)) return []
    return [...m.feeds].filter(
      (p) => p.callRoute && p.feed !== s.feed && allowed(p.feed),
    )
  }
  forward(s, r) {
    const now = Date.now(),
      budget = (s.relayBudget ??= { at: now, left: 262144 })
    budget.left =
      Math.min(262144, budget.left + (now - budget.at) * 1024) -
      r.media.length -
      512
    budget.at = now
    if (budget.left < 0 || r.media.length > 2900 || !isKey(r.to)) return
    for (const p of this.peers(s))
      if (p.feed === r.to && !(p._writableState?.buffered > 196608)) {
        send(p, { media: r.media, from: s.feed })
        this.forwarded++
      }
  }
}
module.exports = Calls
