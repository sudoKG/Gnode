const { score, available } = require('../core/balance.cjs')
// A browser joins only as a recipient. It reuses the same sealed WebRTC
// introduction as a standby login, with its own per-tab opt-in.
const { check, token } = require('../core/crypto.cjs')
const Delivery = require('../core/mesh-delivery.cjs')
function send(s, packet) {
  s.write(Buffer.from(JSON.stringify(packet)))
}
class BrowserMesh {
  constructor(pool) {
    this.pool = pool
    this.c = pool.c
    this.delivery = new Delivery(this)
    this.failures = new Map()
    this.received = this.repaired = this.history = 0
    this.use = false
  }
  get eligible() {
    const d = this.pool.proof?.data
    return !!(
      d?.webMembers &&
      d.mesh?.version === 1 &&
      d.expires > Date.now() &&
      d.members[this.c.me] &&
      d.owner !== this.c.me &&
      !this.c.delegate &&
      !this.c.closed &&
      this.c.status === 'Connected'
    )
  }
  report() {
    return {
      eligible: this.eligible,
      use: this.use,
      via: this.route?.active ? this.route.host.user : null,
      received: this.received,
    }
  }
  configure(enabled) {
    check(
      !enabled || this.eligible,
      'Connect to a web-enabled Mesh Network first',
    )
    this.use = enabled === true
    this.refresh()
    this.c.emit('change')
  }
  refresh() {
    if (!this.eligible || !this.use) {
      if (this.route && this.c.status === 'Connected' && !this.c.delegate)
        this.c.request('mesh', { version: 1 }).catch(() => {})
      clearInterval(this.timer)
      this.timer = null
      this.dropRoute()
      return
    }
    if (this.route && !this.valid(this.route.host)) this.dropRoute()
    if (!this.timer) {
      this.timer = setInterval(() => this.poll(), 4000)
      this.timer.unref?.()
      this.poll()
    }
  }
  valid(host) {
    return (
      this.eligible &&
      this.use &&
      this.pool.proof.data.hosts.some(
        (x) =>
          x.key === host.key &&
          x.user === host.user &&
          x.publicDht &&
          x.mesh === 1 &&
          x.webFeed === 1,
      )
    )
  }
  async poll() {
    if (!this.use || !this.eligible) return this.refresh()
    if (this.busy) return
    const c = this.c,
      stream = c.s,
      p = this.pool.proof.data
    this.busy = stream
    try {
      const route = this.route
      if (route?.ready) {
        if (Date.now() - route.last > 16000) return this.dropRoute(true)
        send(route.s, { beat: 1 })
      }
      const status = await c.request('mesh', {
        version: 1,
        grant: p.version,
        route: route?.ready ? route.host.key : undefined,
      })
      if (
        stream !== c.s ||
        !this.eligible ||
        !this.use ||
        this.route !== route ||
        this.pool.proof?.data.version !== p.version
      )
        return
      if (route?.ready) {
        if (status.route !== route.host.key) return this.dropRoute(true)
        route.active = true
        c.emit('change')
      } else if (!route) {
        for (const row of status.rows.sort(
          (a, b) => score(a, c.me) - score(b, c.me),
        )) {
          const host = p.hosts.find(
            (x) => x.key === row.key && x.user === row.user,
          )
          if (
            !host ||
            !available(row) ||
            !this.valid(host) ||
            this.failures.get(host.key) > Date.now()
          )
            continue
          this.connect(host).catch(() => {
            if (this.route?.host === host) this.dropRoute(true)
          })
          break
        }
      }
    } catch {
      if (stream === c.s) this.dropRoute(true)
    } finally {
      if (this.busy === stream) this.busy = null
    }
  }
  async connect(host) {
    const route = (this.route = { host })
    const c = this.c,
      s = await c.dial({
        key: host.key,
        target: { web: true, quick: true, network: c.key },
      })
    if (this.route !== route || !this.valid(host)) return s.destroy()
    route.s = s
    const fail = () => {
      if (this.route === route) this.dropRoute(true)
    }
    s.once('close', fail)
    s.on('error', fail)
    route.timeout = setTimeout(fail, 27000)
    s.on('connect', () => {
      if (!this.valid(host)) return fail()
      send(s, { op: 'hello', network: c.key, meshFeed: 1, rid: token() })
    })
    s.on('data', (buf) => {
      try {
        check(this.route === route && this.valid(host))
        const packet = JSON.parse(buf.toString())
        route.last = Date.now()
        if (!route.ready) {
          check(packet.feed === 1)
          clearTimeout(route.timeout)
          route.ready = true
          this.poll()
          return
        }
        if (packet.beat === 1) return
        const d = packet.event?.data
        check(
          d?.network === c.key && d.boxes?.[c.me] && !d.room.startsWith('dm:'),
        )
        this.delivery.body(packet.event, buf.length)
      } catch {
        fail()
      }
    })
  }
  dropRoute(failed = false) {
    const route = this.route
    if (!route) return
    this.route = null
    if (failed) this.failures.set(route.host.key, Date.now() + 30000)
    clearTimeout(route.timeout)
    route.s?.destroy()
    this.c.emit('change')
  }
  disconnect() {
    clearInterval(this.timer)
    this.timer = null
    this.delivery.clear()
    this.dropRoute()
  }
}
module.exports = BrowserMesh
