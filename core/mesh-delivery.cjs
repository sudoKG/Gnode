const { check, bytes } = require('./crypto.cjs')
const { digest } = require('./mesh-digest.cjs')

// Order comes exclusively from the authenticated primary stream. Data can
// arrive first on either connection. A missing body must never advance the
// durable cursor past a gap, even when another host takes over mid-transfer.
class Delivery {
  constructor(mesh) {
    this.mesh = mesh
    this.clear()
  }
  clear() {
    clearTimeout(this.timer)
    this.resume = null
    this.pending = []
    this.early = new Map()
    this.size = 0
    this.queued = 0
    this.repairing = false
  }
  enqueue(packet, stream) {
    const { meshTicket: t, item } = packet
    if (t)
      check(
        Number.isSafeInteger(t.seq) &&
          t.seq > 0 &&
          typeof t.hash === 'string' &&
          typeof t.uid === 'string',
      )
    const cost = item ? bytes(item).length : 160
    this.pending.push({
      t,
      item,
      cost,
      replayed: packet.replayed,
      due: Date.now() + (packet.replayed ? 6000 : 1800),
    })
    this.queued += cost
    if (this.pending.length > 512 || this.queued > 24 * 1048576)
      return stream.destroy()
    this.drain()
  }
  body(event, cost) {
    const hash = digest(event)
    if (this.early.has(hash)) return
    this.early.set(hash, { event, cost })
    this.size += cost
    while (this.size > 16 * 1048576 || this.early.size > 256)
      this.drop(this.early.keys().next().value)
    this.drain()
  }
  drop(hash) {
    this.size -= this.early.get(hash).cost
    this.early.delete(hash)
  }
  drain() {
    const c = this.mesh.c
    while (this.pending.length) {
      const head = this.pending[0],
        { t } = head
      let item = head.item
      if (t && !item) {
        const copy = this.early.get(t.hash)
        if (!copy) {
          if (!this.timer && !this.repairing)
            this.timer = setTimeout(
              () => this.repair(head),
              Math.max(250, head.due - Date.now()),
            )
          return
        }
        this.drop(t.hash)
        const { seq, time, mentionGrants, shareText } = t
        item = { event: copy.event, seq, time, mentionGrants, shareText }
        this.mesh.received++
        if (head.replayed) this.mesh.history++
      }
      clearTimeout(this.timer)
      this.timer = null
      this.pending.shift()
      this.queued -= head.cost
      try {
        c.receiveItem(item, null, c.key)
      } catch {
        c.s?.destroy()
        return
      }
    }
    const resume = this.resume
    this.resume = null
    resume?.()
  }
  async repair(head) {
    const c = this.mesh.c,
      s = c.s
    this.timer = null
    this.repairing = true
    if (head.replayed) return this.mesh.dropRoute(true)
    if (!this.mesh.route?.inner) this.mesh.dropRoute(true)
    try {
      const item = await c.request('meshRepair', { uid: head.t.uid })
      if (this.pending[0] !== head) return
      if (
        !item ||
        item.seq !== head.t.seq ||
        digest(item.event) !== head.t.hash
      )
        return s.destroy()
      this.mesh.repaired++
      head.item = item
    } catch {
      s.destroy()
    } finally {
      if (c.s === s && !s.destroyed && !s.destroying) {
        this.repairing = false
        this.drain()
      }
    }
  }
}
module.exports = Delivery
