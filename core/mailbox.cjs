// A store-and-forward courier must already have separately approved links to
// both accounts. The courier never gets a message key or a delivery signing key.
const { bytes, check, verify, open, sign, id } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const DAY = 86400000
function envelope(d, to, time) {
  return {
    kind: 'gnode-courier-v1',
    key: d.network,
    uid: d.uid,
    to,
    time,
    expires: time + DAY,
  }
}
class Mailbox {
  constructor(f) {
    this.f = f
    this.me = id(f.identity.seed)
    this.db = f.db
    this.options = this.db.get('courierOptions') || { host: false, via: '' }
    this.rows = this.db.get('courierQueue') || []
    this.clean()
  }
  clean() {
    const rows = this.rows.filter(
      (r) => r.until > Date.now() && this.options.host,
    )
    if (rows.length !== this.rows.length) {
      this.rows = rows
      this.save()
    }
    clearTimeout(this.expiry)
    if (rows.length)
      this.expiry = setTimeout(
        () => this.clean(),
        Math.max(10, Math.min(...rows.map((x) => x.until)) - Date.now() + 5),
      )
    this.expiry?.unref?.()
  }
  save() {
    this.db.set('courierQueue', this.rows)
  }
  contact(user) {
    const c = this.f.friend(user)
    if (c?.trusted && !this.f.blocked(c.contact) && this.f.permitted) return c
  }
  get state() {
    return {
      ...this.options,
      count: this.rows.length,
      contacts: [...this.f.channels.values()]
        .filter((c) => c.user && this.contact(c.user))
        .map((c) => ({
          user: c.user,
          name: c.meta.members[c.user].name,
          ready: [...c.peers].some((s) => s.courier),
        })),
    }
  }
  configure({ host, via }) {
    check(
      typeof host === 'boolean' && (!via || this.contact(via)),
      'Choose a trusted direct friend',
    )
    this.options = { host, via: via || '' }
    this.db.set('courierOptions', this.options)
    this.clean()
    for (const c of this.f.channels.values())
      if (c.user)
        for (const s of c.peers) if (!s.same && s.mailCap) this.sync(c, s)
    this.f.changed()
  }
  sync(c, s) {
    if (!s.mailCap || s.same || !this.contact(c.user)) return
    send(s, {
      mail: { offer: this.options.host, collect: this.options.via === c.user },
    })
    if (s.collect && this.options.host) this.deliver(c, s)
    if (s.courier && this.options.via === c.user)
      for (const p of this.f.channels.values()) this.submit(p, s)
  }
  submit(c, s) {
    const via = this.contact(this.options.via)
    if (
      !via ||
      !c.user ||
      via === c ||
      this.contact(c.user) !== c ||
      c.status === 'Connected'
    )
      return
    const socket = s || [...via.peers].find((x) => x.courier && !x.same)
    if (!socket?.courier) return
    for (const { event } of c.pending) {
      if (
        event.data.kind !== 'message' ||
        event.data.author !== this.me ||
        event.data.body.length > 58000
      )
        continue
      const time = c.messages.get(event.data.uid)?.time
      if (!time || time + DAY <= Date.now()) continue
      const proof = sign(c.seed, envelope(event.data, c.user, time))
      send(socket, { mail: { store: { event, time, to: c.user, proof } } })
    }
  }
  deliver(c, s, rows = this.rows) {
    if (!s.collect || !this.options.host || !this.contact(c.user)) return
    for (const row of rows)
      if (row.to === c.user && row.until > Date.now() && this.contact(row.from))
        send(s, { mail: { delivery: row } })
  }
  receive(c, s, r) {
    if (
      !s.mailCap ||
      s.same ||
      !this.contact(c.user) ||
      bytes(r).length > 65536
    )
      return
    if (typeof r.offer === 'boolean') {
      s.courier = r.offer
      s.collect = r.collect === true
      if (s.collect) this.deliver(c, s)
      if (s.courier && this.options.via === c.user)
        for (const p of this.f.channels.values()) this.submit(p, s)
      this.f.changed()
      return
    }
    if (r.store && this.options.host) {
      const { event, time, to, proof } = r.store,
        d = event?.data,
        from = c.user,
        target = this.contact(to)
      if (
        !target ||
        to === from ||
        !Number.isSafeInteger(time) ||
        time > Date.now() + 60000 ||
        time + DAY <= Date.now() ||
        d?.author !== from ||
        d.kind !== 'message' ||
        d.room !== 'dm:' + [from, to].sort().join(',') ||
        !d.boxes?.[to] ||
        !verify(from, d, event.sig) ||
        !verify(from, envelope(d, to, time), proof)
      )
        return
      if (
        this.rows.length >= 64 ||
        this.rows.some(
          (x) => (x.event?.data.uid ?? x.receipt?.data.uid) === d.uid,
        ) ||
        this.rows.filter((x) => x.from === from).length >= 12
      )
        return
      const newRow = {
        proof,
        event,
        from,
        time,
        to,
        until: Math.min(time + DAY, Date.now() + DAY),
      }
      this.rows.push(newRow)
      this.save()
      this.clean()
      for (const p of target.peers)
        if (!p.same && p.collect) this.deliver(target, p, [newRow])
      return
    }
    if (r.delivery && this.options.via === c.user) {
      const { event, from, time, to, until, receipt, proof } = r.delivery
      const target = this.contact(from)
      if (
        !target ||
        to !== this.me ||
        !Number.isSafeInteger(until) ||
        until <= Date.now()
      )
        return
      if (receipt) {
        const { data, sig } = receipt
        if (
          data.kind !== 'gnode-delivered-v1' ||
          data.key !== target.key ||
          data.to !== this.me ||
          !verify(from, data, sig)
        )
          return
        const old = target.pending.length
        target.pending = target.pending.filter(
          (x) => x.event.data.uid !== data.uid,
        )
        if (target.pending.length !== old) {
          target.savePending()
          target.emit('change')
          for (const p of target.peers) if (p.same) target.pump(p)
        }
        send(s, { mail: { clear: data.uid } })
        return
      }
      const d = event?.data
      if (
        !Number.isSafeInteger(time) ||
        time > Date.now() + 60000 ||
        time + DAY <= Date.now() ||
        d?.author !== from ||
        d.kind !== 'message' ||
        d.room !== target.room ||
        d.network !== target.key ||
        !/^[\w-]{24}$/.test(d.uid) ||
        Object.keys(d.boxes).length !== 2 ||
        !d.boxes[from] ||
        until > time + DAY ||
        !verify(from, envelope(d, to, time), proof)
      )
        return
      open(target.seed, target.key, event)
      target.append({ event, time })
      target.emit('change')
      const data = {
        kind: 'gnode-delivered-v1',
        uid: d.uid,
        key: target.key,
        to: from,
      }
      send(s, { mail: { receipt: { data, sig: sign(target.seed, data) } } })
      return
    }
    if (!this.options.host) return
    if (r.receipt) {
      const { data, sig } = r.receipt
      const row = this.rows.find(
        (x) =>
          x.to === c.user &&
          x.event?.data.uid === data.uid &&
          x.from === data.to,
      )
      if (
        !row ||
        data.kind !== 'gnode-delivered-v1' ||
        data.key !== row.event.data.network ||
        !verify(c.user, data, sig)
      )
        return
      const to = row.from
      const answer = {
        receipt: r.receipt,
        to,
        from: c.user,
        until: row.until,
      }
      this.rows[this.rows.indexOf(row)] = answer
      this.save()
      const target = this.contact(to)
      if (target)
        for (const p of target.peers)
          if (p.collect && !p.same) this.deliver(target, p, [answer])
    } else if (r.clear) {
      this.rows = this.rows.filter(
        (x) => x.to !== c.user || x.receipt?.data.uid !== r.clear,
      )
      this.save()
    }
  }
}
module.exports = Mailbox
