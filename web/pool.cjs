const { check } = require('../core/crypto.cjs')
const { verifyProof, delegateView } = require('../core/checkpoint.cjs')
const { hints } = require('./standbys.cjs')
const { roster } = require('../core/admission.cjs')
const { joinHosts, COMMUNITY, checked } = require('../core/directory.cjs')

// Browser members can follow a signed delegation but never run a listener,
// request a mirror, or receive the volunteer's private transport key.
module.exports = class WebPool {
  constructor(client) {
    this.c = client
    this.mesh = new (require('./mesh.cjs'))(this)
    this.pending = new Map()
    this.unsent = 'return:' + client.key
    this.version = client.route.webHosts?.version || 0
  }
  async resume() {}
  candidates() {
    const c = this.c
    const routes = c.route.webHosts
    const backups = (
      c.route.code || c.route.publicJoin
        ? joinHosts(c.route).filter((x) => x.publicDht)
        : routes?.expires > Date.now()
          ? routes.hosts
          : []
    ).map((host) => ({
      key: host.key,
      host,
      target: { web: true, quick: true, network: c.key },
    }))
    return [
      {
        target: {
          web: true,
          quick: !!backups.length,
          onCommunity:
            c.key === COMMUNITY && c.route.publicJoin
              ? (value) => {
                  const card = checked(value)
                  if (card?.data.key === COMMUNITY && c.route.publicJoin)
                    c.route.card = card
                }
              : undefined,
        },
        key: c.key,
      },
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
  delegated(host, proof, live, joins) {
    const c = this.c
    const original = verifyProof(c.key, proof, this.version)
    const d = roster(original, host.key, joins)
    check(
      d.webMembers === true &&
        d.members[c.me] &&
        d.hosts.some(
          (h) =>
            h.publicDht === true &&
            h.key === host.key &&
            (!host.user || h.user === host.user),
        ),
      'Unauthorized member host',
    )
    host.user = d.hosts.find((x) => x.key === host.key).user
    this.active = d
    c.meta = delegateView(d, live, c.home, c.me, host)
    c.meta.provisional = !original.members[c.me]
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
    this.mesh.refresh()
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
    this.mesh.disconnect()
    this.active = null
    clearTimeout(this.retry)
    clearTimeout(this.expire)
  }
  async stop() {
    this.disconnected()
  }
}
