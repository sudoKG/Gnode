// Read through a primary sequence, never a wall clock. Volunteer logs have
// separate sequences, so remember their event IDs until the primary catches up.
const { seal, open, check, verify, bytes } = require('./crypto.cjs')
const validId = (id) => typeof id === 'string' && /^[\w-]{24}$/.test(id)
class Reads {
  constructor(c) {
    this.c = c
    this.slot = 'reads:' + c.key
    this.pending = new Map()
    this.through = new Map()
    this.extra = new Set()
    this.remote = null
    this.initial = c.db.get(this.slot) || c.route.readMarks
    this.merge(this.initial)
  }
  // Only upgrade pre-feature local history once. Replaying the same log on
  // the next launch must preserve the unreads accumulated since then.
  restored() {
    if (!this.initial && !this.c.route.independent) {
      for (const [id, m] of this.pending) this.advance(id, m)
      this.pending.clear()
      this.save()
    }
    this.initial = null
  }
  snapshot() {
    return {
      through: [...this.through].sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      ),
      extra: [...this.extra].sort(),
    }
  }
  merge(v) {
    if (!v || !Array.isArray(v.through) || !Array.isArray(v.extra)) return
    for (const row of v.through) {
      if (!Array.isArray(row)) continue
      const [room, n] = row
      if (
        typeof room === 'string' &&
        room.length <= 800 &&
        Number.isSafeInteger(n) &&
        n > (this.through.get(room) || 0)
      )
        this.through.set(room, n)
    }
    for (const id of v.extra) if (validId(id)) this.extra.add(id)
    for (const [id, m] of this.pending)
      if (this.seen(id, m)) this.pending.delete(id)
  }
  seen(id, m) {
    return this.extra.has(id) || (m.seq && m.seq <= this.through.get(m.room))
  }
  add(msg, seq) {
    if (msg.author === this.c.me) return
    const item = { seq, room: msg.room, author: msg.author }
    if (!this.seen(msg.id, item)) this.pending.set(msg.id, item)
  }
  advance(id, m) {
    if (m.seq)
      this.through.set(m.room, Math.max(this.through.get(m.room) || 0, m.seq))
    else this.extra.add(id)
  }
  mark(room) {
    let changed = false
    for (const [id, m] of this.pending)
      if (m.room === room) {
        this.advance(id, m)
        this.pending.delete(id)
        changed = true
      }
    if (!changed) return
    this.save()
    this.sync()
    this.c.emit('read')
    this.c.emit('change')
  }
  save() {
    this.c.db.set(this.slot, this.snapshot())
    this.c.emit('readSaved')
  }
  connected(record) {
    this.enabled = record !== undefined
    if (!this.enabled) return
    this.remote = null
    this.published = ''
    this.receive(record)
  }
  receive(record) {
    if (!record) {
      this.remote = null
      this.published = ''
    }
    if (record) {
      if (record.data?.author !== this.c.me || record.data.kind !== 'readState')
        return
      const value = open(this.c.seed, this.c.key, record)
      this.remote = record.data.uid
      this.published = JSON.stringify(value)
      const before = JSON.stringify(this.snapshot())
      this.merge(value)
      if (before !== JSON.stringify(this.snapshot())) {
        this.save()
        this.c.emit('change')
      }
    }
    this.sync()
  }
  sync() {
    if (!this.enabled || this.timer || this.c.delegate || this.c.closed) return
    this.timer = setTimeout(async () => {
      this.timer = null
      const c = this.c
      if (c.closed || c.delegate || c.status !== 'Connected' || !this.enabled)
        return
      const state = this.snapshot()
      if (
        (!state.through.length && !state.extra.length) ||
        JSON.stringify(state) === this.published
      )
        return
      try {
        const record = seal(
          c.seed,
          c.key,
          '',
          'readState',
          this.remote,
          [c.me],
          state,
        )
        await c.request('readState', { record })
      } catch {
        /* Reconcile on the next read or reconnect. */
      }
    }, 300)
  }
}
// A primary keeps one opaque, self-addressed snapshot per member. A stale
// writer receives the current snapshot, merges, then retries without rollback.
function store(host, s, record) {
  const u = s.user,
    d = record?.data
  check(
    d?.network === host.key &&
      d.author === u &&
      d.kind === 'readState' &&
      validId(d.uid) &&
      d.boxes?.[u] &&
      Object.keys(d.boxes).length === 1 &&
      bytes(record).length <= 256 * 1024 &&
      verify(u, d, record.sig),
  )
  const slot = 'readState:' + host.key + ':' + u
  const old = host.db.get(slot)
  if ((old?.data.uid || '') !== d.ref)
    return host.send(s, { reads: old || null })
  host.db.set(slot, record)
  for (const other of host.clients)
    if (other.user === u) host.send(other, { reads: record })
}
function counts(clients, blocked = []) {
  const out = {}
  for (const c of clients.values()) {
    if (c.status === 'Denied') continue
    for (const m of c.reads?.pending.values() || []) {
      if (blocked.includes(m.author)) continue
      if (
        !m.room.startsWith('dm:') &&
        !c.meta?.channels.some((x) => x.id === m.room)
      )
        continue
      const key = m.room.startsWith('dm:') ? m.room : c.key + m.room
      out[key] = (out[key] || 0) + 1
    }
  }
  return out
}
// Capture the edge of the entire timeline, even when older messages from a
// different DM route are outside the visible page.
function edge(clients, key, room) {
  const last = {}
  for (const c of clients.values()) {
    if (c.key !== key && !room?.startsWith('dm:')) continue
    for (const [uid, m] of c.reads.pending)
      if (m.room === room) last[c.key] = uid
  }
  return last
}
function mark(clients, account, key, room, last) {
  if (!account || typeof room !== 'string' || !last) return
  const dm = room.startsWith('dm:')
  const relevant = [...clients.values()].filter(
    (c) => c.me === account && (dm || c.key === key),
  )
  // A late UI acknowledgement cannot consume messages that arrived after render.
  let changed = false
  for (const c of relevant) {
    const latest = [...c.reads.pending]
      .filter(([, m]) => m.room === room)
      .at(-1)?.[0]
    if (latest && last[c.key] === latest) {
      c.reads.mark(room)
      changed = true
    }
  }
  return changed
}
module.exports = { Reads, store, counts, mark, edge }
