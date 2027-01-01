const Standby = require('./standby.cjs')
const { roster } = require('./admission.cjs')
const { joinHosts } = require('./directory.cjs')
const { check, encode, token, newSeed, sign, verify } = require('./crypto.cjs')
const { routes, dial, send, read } = require('./transport.cjs')
const { eligible, verifyProof, delegateView } = require('./hosting.cjs')

class Pool {
  constructor(c) {
    this.c = c
    this.db = c.db
    this.slot = 'volunteer:' + c.key
    this.copy = 'copy:' + c.key
    this.unsent = 'return:' + c.key
    this.proof = this.db.get('proof:' + c.key)
    this.options = this.db.get(this.slot)
    this.budget = new (require('./resources.cjs').Budget)(this)
    this.mesh = new (require('./mesh.cjs').Mesh)(this)
    this.probes = new Set()
    this.note = ''
    this.revocation = 'withdraw:' + c.key
  }
  get standard() {
    return !this.c.prefs.mode || this.c.prefs.mode === 'standard'
  }
  get mine() {
    return this.proof?.data.hosts.find(
      (x) => x.user === this.c.me && x.key === this.listener?.transport,
    )
  }
  get report() {
    return {
      mesh: this.mesh.report(),
      enabled: !!this.options,
      cacheFiles: !!this.options?.cacheFiles,
      ready: !!this.listener?.proof,
      port: this.listener?.opts.port,
      syncing: !!this.syncing,
      problem: this.budget.held || this.note,
      active: this.c.delegate?.user,
      expires: this.proof?.data.expires,
      announced: !!this.listener?.announced,
      relayReady: !!this.listener?.relayReady,
    }
  }
  notify() {
    this.c.emit('change')
  }
  save() {
    if (this.options) this.db.set(this.slot, this.options)
    this.notify()
  }
  async resume() {
    if (!this.options || !this.standard || this.listener || this.starting)
      return
    this.budget.tick()
    if (this.budget.held || this.starting) return
    this.starting = true
    const opts = this.options
    const listener = new Standby(this.c, {
      ...opts,
      bootstrap: this.c.prefs.bootstrap,
      internet: !!(this.c.route.publicDht && this.c.prefs.internet),
      bridge: this.c.route.bridge,
    })
    try {
      listener.onRouting = () => this.notify()
      await listener.start()
      if (this.budget.held || this.c.closed || this.options !== opts) {
        await listener.stop()
        return
      }
      this.listener = listener
      opts.port = listener.opts.port
      this.note = ''
      if (this.mine && opts.synced && this.proof.data.expires > Date.now())
        listener.install(this.proof)
      this.save()
    } catch (e) {
      this.note =
        'Could not start hosting. Check the port or turn sharing off and on again.'
      this.notify()
    } finally {
      this.starting = false
    }
  }
  async volunteer(on) {
    const c = this.c
    if (!on) {
      const connected = c.status === 'Connected' && !c.delegate
      this.db.set(this.revocation, true)
      await this.withdraw()
      if (connected) await this.sendWithdrawal()
      else if (c.delegate?.user === c.me) c.s?.destroy()
      return
    }
    check(
      this.standard &&
        c.status === 'Connected' &&
        !c.delegate &&
        eligible(c.meta, c.me),
      'Connect to the primary with hosting permission in Standard mode',
    )
    check(!this.options, 'Already volunteering')
    check(
      !this.mesh.route?.inner,
      'Turn off shared connections before volunteering',
    )
    this.db.del(this.revocation)
    this.options = {
      seed: newSeed(),
      internet: !!(c.route.publicDht && c.prefs.internet),
      port: 0,
      synced: false,
      cursors: {},
    }
    await this.resume()
    if (this.budget.held && this.options) {
      this.save()
      return
    }
    if (!this.listener) {
      await this.withdraw()
      throw Error(this.note || 'Listener unavailable')
    }
    try {
      await this.synchronize()
    } catch (e) {
      await this.withdraw()
      throw e
    }
  }
  async sendWithdrawal() {
    await this.c.request('withdraw')
    this.db.del(this.revocation)
  }
  async withdraw() {
    this.budget.close()
    this.budget.size = null
    this.budget.needed = 0
    this.budget.held = ''
    this.options = null
    this.db.del(this.slot)
    this.syncing = false
    const listener = this.listener
    this.listener = null
    if (listener) await listener.stop()
    this.mesh.forgetHost()
    this.db.clear(this.copy)
    require('./parts.cjs').drop(this.c)
    this.db.del('joins:' + this.c.key)
    this.notify()
  }
  // Every member checks the Network signature, including after changing hosts.
  primary(state, proof, transient = false) {
    const c = this.c
    const old = Math.max(
      c.home?.sharing?.version || 0,
      this.proof?.data.version || 0,
    )
    check(!old || state.sharing?.version >= old, 'Stale Network state')
    if (state.sharing?.hosts.length) {
      const d = verifyProof(
        c.key,
        proof,
        Math.max(old, this.proof?.data.version || 0),
      )
      check(
        d.version === state.sharing.version && d.members[c.me],
        'Invalid Network checkpoint',
      )
      if (this.proof !== proof) {
        this.proof = proof
        this.db.set('proof:' + c.key, proof)
      }
    } else {
      this.proof = null
      this.db.del('proof:' + c.key)
    }
    c.home = state
    c.meta = state
    if (!transient) c.db.set(c.scope, state)
    if (this.options && !eligible(state, c.me)) {
      this.withdraw().catch(() => {})
    } else if (this.listener) {
      if (this.mine && this.options.synced) this.listener.install(this.proof)
      else if (this.listener.proof) this.listener.invalidate()
    }
  }
  delegated(host, proof, live, joins) {
    const c = this.c
    proof = require('./mesh-grants.cjs').merge(this.proof, proof)
    const original = verifyProof(c.key, proof, this.proof?.data.version || 0)
    const d = roster(original, host.key, joins)
    check(
      d.hosts.some(
        (x) => x.key === host.key && (!host.user || x.user === host.user),
      ) && d.members[c.me],
      'Unauthorized standby',
    )
    if (
      !this.proof ||
      this.proof.sig !== proof.sig ||
      this.proof.data.expires < proof.data.expires ||
      JSON.stringify(this.proof.sanctions) !== JSON.stringify(proof.sanctions)
    ) {
      this.proof = proof
      this.db.set('proof:' + c.key, proof)
      if (this.listener) {
        if (this.mine && this.options.synced) this.listener.install(proof)
        else this.listener.invalidate()
      }
    }
    host.user = d.hosts.find((x) => x.key === host.key).user
    this.active = d
    clearTimeout(this.expire)
    this.expire = setTimeout(
      () => c.s?.destroy(),
      Math.max(1, d.expires - Date.now()),
    )
    this.expire.unref?.()
    c.meta = delegateView(d, live, c.home, c.me, host)
    c.meta.provisional = !original.members[c.me]
  }
  async synchronize() {
    const c = this.c,
      o = this.options,
      h = this.listener
    if (!o || !h || this.syncing || c.status !== 'Connected') return
    const source = c.delegate?.key || c.key
    if (source === h.transport || (c.delegate && !this.mine)) return
    this.syncing = true
    this.notify()
    try {
      const after = o.cursors[source] || 0,
        stream = c.s
      const offer = {
        network: c.key,
        user: c.me,
        key: h.transport,
        port: h.opts.port,
        publicDht: !!h.opts.internet,
        ...(this.mesh.config.slots && {
          mesh: 1,
          gateway: 1,
          reserve: 1,
          ...(h.opts.internet &&
            process.platform !== 'android' && { webFeed: 1 }),
        }),
      }
      let progress = c.delegate
        ? await c.request('mirror', { key: h.transport, after })
        : await c.request('offer', {
            offer,
            signature: sign(o.seed, offer),
            after,
          })
      while (progress?.more) {
        check(
          stream === c.s &&
            this.options === o &&
            progress.more === o.cursors[source],
          'Replica sync interrupted',
        )
        progress = await c.request('more', {
          key: h.transport,
          after: progress.more,
        })
      }
      if (!c.delegate) {
        if (this.options !== o || stream !== c.s || stream.destroyed) return
        await c.request('publish')
        if (o.cacheFiles)
          await c.request('cacheFiles', { enable: true }).catch(() => {})
        check(this.mine && h.proof, 'No signed grant returned')
      }
      this.note = ''
    } finally {
      this.syncing = false
      this.notify()
    }
  }
  copied(host) {
    if (!this.listener || !this.options) return
    if (!host) {
      this.options.lastSync = Date.now()
      this.options.synced = true
      if (this.mine) this.listener.install(this.proof)
      this.save()
    }
  }
  receive(item, host, repair = false) {
    const o = this.options,
      c = this.c,
      h = this.listener
    if (!o || !h || host?.key === h.transport) return
    const { event, time, seq } = item,
      d = event.data
    check(
      Number.isSafeInteger(seq) &&
        seq > 0 &&
        d.network === c.key &&
        verify(d.author, d, event.sig),
      'Invalid replica event',
    )
    const cost = require('./crypto.cjs').bytes(item).length + 64
    if (!this.budget.allow(cost, cost)) return
    const inserted = this.db.append(this.copy, d.uid, {
      event,
      time,
      receipt: item.receipt,
      mentionGrants: item.mentionGrants,
      branch: !!host && !item.receipt,
    })
    if (inserted) {
      this.budget.size = null
      o.lastSync = Date.now()
    }
    if (host && item.branch && inserted) this.remember(event)
    if (!host) {
      this.db.remove(this.unsent, d.uid)
      this.mesh.forward(item)
    }
    if (!repair) o.cursors[host?.key || c.key] = seq
    this.db.set(this.slot, o)
    if (inserted && h.proof) {
      const row = this.db.event(this.copy, d.uid)
      for (const s of h.clients)
        if (s.user && h.allowed(s.user, d.room)) {
          if (!s.replay && d.boxes[s.user]) send(s, { item: row })
        }
    }
  }
  remember(event) {
    if (
      this.db.append(this.unsent, event.data.uid, { event }) &&
      this.mesh.serving
    )
      this.mesh.links.wake()
    if (!this.c.delegate) this.reconcile()
  }
  async reconcile() {
    const c = this.c
    if (this.returning || c.status !== 'Connected' || c.delegate?.user === c.me)
      return
    const stream = c.s
    this.returning = true
    try {
      if (!c.delegate && this.mine) {
        const h = this.listener
        for (const application of h.pending) {
          if (c.s !== stream || c.closed) return
          try {
            await c.request('acceptJoin', { key: h.transport, application })
          } catch (e) {
            if (e.message === 'Too many requests') {
              this.retryJoins = setTimeout(() => this.reconcile(), 1200)
              return
            }
            this.note = 'Could not sync a new member. ' + e.message
          }
        }
      }
      let cursor = 0
      while (c.status === 'Connected' && c.s === stream && !c.closed) {
        const row = this.db.rows(this.unsent, cursor).next().value
        if (!row) break
        cursor = row.seq
        const event = row.event
        if (event.data.author !== c.me && !this.mine) continue
        try {
          await c.request('merge', { event })
          if (!c.delegate) this.db.remove(this.unsent, event.data.uid)
        } catch (e) {
          if (c.status !== 'Connected' || c.closed) break
          if (e.message === 'Too many requests') {
            cursor = row.seq - 1
            await new Promise((r) => setTimeout(r, 500))
            continue
          }
          if (
            /Original message unavailable|Slow mode|rate limit|Posting too quickly/i.test(
              e.message,
            )
          ) {
            if (!this.retryMerge) {
              this.retryMerge = setTimeout(() => {
                this.retryMerge = null
                if (!c.closed && stream === c.s) this.reconcile()
              }, 12000)
              this.retryMerge.unref?.()
            }
          }
          this.note = 'Some outage messages could not sync. ' + e.message
          this.notify()
        }
      }
    } finally {
      this.returning = false
      if (stream !== c.s && !c.closed) this.reconcile()
    }
  }
  candidates() {
    const c = this.c
    const primary = routes(c.route, c.prefs).map((target) => ({
      target,
      key: c.key,
    }))
    const last = this.lastPrimary
    if (last)
      primary.sort(
        (a, b) =>
          Number(JSON.stringify(b.target) === last) -
          Number(JSON.stringify(a.target) === last),
      )
    if (!this.standard) return primary
    const known =
      this.proof?.data.expires > Date.now()
        ? this.proof.data.hosts
        : joinHosts(c.route)
    const backups = []
    for (const host of known) {
      const local = this.listener?.transport === host.key && this.listener.proof
      const list = local
        ? [{ host: '127.0.0.1', port: this.listener.opts.port }]
        : host.hosts
      for (const target of list) backups.push({ target, key: host.key, host })
      if (!local && host.publicDht && c.prefs.internet) {
        backups.push({ target: { dht: true }, key: host.key, host })
        if (c.route.bridge)
          backups.push({
            target: {
              bridge: require('./transport.cjs').address(c.route.bridge),
            },
            key: host.key,
            host,
          })
      }
    }
    return [primary[0], ...backups, ...primary.slice(1)]
  }
  connected(host, target) {
    this.c.delegate = host
    this.mesh.refresh()
    if (host) this.mesh.retry().catch(() => {})
    if (!host) {
      if (!target.gateway) this.lastPrimary = JSON.stringify(target)
    } else {
      this.probeDelay = 4000
      this.scheduleProbe()
    }
    if (!host && !this.options && this.db.get(this.revocation))
      this.sendWithdrawal().catch(() => {})
    this.synchronize().catch((e) => {
      if (!this.c.closed) {
        this.note = e.message
        this.notify()
      }
    })
    this.reconcile()
  }
  scheduleProbe() {
    this.poll = setTimeout(() => {
      this.prefer()
      this.probeDelay = Math.min(this.probeDelay * 2, 60000)
      if (!this.c.closed && this.c.delegate) this.scheduleProbe()
    }, this.probeDelay)
  }
  accelerate(stream, current) {
    if (
      !this.proof ||
      !(this.proof.data.expires > Date.now()) ||
      this.probes.size
    )
      return
    const seen = new Set([current.key])
    for (const entry of this.candidates()) {
      if (seen.has(entry.key)) continue
      seen.add(entry.key)
      this.probe(entry, stream, true).catch(() => {})
      if (seen.size >= 3) break
    }
  }
  prefer() {
    const c = this.c
    if (!c.delegate || c.closed || c.sending || this.probes.size) return
    const list = this.candidates()
    const earlier = this.proof.data.hosts.slice(
      0,
      this.proof.data.hosts.findIndex((x) => x.key === c.delegate.key),
    )
    const wanted = list.filter(
      // A primary return also confirms provisional joins and merges posts.
      // Keep probing it in calls, deferring only lateral volunteer changes.
      (x) =>
        !x.host || (!c.activeVoice && earlier.some((h) => h.key === x.key)),
    )
    for (const entry of wanted.slice(0, 18))
      this.probe(entry, c.s).catch(() => {})
  }
  async probe(entry, stream, recovery = false) {
    const c = this.c
    const s = await c.dial(entry)
    s.on('error', () => {})
    if (c.closed || c.s !== stream) return s.destroy()
    this.probes.add(s)
    const timer = setTimeout(() => s.destroy(), entry.target.dht ? 15000 : 2500)
    s.once('close', () => {
      clearTimeout(timer)
      this.probes.delete(s)
    })
    s.on('connect', () => {
      if (encode(s.remotePublicKey) !== entry.key) return s.destroy()
      send(s, {
        op: 'available',
        rid: token(),
        network: c.key,
        minVersion: this.proof?.data.version,
      })
    })
    s.once('data', (buf) => {
      try {
        if (
          c.s === stream &&
          !stream.destroying &&
          !stream.destroyed &&
          (recovery
            ? !stream.gnodeAuthenticated
            : (!c.activeVoice || !entry.host) && !c.sending) &&
          !c.closed &&
          read(buf).available &&
          encode(s.remotePublicKey) === entry.key
        ) {
          if (!this.next || !entry.host) this.next = entry
          stream.destroy()
        }
      } catch {
      } finally {
        s.destroy()
      }
    })
  }
  disconnected() {
    this.mesh.disconnect()
    this.active = null
    clearTimeout(this.retryJoins)
    clearTimeout(this.retryMerge)
    this.retryMerge = null
    clearTimeout(this.poll)
    clearTimeout(this.expire)
    for (const s of this.probes) s.destroy()
    this.syncing = false
  }
  async stop() {
    this.budget.close()
    this.next = null
    this.disconnected()
    const h = this.listener
    this.listener = null
    if (h) await h.stop()
  }
}
module.exports = Pool
