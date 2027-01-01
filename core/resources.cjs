const { check, bytes } = require('./crypto.cjs')
const MiB = 1048576
function settings(r = {}) {
  const out = {}
  for (const [k, max] of Object.entries({
    start: 23,
    end: 23,
    battery: 95,
    storage: 1048576,
    daily: 1048576,
  })) {
    const n = Number(r[k] ?? 0)
    check(
      Number.isSafeInteger(n) && n >= 0 && n <= max,
      'Invalid hosting limit',
    )
    out[k] = n
  }
  return out
}
function hold(cfg, usage, now = new Date()) {
  const { start, end, battery, storage, daily } = cfg
  const hr = now.getHours()
  if (
    start !== end &&
    !(start < end ? hr >= start && hr < end : hr >= start || hr < end)
  )
    return 'Outside hosting hours'
  if (battery && (!Number.isFinite(usage.battery) || usage.battery < battery))
    return 'Battery below limit or unavailable'
  if (storage && usage.storage >= storage * MiB)
    return 'Replica storage limit reached'
  if (daily && usage.used >= daily * MiB) return 'Daily transfer limit reached'
  return ''
}
class Budget {
  constructor(pool) {
    this.pool = pool
    this.slot = 'limits:' + pool.c.key
    this.config = settings(pool.db.get(this.slot))
    this.key = 'traffic:' + pool.c.key
    const today = pool.db.get(this.key)
    this.day = new Date().toDateString()
    this.used = today?.day === this.day ? today.used : 0
  }
  tick() {
    if (!this.pool.options || this.pool.c.closed) return
    if (!this.timer) this.timer = setInterval(() => this.tick(), 30000)
    this.timer?.unref?.()
    if (this.day !== new Date().toDateString()) {
      this.day = new Date().toDateString()
      this.used = 0
    }
    this.persist()
    const why = hold(this.config, {
      ...this,
      storage: this.config.storage ? this.storage + (this.needed || 0) : 0,
    })
    if (why) {
      this.pause(why)
      return
    }
    if (this.held) {
      this.held = ''
      this.pool
        .resume()
        .then(() => this.pool.synchronize())
        .catch(() => {})
    }
  }
  persist() {
    if (this.dirty) {
      this.pool.db.set(this.key, { day: this.day, used: this.used })
      this.dirty = false
    }
  }
  close() {
    clearInterval(this.timer)
    this.timer = null
    this.persist()
  }
  pause(why) {
    this.held = why
    const p = this.pool,
      h = p.listener
    if (!h) return
    p.listener = null
    p.options.synced = false
    p.save()
    h.stop().catch(() => {})
    // Reconnect without requesting copies or advertising a ready replica.
    p.c.s?.destroy()
  }
  get storage() {
    return (this.size ??=
      (this.pool.db.size?.(this.pool.copy) || 0) +
      (this.pool.options?.cacheFiles
        ? Object.values(require('./parts.cjs').prune(this.pool.c)).reduce(
            (sum, x) => sum + (x.size || 0),
            0,
          )
        : 0))
  }
  allow(amount, replica = 0) {
    if (this.held) return false
    this.used += amount
    this.dirty = true
    const why = hold(this.config, {
      battery: this.battery,
      storage: this.config.storage ? this.storage + replica : 0,
      used: this.used,
    })
    if (why) {
      this.needed = replica
      this.pause(why)
      return false
    }
    return true
  }
}
function inspect(c, h, args = {}) {
  check(c && !c.route.independent, 'Select a Network')
  const db = c.db,
    p = c.pool,
    b = p.budget
  if (args.meshAction) return c.request('meshAdmin', args.meshAction)
  if (args.mesh) p.mesh.configure(args.mesh)
  if (args.limits) {
    b.config = settings(args.limits)
    db.set(b.slot, b.config)
    b.tick()
  }
  const size = (scope) => db.size?.(scope) || 0
  const files = []
  for (const m of c.messages.values()) {
    if (m.file?.url && !m.room.startsWith('dm:'))
      files.push({
        id: m.id,
        name: m.file.name || 'Attachment',
        size: Math.floor(m.file.url.length * 0.75),
        time: m.time,
      })
  }
  if (args.clear?.length) {
    check(
      Array.isArray(args.clear) && args.clear.length <= 100,
      'Select up to 100 items',
    )
    const ids = new Set(files.map((x) => x.id))
    check(
      args.clear.every((uid) => ids.has(uid)),
      'Media list changed. Refresh first.',
    )
    for (const uid of args.clear) {
      db.remove(c.scope, uid)
      c.messages.delete(uid)
      c.reads.pending.delete(uid)
    }
    db.set('primaryCursor:' + c.key, c.after)
    c.emit('change')
    return inspect(c, h)
  }
  const host = h || p.listener
  return {
    limits: b.config,
    reason: b.held,
    battery: b.battery,
    used: b.used,
    connection: c.connectedAt,
    via: c.via,
    hostSince: host?.startedAt,
    hostTraffic: host ? { tx: host.traffic.tx, rx: host.traffic.rx } : null,
    active: host?.clients.size,
    rx: c.traffic?.rx || 0,
    tx: c.traffic?.tx || 0,
    cache: size(c.scope),
    primary: size('host:' + c.key),
    storage: size(p.copy),
    unsent: c.pending.length,
    replicated: p.options?.lastSync,
    count: files.length,
    files: files.sort((a, b) => b.size - a.size).slice(0, 100),
  }
}
module.exports = { Budget, settings, hold, inspect }
