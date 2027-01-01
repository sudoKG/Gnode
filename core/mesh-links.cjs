const { check, encode, token } = require('./crypto.cjs')
const { read, send, dial, dht } = require('./transport.cjs')

// Ring plus shortcuts. Both ends compute the same bounded set from the
// Network-signed roster, without a rendezvous server or peer-supplied URLs.
function neighbors(hosts, key) {
  const peers = hosts
    .filter((h) => h.mesh === 1)
    .sort((a, b) => (a.key < b.key ? -1 : 1))
  const i = peers.findIndex((h) => h.key === key),
    n = peers.length
  if (i < 0) return []
  return [
    ...new Set(
      [1, -1, 2, -2, Math.floor(n / 2), -Math.floor(n / 2)]
        .map((delta) => peers[(i + delta + n) % n])
        .filter((h) => h && h.key !== key),
    ),
  ]
}

async function open(mesh, host, peer, onConnect) {
  const c = mesh.c
  const routes = mesh.pool.candidates().filter((x) => x.host?.key === host.key)
  if (!routes.length) return
  const turn = mesh.attempts.get(host.key) || 0
  mesh.attempts.set(host.key, turn + 1)
  const route = routes[turn % routes.length]
  const s = peer
    ? await dial(
        route.target,
        host,
        mesh.pool.options.seed,
        () => (c.dht ??= dht(c.prefs)),
      )
    : await c.dial(route)
  s.on('error', () => {})
  if (c.closed || (peer ? !mesh.serving : !mesh.canUse)) return s.destroy()
  s.gnodeMeter = peer
    ? mesh.pool.listener.traffic
    : (c.traffic ??= { rx: 0, tx: 0 })
  mesh.opening.add(s)
  const timeout = setTimeout(() => s.destroy(), route.target.dht ? 14000 : 3800)
  s.once('close', () => {
    mesh.opening.delete(s)
    clearTimeout(timeout)
  })
  // Match Host.accept. SecretStream also filters the remote zero-byte
  // keepalive frames when this option is enabled.
  s.setKeepAlive(4000)
  s.setTimeout(15000)
  s.on('connect', () => {
    try {
      check(encode(s.remotePublicKey) === host.key)
      onConnect(s, () => {
        clearTimeout(timeout)
        mesh.opening.delete(s)
      })
    } catch {
      s.destroy()
    }
  })
  s.on('data', (buf) => {
    try {
      const meter = s.gnodeMeter
      if (meter.budget && !meter.budget.allow(buf.length)) return s.destroy()
      meter.rx += buf.length
      s.meshChannel(read(buf), buf.length)
    } catch {
      s.destroy()
    }
  })
  return s
}

