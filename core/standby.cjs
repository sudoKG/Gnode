const Host = require('./host.cjs')
const { encode, check, id } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { verifyProof } = require('./hosting.cjs')

// This listener has a separate Noise identity. It only routes existing members'
// signed traffic, and has no access to the primary's administrative database.
class Standby extends Host {
  constructor(client, opts) {
    super(client.db, {
      ...opts,
      name: 'Member replica',
      network: client.key,
      owner: client.me,
    })
    this.member = client.me
    this.transport = id(opts.seed)
    this.record = (item) => client.pool.remember(item.event)
  }
  install(proof) {
    const d = verifyProof(this.key, proof, this.proof?.data.version)
    check(
      d.hosts.some((x) => x.user === this.member && x.key === this.transport),
      'This device has no hosting grant',
    )
    this.proof = proof
    this.m = { ...d, sharing: { hosts: d.hosts } }
    clearTimeout(this.expiration)
    this.expiration = setTimeout(
      () => this.invalidate(),
      Math.max(0, d.expires - Date.now()),
    ).unref()
    for (const c of this.clients) if (c.user && !d.members[c.user]) c.destroy()
    this.broadcast()
  }
  invalidate() {
    clearTimeout(this.expiration)
    this.proof = null
    for (const s of this.clients) s.destroy()
  }
  async stop() {
    this.invalidate()
    await super.stop()
  }
  login(s, r) {
    const user = encode(s.remotePublicKey)
    check(
      this.proof &&
        this.proof.data.expires > Date.now() &&
        r.network === this.key &&
        r.minVersion <= this.m.version &&
        this.m.members[user],
      'No current authorization',
    )
    check(Number.isSafeInteger(r.after) && r.after >= 0)
    s.user = user
    this.broadcast()
    for (const item of this.db.rows(this.scope, r.after)) {
      if (s.destroying) break
      if (
        item.event.data.boxes[user] &&
        this.allowed(user, item.event.data.room)
      )
        send(s, { item })
    }
    send(s, { ready: true, mediaReady: true })
  }
  broadcast() {
    if (!this.proof) return
    for (const s of this.clients) {
      if (!s.user || !this.m.members[s.user]) continue
      const live = {}
      for (const c of this.clients)
        if (c.user && this.m.members[c.user])
          live[c.user] = {
            online: true,
            voice:
              c.voice && this.allowed(s.user, c.voice)
                ? c.voice
                : live[c.user]?.voice || null,
          }
      send(s, { proof: this.proof, live })
    }
  }
  handle(s, r) {
    check(
      this.proof &&
        this.proof.data.expires > Date.now() &&
        this.m.members[s.user],
      'Hosting grant expired',
    )
    if (r.op === 'mirror' || r.op === 'more') {
      if (r.op === 'more') check(r.after === s.more, 'Invalid transfer cursor')
      check(
        this.m.hosts.some((x) => x.user === s.user && x.key === r.key),
        'Replica not authorized',
      )
      return this.copyTo(s, r.after)
    }
    if (r.op === 'profile') return
    check(
      [
        'voice',
        'typing',
        'post',
        'merge',
        'browse',
        'results',
        'contribute',
      ].includes(r.op),
      'Administration needs the primary host',
    )
    return super.handle(s, r)
  }
}
module.exports = Standby
