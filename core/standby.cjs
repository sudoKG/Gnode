const capacity = require('./capacity.cjs')
const Host = require('./host.cjs')
const { encode, check, id } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { verifyProof } = require('./hosting.cjs')

// Temporary members are validated against the signed admission policy.
// A volunteer cannot modify the primary's roster or administrative database.
const admission = require('./admission.cjs')
class Standby extends Host {
  constructor(client, opts) {
    super(client.db, {
      ...opts,
      name: 'Member replica',
      network: client.key,
      owner: client.me,
    })
    this.client = client
    this.traffic.budget = client.pool.budget
    this.joinSlot = 'joins:' + this.key
    this.pending = this.db.get(this.joinSlot) || []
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
    require('./short-links.cjs').sync(this)
    this.m = { ...d, members: { ...d.members }, sharing: { hosts: d.hosts } }
    this.pending = this.pending.filter((request) => {
      try {
        this.admit(request)
        return true
      } catch {
        return false
      }
    })
    this.savePending()
    clearTimeout(this.expiration)
    this.expiration = setTimeout(
      () => this.invalidate(),
      Math.max(0, d.expires - Date.now()),
    ).unref()
    for (const c of this.clients)
      if (
        c.user &&
        (!this.m.members[c.user] ||
          (this.m.locks?.[c.user] && !this.m.locks[c.user].includes(c.device)))
      )
        c.destroy()
    this.client.pool.mesh.refresh()
    this.broadcast()
  }
  savePending() {
    clearTimeout(this.review)
    if (!this.pending.length) {
      this.db.del(this.joinSlot)
      return
    }
    this.db.set(this.joinSlot, this.pending)
    // Never let an expired invitation invalidate the whole temporary roster.
    const expires = Math.min(
      ...this.pending.map(({ data }) =>
        Math.min(
          data.issued + admission.lease,
          this.proof.data.admission.grants[data.access]?.expires ?? Infinity,
        ),
      ),
    )
    if (expires < this.proof.data.expires) {
      this.review = setTimeout(
        () => {
          if (this.proof?.data.expires > Date.now()) this.install(this.proof)
        },
        Math.max(1, expires - Date.now()),
      ).unref()
    }
  }
  invalidate() {
    clearTimeout(this.review)
    clearTimeout(this.expiration)
    this.proof = null
    this.client.pool.mesh.stopServing()
    require('./short-links.cjs').stop(this)
    for (const s of this.clients) s.destroy()
  }
  async stop() {
    this.client.pool.mesh.stopServing()
    this.invalidate()
    await super.stop()
  }
  admit(request) {
    const d = this.proof.data
    const p = admission.member(this.key, d.admission, this.transport, request)
    const u = request.data.user
    check(
      u !== d.owner &&
        !this.m.members[u] &&
        Object.keys(this.m.members).length < capacity.members,
      'Network is full',
    )
    this.m.members[u] = p
  }
  canAdminister() {
    return (
      this.proof?.data.mesh?.delegation &&
      (this.client.status !== 'Connected' || this.client.delegate)
    )
  }
  canJoin() {
    return !!(
      this.proof?.data.admission &&
      this.proof.data.expires > Date.now() &&
      (this.client.status !== 'Connected' || this.client.delegate)
    )
  }
  login(s, r) {
    check(
      !s.webMember ||
        this.client.status !== 'Connected' ||
        this.client.delegate,
      'Use the primary for Web login',
    )
    const user = encode(s.remotePublicKey)
    check(
      this.proof &&
        this.proof.data.expires > Date.now() &&
        r.network === this.key &&
        r.minVersion <= this.m.version,
      'No current authorization',
    )
    check(Number.isSafeInteger(r.after) && r.after >= 0)
    if (!this.m.members[user]) {
      check(
        this.canJoin() && r.application?.data?.user === user,
        'No current authorization',
      )
      this.admit(r.application)
      this.pending.push(r.application)
      this.savePending()
    }
    s.user = user
    s.incremental = r.roster === 1
    if (s.reserved && s.reserved === r.resumeRoom && this.proof.data.mesh) {
      const room = s.reserved
      s.reserved = null
      try {
        this.handle(s, { op: 'voice', room })
      } catch {
        s.voice = null
      }
    }
    this.broadcast()
    this.beginReplay(s, r)
  }
  broadcast() {
    if (!this.proof) return
    for (const s of this.clients) {
      if (!s.user || !this.m.members[s.user]) continue
      if (this.m.members[s.user].until > Date.now()) s.voice = null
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
      require('./roster.cjs').sendState(this, s, {
        proof: this.proof,
        live,
        joins: this.pending,
      })
    }
  }
  handle(s, r) {
    check(
      this.proof &&
        this.proof.data.expires > Date.now() &&
        this.m.members[s.user],
      'Hosting grant expired',
    )
    if (r.op === 'meshAdmin')
      return require('./mesh-grants.cjs').handle(this, s, r)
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
        'parts',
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