// Only outstanding volunteer events cross these links. Accepted primary
// history already streams once to each mirror. A new link starts at zero
// so even events created during a partition can be recovered.
class Links {
  constructor(mesh) {
    this.mesh = mesh
    this.peers = new Map()
    this.dialing = new Map()
    this.imported = 0
  }
  targets() {
    const p = this.mesh.pool
    return this.mesh.serving
      ? neighbors(p.proof.data.hosts, p.listener.transport)
      : []
  }
  wake() {
    if (this.waking) return
    this.waking = setTimeout(() => {
      this.waking = null
      for (const s of this.peers.values()) s.pump()
    }, 80)
    this.waking.unref?.()
  }
  tick() {
    const targets = this.targets()
    for (const [key, s] of this.peers) {
      if (!targets.some((h) => h.key === key)) s.destroy()
      else {
        send(s, { beat: 1 })
        const other = targets.find((x) => x.key === key)
        if (other && !(s.fileOffer > Date.now() - 12000)) {
          s.fileOffer = Date.now()
          require('./mesh-files.cjs').offer(this.mesh, s, other.user)
        }
        s.pump()
      }
    }
    for (const host of targets) {
      if (this.peers.has(host.key) || this.dialing.has(host.key)) continue
      // Stagger dials but permit reverse connections behind one-way NAT.
      const id = token()
      this.dialing.set(host.key, id)
      const done = () => {
        if (this.dialing.get(host.key) === id) this.dialing.delete(host.key)
      }
      const start = () => {
        if (
          this.peers.has(host.key) ||
          !this.targets().some((x) => x.key === host.key)
        )
          return done()
        open(this.mesh, host, true, (s, ready) => {
          send(s, {
            op: 'meshPeer',
            files: 1,
            network: this.mesh.c.key,
            version: 1,
            rid: token(),
          })
          s.meshChannel = (r) => {
            check(r.meshReady === 1)
            s.files = r.files === 1
            ready()
            this.attach(s, true)
          }
        })
          .then((s) => (s ? s.once('close', done) : done()))
          .catch(done)
      }
      if (this.mesh.pool.listener.transport < host.key) start()
      else setTimeout(start, 700).unref?.()
    }
  }
  attach(s, outgoing) {
    const mesh = this.mesh,
      p = mesh.pool,
      h = p.listener
    const key = encode(s.remotePublicKey)
    check(
      this.targets().some((x) => x.key === key),
      'Unknown Mesh host',
    )
    const old = this.peers.get(key)
    if (old && !old.destroyed) {
      check(outgoing === h.transport < key && outgoing !== old.outgoing)
      old.destroy()
    }
    s.outgoing = outgoing
    this.peers.set(key, s)
    if (!outgoing) send(s, { meshReady: 1, files: 1 })
    const grants = require('./mesh-grants.cjs')
    const decisions = grants.bundle(h.proof)
    if (decisions) send(s, { decisions })
    let cursor = 0,
      waiting = 0,
      deadline = 0,
      rewind = 0,
      retryAt = 0,
      credit = 48,
      last = Date.now()
    s.once('close', () => {
      if (this.peers.get(key) === s) this.peers.delete(key)
    })
    s.pump = () => {
      if (
        !mesh.serving ||
        this.peers.get(key) !== s ||
        s.destroying ||
        s.destroyed
      )
        return
      // A half-open link can exchange heartbeats while a branch ack is lost.
      // Redial and recheck durable rows instead of wedging the cursor.
      if (waiting) {
        if (Date.now() > deadline) s.destroy()
        return
      }
      if (rewind && Date.now() >= retryAt) {
        cursor = rewind - 1
        rewind = 0
      }
      for (const row of p.db.rows(p.unsent, cursor)) {
        cursor = row.seq
        const d = row.event.data
        if (
          !h.proof.data.members[d.author] ||
          d.room.startsWith('dm:') ||
          !p.db.event(p.copy, d.uid)?.branch
        )
          continue
        deadline = Date.now() + 12000
        waiting = cursor
        send(s, { branch: row.event, seq: cursor })
        break
      }
    }
    s.meshChannel = (packet, size) => {
      check(
        this.peers.get(key) === s && this.targets().some((x) => x.key === key),
      )
      const now = Date.now()
      credit = Math.min(48, credit + (now - last) / 50) - 1 - size / 1048576
      last = now
      check(credit >= 0)
      if (packet.beat === 1) return
      if (packet.decisions) return grants.apply(h, packet.decisions)
      if (packet.fileWant || packet.fileCopy || packet.fileList)
        return require('./mesh-files.cjs').peer(
          mesh,
          s,
          this.targets().find((x) => x.key === key).user,
          packet,
        )
      if (packet.ack) {
        check(packet.ack === waiting)
        if (packet.retry && !rewind) {
          rewind = waiting
          retryAt = Date.now() + 5000
        }
        waiting = 0
        // Bound catch-up bursts on both ends.
        setTimeout(() => {
          if (!s.destroyed) s.pump()
        }, 100).unref?.()
        return
      }
      const event = packet.branch,
        d = event.data
      check(
        Number.isSafeInteger(packet.seq) &&
          packet.seq > 0 &&
          d.kind !== 'signal' &&
          !d.room.startsWith('dm:') &&
          h.proof.data.members[d.author] &&
          !h.proof.data.members[d.author].bot,
      )
      if (!h.db.event(h.scope, d.uid)) {
        // Every hop rechecks author, signature, role, audience and rate limits.
        try {
          h.post({ user: d.author }, event)
          this.imported++
        } catch (e) {
          if (
            /Slow mode|rate limit|Too many|Posting too quickly/i.test(e.message)
          )
            return s.destroy()
          // Edits can cross a different partition from the original. Move
          // ahead now and revisit when its dependency may have arrived.
          if (e.message === 'Original message unavailable')
            return send(s, { ack: packet.seq, retry: true })
          // A revoked or obsolete post must not block the rest of the backlog.
        }
      }
      send(s, { ack: packet.seq })
    }
    s.pump()
  }
  stop() {
    clearTimeout(this.waking)
    this.waking = null
    for (const s of this.peers.values()) s.destroy()
    this.peers.clear()
  }
}
module.exports = { Links, neighbors, open }
