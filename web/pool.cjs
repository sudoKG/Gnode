const { check } = require('../core/crypto.cjs')
const { verifyProof, delegateView } = require('../core/checkpoint.cjs')
const { hints } = require('./standbys.cjs')

// Browser members can follow a signed delegation but never run a listener,
// request a mirror, or receive the volunteer's private transport key.
module.exports = class WebPool {
  constructor(client) {
    this.c = client
    this.pending = new Map()
    this.unsent = 'return:' + client.key
    this.version = client.route.webHosts?.version || 0
  }
  async resume() {}
  candidates() {
    const c = this.c
    const routes = c.route.webHosts
    const backups =
      !c.route.code && !c.route.publicJoin && routes?.expires > Date.now()
        ? routes.hosts.map((host) => ({
            key: host.key,
            host,
            target: { web: true, quick: true, network: c.key },
          }))
        : []
    return [
      { target: { web: true, quick: !!backups.length }, key: c.key },
      ...backups,
    ]
  }
  cache(value) {
    const c = this.c
    if (JSON.stringify(value) === JSON.stringify(c.route.webHosts)) return
    if (value) c.route.webHosts = value
    else delete c.route.webHosts
    c.emit('webHosts')
  }
  denied() {
    this.cache()
  }
  primary(state, proof) {
    const c = this.c
    const version = state.sharing?.version || 0
    check(version >= this.version, 'Outdated host state')
    if (state.sharing?.hosts.length) {
      const d = verifyProof(c.key, proof, this.version)
      check(
        d.version === version && d.members[c.me],
        'Invalid Network checkpoint',
      )
      this.proof = proof
      this.cache(d.webMembers === true ? hints(c.key, d) : undefined)
    } else {
      this.proof = null
      this.cache()
    }
    this.version = version
    c.home = c.meta = state
  }
  delegated(host, proof, live) {
    const c = this.c
    const d = verifyProof(c.key, proof, this.version)
    check(
      d.webMembers === true &&
        d.members[c.me] &&
        d.hosts.some(
          (h) =>
            h.publicDht === true && h.key === host.key && h.user === host.user,
        ),
      'Unauthorized member host',
    )
    c.meta = delegateView(d, live, c.home, c.me, host)
    this.version = d.version
    this.proof = proof
    this.cache(hints(c.key, d))
    clearTimeout(this.expire)
    this.expire = setTimeout(
      () => c.s?.destroy(),
      Math.max(1, d.expires - Date.now()),
    )
  }
  remember(event) {
    // Also let the author replay outage posts if the replica disappears
    // before it can merge them. The primary deduplicates by event ID.
    this.pending.set(event.data.uid, event)
  }
  connected(host) {
    if (!host) this.reconcile(this.c.s)
  }
  async reconcile(stream) {
    const c = this.c
    for (const [uid, event] of this.pending) {
      if (c.closed || stream !== c.s || c.status !== 'Connected') return
      try {
        await c.request('merge', { event })
        this.pending.delete(uid)
      } catch (e) {
        if (c.closed || stream !== c.s || c.status !== 'Connected') return
        if (e.message === 'Too many requests') {
          this.retry = setTimeout(() => this.reconcile(stream), 600)
          return
        }
        this.pending.delete(uid)
        c.emit('warning', 'An outage message could not sync. ' + e.message)
      }
    }
  }
  disconnected() {
    clearTimeout(this.retry)
    clearTimeout(this.expire)
  }
  async stop() {
    this.disconnected()
  }
}
