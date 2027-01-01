const { check, token, encode, id, sign } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { Links, open } = require('./mesh-links.cjs')
const copies = require('./mesh-copies.cjs')
const gateway = require('./mesh-gateway.cjs')
const Delivery = require('./mesh-delivery.cjs')

const { score, pressure, cost, available } = require('./balance.cjs')
class Mesh {
  constructor(pool) {
    this.pool = pool
    this.c = pool.c
    this.slot = 'mesh:' + this.c.key
    this.config = pool.db.get(this.slot) || { use: false, slots: 0 }
    this.pendingSlot = 'meshWaiting:' + this.c.key
    this.waiting = pool.db.get(this.pendingSlot) || []
    this.delivery = new Delivery(this)
    this.links = new Links(this)
    this.calls = new (require('./mesh-calls.cjs'))(this)
    this.feeds = new Set()
    this.opening = new Set()
    this.attempts = new Map()
    this.failures = new Map()
    this.latency = new Map()
    this.history = this.received = this.repaired = this.delivered = 0
  }
  // Retain references to existing encrypted records, never duplicate bodies.
  track(item) {
    const d = item.event.data
    if (
      !this.online ||
      this.pool.proof.data.mesh.copies === 1 ||
      d.author !== this.c.me ||
      !require('./recent.cjs').publicChat(this.c.meta, d.room) ||
      d.expires ||
      item.time < Date.now() - 86400000
    )
      return
    this.waiting.push({
      uid: d.uid,
      hash: require('./mesh-host.cjs').digest(item.event),
      seq: item.seq,
      until: item.time + 86400000,
    })
    this.waiting = this.waiting.slice(-128)
    this.pool.db.set(this.pendingSlot, this.waiting)
    this.soon()
  }
  prune() {
    if (!this.waiting.length) return
    const target = this.c.home?.sharing?.mesh?.copies || 1
    const confirmed = new Map(this.health?.confirmed || [])
    const keep = this.waiting.filter(
      (x) =>
        x.until > Date.now() &&
        target > 1 &&
        !(
          confirmed.has(x.uid) &&
          confirmed.get(x.uid) === (x.hash || this.localHash(x.uid))
        ),
    )
    if (keep.length !== this.waiting.length) {
      this.waiting = keep
      this.pool.db.set(this.pendingSlot, keep)
      this.pool.notify()
    }
  }
  localHash(uid) {
    const event = this.c.db.event(this.c.scope, uid)?.item?.event
    return event && require('./mesh-host.cjs').digest(event)
  }
  async retry() {
    const c = this.c,
      stream = c.s
    if (
      !c.delegate ||
      !this.enabled ||
      !this.waiting.length ||
      !this.pool.active?.members[c.me]
    )
      return
    for (const { uid, until } of this.waiting) {
      if (c.closed || stream !== c.s || !this.enabled || !c.delegate) return
      if (until < Date.now()) continue
      const event = c.db.event(c.scope, uid)?.item?.event
      if (
        !event ||
        event.data.author !== c.me ||
        !require('./recent.cjs').publicChat(c.meta, event.data.room)
      )
        continue
      // A deleted message should never be republished during recovery.
      if (
        event.data.kind === 'message' &&
        (!c.messages.has(uid) || c.messages.get(uid)?.deleted)
      )
        continue
      try {
        await c.request('merge', { event })
      } catch (e) {
        if (e.message === 'Too many requests')
          await new Promise((resolve) => setTimeout(resolve, 600))
      }
    }
  }
  get enabled() {
    const p = this.pool,
      d = p.proof?.data
    return !!(
      !this.c.closed &&
      p.standard &&
      d?.mesh?.version === 1 &&
      d.expires > Date.now() &&
      d.members[this.c.me]
    )
  }
  get serving() {
    const p = this.pool
    return !!(
      this.enabled &&
      this.config.slots &&
      p.mine?.mesh === 1 &&
      p.listener?.proof &&
      !p.listener.stopping
    )
  }
  get online() {
    return this.enabled && this.c.status === 'Connected' && !this.c.delegate
  }
  get canUse() {
    return (
      (this.online ||
        (this.enabled && this.route?.inner && this.config.gateway)) &&
      this.config.use &&
      !this.pool.options &&
      this.c.me !== this.pool.proof.data.owner
    )
  }
  preferred(targets) {
    if (
      !this.enabled ||
      !this.config.gateway ||
      !this.config.use ||
      this.pool.options ||
      this.pool.proof.data.owner === this.c.me ||
      this.c.attempt > 1
    )
      return
    const hosts = this.pool.proof.data.hosts
    const eligible = hosts.filter(
      (h) =>
        h.mesh === 1 &&
        h.gateway === 1 &&
        h.user !== this.c.me &&
        !this.health?.rows.some((x) => x.key === h.key && !available(x)) &&
        targets.some((x) => x.host?.key === h.key) &&
        !(this.failures.get(h.key) > Date.now()),
    )
    const rank = (h) =>
      score(
        this.health?.rows.find((x) => x.key === h.key) || {
          key: h.key,
          slots: 1,
          load: 0,
        },
        this.c.me,
        this.latency.get(h.key),
      )
    const host = eligible.sort((a, b) => rank(a) - rank(b))[0]
    if (host) return { target: { gateway: host }, key: this.c.key }
  }
  dial(host) {
    const inner = gateway.stream(true, this.c.seed)
    this.connect(host, inner)
    return inner
  }
  downstream(packet) {
    gateway.downstream(this, packet)
  }
  configure({ use, slots, gateway: shared = false }) {
    check(
      typeof use === 'boolean' &&
        Number.isInteger(slots) &&
        slots >= 0 &&
        slots <= 64,
      'Choose up to 64 connections',
    )
    const changed = !!this.config.slots !== !!slots
    const start = shared === true && use && !this.config.gateway
    this.config = { use, slots, gateway: shared === true && use }
    if (this.route?.inner && !this.config.gateway) this.dropRoute()
    const preferred =
      start &&
      this.online &&
      !this.c.activeVoice &&
      this.preferred(this.pool.candidates())
    if (preferred) {
      this.pool.next = preferred
      this.c.s.destroy()
    }
    this.pool.db.set(this.slot, this.config)
    if (changed && this.pool.listener && this.online) {
      this.pool.synchronize().catch((e) => {
        this.pool.note = e.message
        this.pool.notify()
      })
    }
    this.refresh()
    this.pool.notify()
  }
  report() {
    const active = this.route?.ready && this.route.key === this.health?.route
    return {
      ...this.config,
      standard: this.pool.standard,
      admin:
        !!this.c.delegate &&
        this.c.status === 'Connected' &&
        require('./mesh-grants.cjs').authorized(
          this.pool.proof?.data,
          this.c.me,
        ),
      extended: !!this.pool.proof?.extension,
      expires: this.pool.proof?.data.expires,
      targets:
        this.c.delegate && this.pool.proof?.data.mesh?.delegation
          ? Object.entries(this.pool.proof.data.members)
              .filter(
                ([u, x]) =>
                  u !== this.pool.proof.data.owner &&
                  x.role !== 'admin' &&
                  !x.bot,
              )
              .map(([u]) => u)
          : [],
      serving: this.serving,
      rows: this.health?.rows || [],
      latest: this.health?.latest || 0,
      via: active ? this.route.user : null,
      ping: active ? this.latency.get(this.route.key) : undefined,
      awaiting: this.waiting.length,
      shared: !!(active && this.route.inner),
      reserve: this.calls.backup?.ready
        ? this.calls.backup.entry.host.user
        : null,
      migrating: !!this.c.migrating,
      migrations: this.calls.migrations,
      routedMedia: this.route?.mediaPeers?.size || 0,
      forwardedMedia: this.calls.forwarded,
      history: this.history,
      received: this.received,
      repaired: this.repaired,
      fileReads: this.fileReads || 0,
      fileCopies: this.fileCopies || 0,
      delivered: this.delivered,
      links: [...this.links.peers.keys()],
      imported: this.links.imported,
      load: this.feeds.size,
      sent: this.pool.listener?.traffic.tx || 0,
      used: this.pool.budget.used,
      paused: this.pool.budget.held,
      limits: this.pool.budget.config,
    }
  }
  refresh() {
    const h = this.pool.listener
    if (h)
      for (const s of h.clients) {
        const u = s.reservedUser
        if (!u || !s.reserved) continue
        if (
          !this.serving ||
          !h.m.members[u] ||
          h.m.members[u].until > Date.now() ||
          (h.m.locks?.[u] && !h.m.locks[u].includes(s.device)) ||
          !h.allowed(u, s.reserved)
        )
          s.destroy()
      }
    if (!this.enabled) {
      this.calls.clear()
      clearInterval(this.timer)
      this.timer = null
      this.health = null
      this.dropRoute()
      this.stopServing()
      if (!this.c.home?.sharing?.mesh) this.prune()
      return
    }
    if (!this.timer) {
      this.timer = setInterval(() => this.tick(), 4000)
      this.timer.unref?.()
    }
    if (!this.serving) this.stopServing()
    else
      for (const s of this.feeds) {
        const d = this.pool.proof.data
        if (
          !d.members[s.feed] ||
          (d.locks?.[s.feed] && !d.locks[s.feed].includes(s.device)) ||
          this.feeds.size > this.config.slots
        ) {
          this.feeds.delete(s)
          s.destroy()
        }
      }
    if (
      !this.canUse ||
      !this.pool.proof.data.hosts.some(
        (h) => h.mesh === 1 && h.key === this.route?.key,
      )
    )
      this.dropRoute()
    this.soon()
  }
  soon() {
    if (!this.enabled || this.scheduled) return
    this.scheduled = setTimeout(() => {
      this.scheduled = null
      this.tick()
    }, 180)
    this.scheduled.unref?.()
  }
  tick() {
    if (!this.enabled) return this.refresh()
    this.calls.tick()
    if (
      this.extra &&
      !this.pool.proof.data.hosts.some(
        (h) => h.mesh === 1 && h.key === this.extra.key,
      )
    )
      this.closeExtra()
    if (this.serving) this.links.tick()
    if (this.route?.ready && Date.now() - this.route.last > 13500)
      this.dropRoute(true)
    // Roster changes and timer ticks may coincide. Coalesce keepalives
    // independently of status updates so a valid route survives both.
    if (this.route?.ready && !(this.route.beat > Date.now() - 2000)) {
      this.route.beat = Date.now()
      send(this.route.s, { beat: 1 })
    }
    const idle =
      !this.serving &&
      !this.route &&
      !this.waiting.length &&
      !this.c.activeVoice &&
      !this.c.migrating
    const pause =
      this.c.powerMode === 'save'
        ? 32000
        : this.c.powerMode === 'idle'
          ? 12000
          : 0
    if (
      this.online &&
      !this.polling &&
      !(idle && pause && this.lastPoll > Date.now() - pause)
    ) {
      this.lastPoll = Date.now()
      this.poll()
    }
  }
  async poll() {
    const p = this.pool,
      c = this.c,
      stream = c.s,
      grant = p.proof.data.version
    this.polling = stream
    const offset = (this.offset || 0) % Math.max(this.waiting.length, 1)
    this.offset = offset + 16
    try {
      const health = await c.request('mesh', {
        version: 1,
        grant,
        waiting: this.waiting.slice(offset, offset + 16).map((x) => x.uid),
        route: this.canUse && this.route?.ready ? this.route.key : undefined,
        offer: this.serving
          ? {
              load: this.feeds.size,
              slots: this.config.slots,
              pressure: pressure(p, this.feeds),
              files: !!p.options.cacheFiles,
              links: [...this.links.peers.keys()],
              copies: copies.report(this, grant),
              ack: p.options.cursors[c.key] || 0,
              delivered: this.delivered,
            }
          : undefined,
      })
      if (!this.online || c.s !== stream || p.proof.data.version !== grant)
        return
      check(Array.isArray(health.rows) && health.rows.length <= 32)
      const hosts = p.proof.data.hosts
      const rows = health.rows.filter((row) =>
        hosts.some(
          (h) => h.key === row.key && h.user === row.user && h.mesh === 1,
        ),
      )
      const changed = JSON.stringify(this.health) !== JSON.stringify(health)
      this.health = { ...health, rows }
      if (this.serving && health.verifyIds?.length) {
        let restored = 0
        for (const uid of health.verifyIds.slice(0, 16)) {
          if (!this.serving || stream !== c.s || !this.online) return
          if (!p.db.event(p.copy, uid)) {
            if (
              restored >= 2 ||
              p.budget.held ||
              this.restoreAfter > Date.now()
            )
              continue
            const item = await c
              .request('meshRestore', { uid })
              .catch(() => null)
            if (!this.serving || stream !== c.s || !this.online) return
            if (!item || item.event.data.uid !== uid) {
              this.restoreAfter = Date.now() + 15000
              continue
            }
            p.receive(item, null, true)
            restored++
          }
          copies.queue(this, uid)
        }
        if (this.confirm?.size) this.soon()
      }
      this.prune()
      if (this.route?.ready && !rows.some((x) => x.key === this.route.key))
        this.dropRoute(true)
      if (this.canUse && (!this.route || this.route.ready)) {
        // When capacity returns, upgrade a delivery feed once, at an idle
        // point. A failed gateway falls back immediately and cools down.
        if (
          this.config.gateway &&
          !this.route?.inner &&
          !c.activeVoice &&
          !c.sending &&
          !c.calls.size &&
          !p.next &&
          !c.s.destroying &&
          !c.s.destroyed &&
          rows.some(available)
        ) {
          const choice = this.preferred(p.candidates())
          if (
            choice &&
            rows.some((row) => row.key === choice.target.gateway.key)
          ) {
            p.next = choice
            return c.s.destroy()
          }
        }
        const rank = (x) => score(x, c.me, this.latency.get(x.key))
        const best = rows
          .filter(
            (x) =>
              available(x) &&
              x.user !== c.me &&
              !(this.failures.get(x.key) > Date.now()),
          )
          .sort((a, b) => rank(a) - rank(b))[0]
        const current = rows.find((x) => x.key === this.route?.key)
        // Do not move steady sessions for minor score changes. Compare the
        // projected occupancy after moving, to avoid flapping on small hosts.
        if (
          current &&
          !this.route.inner &&
          best &&
          current.key !== best.key &&
          Date.now() - this.route.started > 30000 &&
          !c.activeVoice &&
          !c.migrating &&
          !c.sending &&
          !this.fileJobs?.size &&
          cost(current) >= 0.85 &&
          cost(best, 1) + 0.35 < cost(current)
        )
          this.dropRoute()
        if (best && !this.route)
          this.connect(hosts.find((x) => x.key === best.key))
      }
      if (changed || this.serving) p.notify()
    } catch {
      if (stream === c.s) {
        this.health = null
        this.dropRoute(true)
      }
    } finally {
      if (this.polling === stream) this.polling = null
    }
  }
  fileSource() {
    if (
      !this.canUse ||
      !this.route?.ready ||
      this.fileRetry > Date.now() ||
      this.c.powerMode === 'save'
    )
      return
    const rows = this.health?.rows || []
    if (this.extra && !rows.some((x) => x.key === this.extra.key && x.files))
      this.closeExtra()
    if (!this.extra) {
      const candidates = rows.filter(
        (x) =>
          x.key !== this.route.key &&
          x.files &&
          available(x) &&
          x.user !== this.c.me &&
          !(this.failures.get(x.key) > Date.now()),
      )
      const best = candidates.sort(
        (a, b) =>
          score(a, this.c.me, this.latency.get(a.key)) -
          score(b, this.c.me, this.latency.get(b.key)),
      )[0]
      const host =
        best &&
        this.pool.proof.data.hosts.find(
          (h) => h.key === best.key && h.mesh === 1,
        )
      if (!host) return
      this.connect(host, null, true)
    }
    clearTimeout(this.fileIdle)
    this.fileIdle = setTimeout(() => this.closeExtra(), 12000)
    this.fileIdle.unref?.()
    return this.extra
  }
  closeExtra() {
    clearTimeout(this.fileIdle)
    const old = this.extra
    this.extra = null
    old?.s?.destroy()
  }
  connect(host, inner, extra = false) {
    const field = extra ? 'extra' : 'route'
    const c = this.c,
      r = (this[field] = { key: host.key, user: host.user, inner })
    const start = Date.now()
    const failed = () => {
      if (this[field] === r) {
        if (extra) {
          this.extra = null
          this.fileRetry = Date.now() + 15000
        } else this.dropRoute(true)
      }
    }
    inner?.once('close', failed)
    open(this, host, false, (s, ready) => {
      check(this[field] === r && this.canUse)
      send(s, {
        op: 'hello',
        rid: token(),
        network: c.key,
        meshFeed: 1,
        callRoute: extra ? 0 : 1,
        fileOnly: extra ? 1 : undefined,
        gateway: inner ? 1 : undefined,
        device: c.deviceSeed ? id(c.deviceSeed) : undefined,
      })
      let challenged = false
      s.meshChannel = (packet, size) => {
        check(this[field] === r && this.canUse)
        const q = packet.deviceChallenge
        if (q && c.deviceSeed && !challenged && !r.ready) {
          check(
            q.type === 'gnode-device-v1' &&
              q.network === c.key &&
              q.user === c.me &&
              q.device === id(c.deviceSeed) &&
              /^[\w-]{24}$/.test(q.nonce) &&
              Object.keys(q).length === 5,
          )
          challenged = true
          send(s, {
            op: 'deviceProof',
            rid: token(),
            signature: sign(c.deviceSeed, q),
          })
          return
        }
        r.last = Date.now()
        if (!r.ready) {
          check(packet.feed === 1)
          r.files = packet.files === 1
          if (inner) {
            check(packet.gateway === 1)
            gateway.bind(inner, (tunnel) => send(s, { tunnel }))
          }
          ready()
          r.ready = true
          r.started = r.last
          this.latency.set(host.key, r.last - start)
          this.soon()
          return
        }
        if (packet.fileResult)
          return require('./mesh-files.cjs').result(this, s, packet)
        if (extra) return
        if (packet.beat === 1) {
          if (
            Array.isArray(packet.mediaPeers) &&
            packet.mediaPeers.length <= 64
          ) {
            r.mediaPeers = new Set(packet.mediaPeers)
            s.mediaReady = true
          }
          return
        }
        if (typeof packet.media === 'string') return c.media.receive(packet)
        if (inner && packet.tunnel) return gateway.input(inner, packet.tunnel)
        // The feed only carries this member's encrypted channel traffic.
        const d = packet.event?.data
        check(
          d?.network === c.key && d.boxes?.[c.me] && !d.room.startsWith('dm:'),
        )
        this.delivery.body(packet.event, size)
      }
    })
      .then((s) => {
        if (!s || s.destroyed) return failed()
        if (this[field] !== r) return s.destroy()
        r.s = s
        s.once('close', failed)
      })
      .catch(failed)
  }
  dropRoute(failure = false) {
    this.closeExtra()
    const r = this.route
    if (!r) return
    this.route = null
    if (failure) this.failures.set(r.key, Date.now() + 18000)
    r.inner?.destroy()
    r.s?.destroy()
    this.soon()
    this.pool.notify()
  }
  subscribe(s, hello) {
    const user = encode(s.remotePublicKey)
    check(
      this.serving &&
        this.online &&
        hello.meshFeed === 1 &&
        hello.network === this.c.key &&
        this.pool.proof.data.members[user] &&
        this.feeds.size < this.config.slots &&
        pressure(this.pool, this.feeds) < 4,
      'Mesh host unavailable',
    )
    s.fileOnly = hello.fileOnly === 1
    s.feed = user
    s.callRoute = hello.callRoute === 1 && !s.webMember
    this.feeds.add(s)
    s.once('close', () => {
      this.feeds.delete(s)
      this.soon()
    })
    if (hello.gateway === 1) {
      check(this.pool.mine.gateway === 1)
      gateway.attach(this, s)
    }
    s.meshChannel = (r) => {
      if (r.fileGet)
        return require('./mesh-files.cjs').serve(this, s, r.fileGet)
      if (typeof r.media === 'string' && s.callRoute && this.feeds.has(s))
        return this.calls.forward(s, r)
      if (
        s.forwardBytes &&
        r.tunnel &&
        this.feeds.has(s) &&
        this.serving &&
        this.online
      )
        return s.forwardBytes(r.tunnel)
      check(r.beat === 1 && this.feeds.has(s) && this.serving && this.online)
      if (s.lastBeat > Date.now() - 500) return
      s.lastBeat = Date.now()
      send(s, { beat: 1, mediaPeers: this.calls.peers(s).map((p) => p.feed) })
    }
    send(s, { feed: 1, files: 1, gateway: s.forwardBytes ? 1 : undefined })
    this.soon()
  }
  forward(item) {
    if (!this.serving || !this.online) return
    if (require('./recent.cjs').publicChat(this.c.meta, item.event.data.room)) {
      copies.queue(this, item.event.data.uid)
      this.soon()
    }
    if (!this.feeds.size) return
    const { event } = item,
      d = event.data
    if (d.room.startsWith('dm:')) return
    for (const s of this.feeds)
      if (
        !s.fileOnly &&
        !s.destroyed &&
        d.boxes[s.feed] &&
        this.pool.listener.allowed(s.feed, d.room)
      ) {
        send(s, { event })
        this.delivered++
      }
  }
  peer(s, r) {
    check(this.serving && r.version === 1 && r.network === this.c.key)
    s.files = r.files === 1
    this.links.attach(s, false)
  }
  stopServing() {
    this.links.stop()
    for (const s of this.feeds) s.destroy()
    this.feeds.clear()
  }
  forgetHost() {
    this.stopServing()
    this.config = { ...this.config, slots: 0 }
    this.pool.db.set(this.slot, this.config)
  }
  disconnect() {
    this.calls.clear()
    this.health = null
    this.delivery.clear()
    this.dropRoute()
    for (const s of this.feeds) s.destroy()
    this.feeds.clear()
    if (this.c.closed) {
      clearTimeout(this.scheduled)
      clearInterval(this.timer)
      this.timer = this.scheduled = null
      for (const s of this.opening) s.destroy()
      this.stopServing()
    }
  }
}
module.exports = { Mesh, score }
