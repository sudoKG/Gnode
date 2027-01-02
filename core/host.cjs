const roster = require('./roster.cjs')
const capacity = require('./capacity.cjs')
const studio = require('./studio.cjs')
const community = require('./community.cjs')
const net = require('node:net')
const { activeInvite } = require('./invites.cjs')
const shortLinks = require('./short-links.cjs')
const { once } = require('node:events')
const {
  keys,
  bytes,
  id,
  token,
  check,
  encode,
  verify,
  sign,
  isKey,
} = require('./crypto.cjs')
const {
  Noise,
  read,
  send,
  sendFrame,
  endpoints,
  dht,
  invite,
  address,
} = require('./transport.cjs')
const { register } = require('./rendezvous.cjs')
const {
  permission,
  visible,
  admin,
  initial,
  channel,
  profile,
  networkPhoto,
  field,
  audience,
} = require('./rules.cjs')
const {
  roleIds,
  setRoles,
  mentionGrants,
  mentionPermissions,
} = require('./roles.cjs')
const hosting = require('./hosting.cjs')
const admission = require('./admission.cjs')
const history = require('./history-host.cjs')
const { publicChat } = require('./recent.cjs')
const directory = require('./directory.cjs')
const { forward } = require('./media.cjs')
const { authentic } = require('./accounts.cjs')
function validatedProfile(user, p, stamp) {
  p = profile(p)
  if (stamp) check(authentic(user, p, stamp), 'Invalid profile update or clock')
  return p
}
function setProfile(member, p, stamp) {
  if (member.stamp && (!stamp || member.stamp.revision > stamp.revision)) return
  delete member.statusUntil
  Object.assign(member, p)
  if (stamp)
    member.stamp = {
      revision: stamp.revision,
      sig: stamp.sig,
      ...(p.statusUntil && { timed: stamp.timed }),
    }
}
function welcomeChannel(channel) {
  return channel.type === 'text' && !channel.private && !channel.allow
}
class Host {
  constructor(db, options, photo) {
    this.db = db
    this.opts = options
    this.key = options.network || id(options.seed)
    this.delegated = !!options.network
    this.scope = (this.delegated ? 'copy:' : 'host:') + this.key
    this.m =
      db.get(this.scope) ||
      initial(options.name, options.owner, options.template, photo)
    this.m.roles ??= {}
    if (!this.delegated && this.m.welcomeRoom === undefined) {
      const rooms = this.m.channels.filter(welcomeChannel)
      this.m.welcomeRoom =
        (rooms.find((c) => c.name.toLowerCase() === 'general') || rooms[0])
          ?.id || ''
    }
    this.m.sharing ??= hosting.policy(options.hosting)
    this.startedAt = Date.now()
    this.traffic = { rx: 0, tx: 0 }
    this.clients = new Set()
    this.last = new Map()
    this.transactions = new Map()
    if (!this.delegated) this.save()
  }
  // Publish changes to the browser policy with the same monotonic version
  // as host withdrawals. A volunteer cannot opt the Network back in.
  setWebMembers(enabled) {
    if (!!this.m.sharing.webMembers === enabled) return
    this.m.sharing.webMembers = enabled
    this.rotate()
    this.save()
    this.broadcast()
  }
  rotate() {
    const p = this.m.sharing
    p.version++
    p.hosts = p.hosts.filter((x) => hosting.eligible(this.m, x.user))
    p.allowed = p.allowed.filter((u) => this.m.members[u] && u !== this.m.owner)
    // A new invite also rotates the roster. Keep short-lived delivery routes
    // across unrelated changes, but never across a withdrawal or mode change.
    for (const c of this.clients)
      if (
        c.meshRoute &&
        (!p.mesh || !p.hosts.some((h) => h.key === c.meshRoute && h.mesh === 1))
      )
        c.meshRoute = null
    for (const c of this.clients)
      if (c.mirror && !hosting.eligible(this.m, c.user)) {
        c.mirror = false
        c.offer = null
      }
    for (const c of this.clients)
      if (
        c.gatewayParent &&
        !require('./mesh-gateway.cjs').authorized(this, c.gatewayParent)
      )
        c.destroy()
    this.proof = null
  }
  forReplica(item) {
    if (this.delegated) return item
    return {
      ...item,
      receipt: sign(
        this.opts.seed,
        hosting.receipt(this.key, item.event, item.time, item.mentionGrants),
      ),
    }
  }
  copyTo(s, after) {
    check(Number.isSafeInteger(after) && after >= 0, 'Invalid replica cursor')
    s.mirror = false
    s.more = null
    let size = 0,
      count = 0
    for (const item of this.db.rows(this.scope, after)) {
      if (s.destroying || s.destroyed) return
      const frame = { copy: this.forReplica(item) }
      send(s, frame)
      size += bytes(frame).length
      if (size >= 7000000 || ++count >= 128) {
        s.more = item.seq
        return { more: item.seq }
      }
    }
    s.mirror = true
    send(s, { copied: true })
  }
  save() {
    this.db.set(this.scope, this.m)
    shortLinks.sync(this)
    if (this.synced) send(this.secondary, { state: this.m })
  }
  send(s, obj) {
    if (this.batch) {
      this.batch.push([s, obj])
      return true
    }
    return send(s, obj)
  }
  attachSecondary(s) {
    check(
      this.opts.secondary &&
        encode(s.remotePublicKey) === this.opts.secondary &&
        !this.secondary &&
        !this.db.get('fenced:' + this.key),
      'Replica not authorized',
    )
    this.secondary = s
    s.setKeepAlive(1000)
    s.setTimeout(6000)
    s.on('close', () => {
      this.synced = false
      this.transactions.clear()
      for (const c of this.clients) c.destroy()
    })
    send(s, { begin: this.opts.seed, state: this.m })
    for (const event of this.db.rows(this.scope)) send(s, { event })
    send(s, { ready: true })
  }
  replicaAck(r) {
    if (r.synced && !this.synced) {
      this.db.set('fenced:' + this.key, true)
      this.synced = true
      return
    }
    const batch = this.transactions.get(r.commit)
    check(batch, 'Unknown commit')
    this.transactions.delete(r.commit)
    for (const [target, frame] of batch) send(target, frame)
  }
  commit() {
    if (!this.batch) return
    const uid = token()
    this.transactions.set(uid, this.batch)
    this.batch = null
    send(this.secondary, { commit: uid })
  }
  async start() {
    if (!this.delegated) {
      const clean = () => {
        require('./parts.cjs').prune(this)
        const pending = this.db.get('expiry:' + this.key) || {}
        let changed = false
        for (const [uid, t] of Object.entries(pending))
          if (t <= Date.now()) {
            this.db.remove(this.scope, uid)
            delete pending[uid]
            changed = true
          }
        if (changed) this.db.set('expiry:' + this.key, pending)
      }
      clean()
      this.cleaner = setInterval(clean, 60000)
      this.cleaner.unref?.()
    }
    this.server = net.createServer((raw) => {
      raw.on('error', () => {})
      raw.setNoDelay(true)
      const stream = new Noise(false, raw, { keyPair: keys(this.opts.seed) })
      stream.addressSeen = raw.remoteAddress?.replace(/^::ffff:/, '')
      this.accept(stream)
    })
    this.server.maxConnections = capacity.sessions
    this.server.listen(this.opts.port || 0, this.opts.bind || '::')
    await once(this.server, 'listening')
    this.opts.port = this.server.address().port
    this.server.on('error', () => {
      this.fault = 'TCP listener error'
    })
    if (this.opts.lan)
      try {
        this.lan = await require('./discovery.cjs').advertise(this)
      } catch {
        this.fault = 'LAN discovery unavailable'
      }
    if (this.opts.internet) await this.configureInternet(true, this.opts.bridge)
    if (!this.delegated)
      this.renewal = setInterval(() => {
        if (this.m.sharing.hosts.length) {
          this.proof = null
          this.broadcast()
        }
      }, 3600000).unref()
    return this
  }
  async configureInternet(on, bridge = '') {
    const target = on && bridge ? address(bridge) : null
    this.opts.internet = !!on
    if (!on && this.m.listed) {
      this.rotate()
      this.m.listed = false
      this.save()
    }
    this.broadcast()
    this.opts.bridge = target ? bridge : ''
    shortLinks.sync(this)
    this.unregister?.()
    this.unregister = null
    if (target)
      this.unregister = register(
        target,
        this.opts.seed,
        (raw) => {
          if (this.stopping || !this.opts.internet) return raw.destroy()
          const s = new Noise(false, raw, { keyPair: keys(this.opts.seed) })
          s.viaBridge = true
          this.accept(s)
        },
        (ready) => {
          this.relayReady = ready
          this.onRouting?.()
        },
      )
    this.discoveryError = false
    clearTimeout(this.reannounce)
    if (!on) {
      const old = this.dht
      this.dht = this.inet = null
      this.announced = false
      for (const s of this.clients) if (s.viaBridge) s.destroy()
      if (old) await old.destroy({ force: true })
    } else if (!this.dht) this.announce()
    this.onRouting?.()
  }
  async announce() {
    if (this.stopping || !this.opts.internet || this.dht) return
    let node
    try {
      node = this.dht = dht(this.opts)
      this.inet = node.createServer((s) => this.accept(s))
      await this.inet.listen(keys(this.opts.seed))
      if (this.dht !== node || this.stopping) return
      this.announced = true
      shortLinks.sync(this)
      directory.announceRoutes(this)
      this.discoveryError = false
    } catch {
      if (this.dht !== node || this.stopping) return
      this.discoveryError = true
      this.dht = this.inet = null
      if (node) await node.destroy({ force: true }).catch(() => {})
      if (!this.stopping && this.opts.internet)
        this.reannounce = setTimeout(() => this.announce(), 30000).unref()
    }
    this.onRouting?.()
  }
  route() {
    return {
      key: this.key,
      hosts: this.opts.advertise || endpoints(this.opts.port),
      publicDht: !!this.opts.internet,
      ...(this.opts.internet && this.opts.bridge
        ? { bridge: this.opts.bridge }
        : {}),
    }
  }
  makeInvite(
    days = 7,
    uses = 10,
    role = 'member',
    reusable = false,
    shareable = false,
  ) {
    check(
      typeof reusable === 'boolean' &&
        (!reusable || (this.m.owner && !this.opts.secondary)),
      'Reusable invites unavailable',
    )
    check(
      (days === 'never' ||
        (Number.isInteger(days) && days >= 1 && days <= 365)) &&
        Number.isInteger(uses) &&
        uses > 0 &&
        uses <= 500,
      'Invalid invitation limits',
    )
    const code = token()
    const now = Date.now()
    for (const [k, v] of Object.entries(this.m.invites))
      if (!activeInvite(v, now)) delete this.m.invites[k]
    check(
      Object.keys(this.m.invites).length < 100,
      'Too many active invitations',
    )
    const short = shareable && this.opts.internet && !this.delegated
    this.m.invites[code] = {
      uses,
      ...(short && {
        short: true,
        lookup: encode(
          shortLinks.lookup(shortLinks.tokenFor(this.key, code)).publicKey,
        ),
      }),
      ...(reusable && { reusable: true }),
      expires: days === 'never' ? null : now + days * 86400000,
      role: role === 'reader' ? 'reader' : 'member',
    }
    if (reusable) this.rotate()
    this.save()
    const fallback =
      reusable &&
      admission.inviteRoutes(this, code, this.m.invites[code].expires)
    const route = this.route()
    if (short) route.short = 1
    if (this.m.studio?.accent) {
      const preview = {
        name: this.m.name,
        description: this.m.studio.description,
        accent: this.m.studio.accent,
      }
      if (
        invite({ ...route, preview, ...(fallback ? { fallback } : {}) }, code)
          .length < 4096
      )
        route.preview = preview
    }
    if (fallback) {
      const link = invite({ ...route, fallback }, code)
      if (link.length < 4096) return link
    }
    return invite(route, code)
  }
  accept(s) {
    s.on('error', () => {})
    if (
      this.clients.size >= capacity.logical ||
      (!s.gatewayParent &&
        this.clients.size >= capacity.sessions &&
        [...this.clients].filter((x) => !x.gatewayParent).length >=
          capacity.sessions)
    )
      return s.destroy()
    this.clients.add(s)
    s.gnodeMeter = this.traffic
    s.setTimeout(15000)
    s.setKeepAlive(4000)
    const login = setTimeout(() => s.destroy(), 12000)
    let budget = 60,
      time = Date.now()
    s.on('close', () => {
      clearTimeout(login)
      this.clients.delete(s)
      for (const child of s.children?.values() || []) child.destroy()
      if (this.indexBuilder === s) this.indexBuilder = null
      if (s.user && !this.stopping) this.presence()
    })
    s.on('data', (buf) => {
      let rid
      try {
        this.traffic.rx += buf.length
        if (this.traffic.budget && !this.traffic.budget.allow(buf.length))
          return s.destroy()
        if (s.meshChannel) return s.meshChannel(read(buf), buf.length)
        if (!s.user) check(buf.length < 60000)
        const req = read(buf)
        if (
          s.gatewayParent &&
          !require('./mesh-gateway.cjs').authorized(this, s.gatewayParent)
        )
          return s.destroy()
        if (
          s.user &&
          req.meshMux &&
          !this.delegated &&
          !s.gatewayParent &&
          s.offer
        )
          return require('./mesh-gateway.cjs').primary(this, s, req.meshMux)
        if (s.user && typeof req.media === 'string')
          return forward(this, s, req, buf.length)
        budget = Math.min(60, budget + (Date.now() - time) / 200)
        time = Date.now()
        if (
          s !== this.secondary &&
          !(
            s.replay &&
            req.op === 'continueReplay' &&
            req.nonce === s.replay.nonce &&
            buf.length < 256
          )
        )
          budget -=
            req.op === 'parts'
              ? 0.14
              : (s.voice &&
                req.op === 'post' &&
                req.event?.data?.kind === 'signal' &&
                buf.length < 210000
                  ? 0.3
                  : 1) +
                buf.length / 1048576
        check(budget >= 0, 'Too many requests')
        if (s === this.secondary) return this.replicaAck(req)
        check(typeof req.rid === 'string' && req.rid.length <= 32)
        rid = req.rid
        if (!s.user && req.op === 'available') {
          const user = encode(s.remotePublicKey)
          const available =
            req.network === this.key &&
            (this.delegated
              ? this.m.members[user] &&
                this.proof &&
                this.m.version >= req.minVersion
              : (!this.opts.secondary || this.synced) &&
                this.m.sharing.version >= req.minVersion)
          send(s, {
            available: !!available,
            ...(directory.isListed(this) && available
              ? { listed: true, announced: !!this.announced }
              : {}),
          })
          s.end()
          return
        }
        if (!s.user && req.op === 'meshPeer' && this.delegated) {
          this.client.pool.mesh.peer(s, req)
          clearTimeout(login)
          return
        }
        if (!s.user && req.op === 'replica' && !s.gatewayParent) {
          this.attachSecondary(s)
          clearTimeout(login)
          return
        }
        if (this.opts.secondary) {
          if (!this.synced || this.transactions.size >= 64) {
            s.destroy()
            return
          }
          this.batch = []
        }
        if (!s.user) {
          const hello = studio.challenge(this, s, req)
          if (!hello) return
          studio.authorize(this.m, s, encode(s.remotePublicKey))
          if (hello.reserve && this.delegated)
            this.client.pool.mesh.calls.reserve(s, hello)
          else if (hello.meshFeed && this.delegated)
            this.client.pool.mesh.subscribe(s, hello)
          else this.login(s, hello)
          clearTimeout(login)
          return
        }
        if (s.replay) {
          if (
            req.op !== 'continueReplay' ||
            req.nonce !== s.replay.nonce ||
            !this.m.members[s.user] ||
            (this.delegated && !(this.proof?.data.expires > Date.now()))
          )
            return s.destroy()
          studio.authorize(this.m, s, s.user)
          return this.replayPage(s, s.replay)
        }
        if (req.op === 'ping') return this.send(s, { rid, result: true })
        const result = studio.record(this, s, req)
        if (s.user && result !== history.deferred)
          this.send(s, { rid, result: result ?? true })
      } catch (e) {
        const message =
          e instanceof TypeError ? 'Malformed request' : e.message.slice(0, 160)
        if (!s.user) {
          s.end(Buffer.from(JSON.stringify({ reject: message })))
          return
        }
        if (!rid || budget < -5) s.destroy()
        else send(s, { rid, error: message })
      } finally {
        this.commit()
      }
    })
  }
  addMember(user, role) {
    const m = this.m
    if (m.departed) delete m.departed[user]
    if (m.studio?.raid) (this.arrivals ??= []).push(Date.now())
    m.members[user] = { role, historyBefore: Date.now() }
    this.log(user, 'joined')
    const room = m.welcomeRoom
    if (
      user !== m.owner &&
      room &&
      m.channels.some((c) => c.id === room && welcomeChannel(c))
    ) {
      const notices = (m.welcomes ??= [])
      notices.push({ id: token(), room, user, time: Date.now() })
      if (notices.length > 40) notices.shift()
    }
    this.rotate()
  }
  acceptJoin(s, r) {
    const m = this.m
    const host = m.sharing.hosts.find(
      (x) => x.key === r.key && x.user === s.user,
    )
    check(
      host && !this.delegated && !this.opts.secondary,
      'Unauthorized volunteer',
    )
    const user = r.application.data.user
    const p = admission.member(
      this.key,
      admission.policy(this),
      host.key,
      r.application,
    )
    if (m.members[user]) return
    check(
      user !== m.owner && capacity.count(m.members) < capacity.members,
      'Network is full',
    )
    studio.admit(this)
    this.addMember(user, p.role)
    setProfile(m.members[user], profile(p))
    this.save()
    this.broadcast()
  }
  login(s, r) {
    const user = encode(s.remotePublicKey),
      m = this.m
    if (s.gatewayParent) {
      check(user === s.gatewayUser && m.members[user], 'Invalid Mesh session')
      s.meshRoute = s.gatewayParent.offer.key
      s.meshUntil = Date.now() + 15000
    }
    check(!m.bans[user], 'This identity is banned')
    check(!capacity.parked(m.members[user]), 'Test account is parked')
    const p = validatedProfile(user, r.profile, r.stamp)
    check(Number.isSafeInteger(r.after) && r.after >= 0)
    if (!m.members[user]) {
      if (m.departed?.[user] && !r.publicJoin && !r.code) {
        s.end(
          Buffer.from(
            JSON.stringify({ reject: 'Membership ended', left: true }),
          ),
        )
        return
      }
      check(capacity.count(m.members) < capacity.members, 'Network is full')
      let role = 'member'
      if (user !== m.owner && r.publicJoin) {
        check(
          m.owner && r.network === this.key && directory.isListed(this),
          'Network is no longer public',
        )
        studio.admit(this)
        check(
          r.publicJoin === 'join' ||
            (r.publicJoin === 'auto' && !m.departed?.[user]),
          'Membership ended',
        )
      } else if (user !== m.owner) {
        const entry =
          typeof r.code === 'string' &&
          /^[\w-]{24}$/.test(r.code) &&
          m.invites[r.code]
        check(activeInvite(entry), 'Invalid, expired or revoked invitation')
        if (m.owner) studio.admit(this)
        if (!entry.reusable) entry.uses--
        role = entry.role
        if (!m.owner) m.owner = user
      }
      this.addMember(user, role)
    }
    const previous = JSON.stringify(m.members[user])
    setProfile(m.members[user], p, r.stamp)
    if (previous !== JSON.stringify(m.members[user])) {
      this.proof = null
      this.save()
    }
    s.user = user
    s.history = r.history === true
    s.incremental = r.roster === 1
    this.presence(s)
    this.beginReplay(s, r)
  }
  beginReplay(s, r) {
    // Concurrent reconnects share the completed indexes. Only one session
    // builds them, so a cold start cannot allocate a copy per member.
    const cold = !this.delegated && !r.after && !this.indexBuilder
    if (cold && (!this.historyIndex || !this.deliveries)) this.indexBuilder = s
    this.replayPage(s, {
      after: r.after,
      paged: r.replay === 1,
      rebuild: cold && !this.historyIndex ? new Map() : null,
      scan: cold && !this.deliveries ? new Map() : null,
    })
  }
  // A one-use cursor keeps the receiver in control of backpressure. Each
  // page opens a fresh iterator, so concurrent posts join the same replay.
  replayPage(s, page) {
    const { user } = s
    const caughtUp =
      !this.delegated &&
      this.deliveries &&
      (this.deliveries.get(user) || 0) <= page.after
    let count = 0,
      size = 0
    for (const item of caughtUp ? [] : this.db.rows(this.scope, page.after)) {
      if (s.destroying || s.destroyed) return
      if (page.rebuild) history.record(page.rebuild, item)
      if (page.scan) this.trackDelivery(page.scan, item)
      const d = item.event.data
      if (Object.hasOwn(d.boxes, user) && this.allowed(user, d.room)) {
        if (s.gatewayParent && page.paged && !d.room.startsWith('dm:')) {
          send(s.gatewayParent, {
            meshMux: { id: s.gatewayId, history: d.uid },
          })
          send(s, {
            ...require('./mesh-host.cjs').ticket(item),
            replayed: true,
          })
          size += bytes(item).length
          // Wait for all matching bodies before marking this session ready.
          page.barrier = true
        } else if (this.batch) {
          this.send(s, { item })
          size += bytes({ item }).length
        } else {
          const frame = bytes({ item })
          sendFrame(s, frame)
          size += frame.length
        }
      }
      page.after = item.seq
      if (page.paged && (++count >= 64 || size >= 1048576)) {
        page.barrier = false
        s.replay = page
        page.nonce = token()
        this.send(s, { replayMore: page.nonce })
        return
      }
    }
    if (page.barrier) {
      page.barrier = false
      s.replay = page
      page.nonce = token()
      this.send(s, { replayMore: page.nonce })
      return
    }
    s.replay = null
    if (this.indexBuilder === s) this.indexBuilder = null
    if (page.rebuild && !this.historyIndex) this.historyIndex = page.rebuild
    if (page.scan && !this.deliveries) this.deliveries = page.scan
    this.send(s, {
      ready: true,
      mediaReady: true,
      reads: this.delegated
        ? undefined
        : this.db.get('readState:' + this.key + ':' + user) || null,
    })
  }
  trackDelivery(index, item) {
    for (const user of Object.keys(item.event.data.boxes))
      index.set(user, item.seq)
  }
  allowed(user, room) {
    try {
      if (room.startsWith('dm:'))
        return audience(this.m, room, user).includes(user)
      const channel = this.m.channels.find((c) => c.id === room)
      return !!(
        channel &&
        this.m.members[user] &&
        visible(this.m, channel, user)
      )
    } catch {
      return false
    }
  }
  view(user, index = roster.index(this)) {
    const { name, owner, members, channels, bans, invites, audit } = this.m
    const staff = admin(this.m, user)
    const social = (this.m.social || []).filter(
      (x) => x.from === user || x.to === user,
    )
    const people = {}
    const { live, profiles, testAccounts } = index
    for (const [u, p] of profiles) {
      const voice = live.get(u)?.find((room) => this.allowed(user, room))
      people[u] = {
        ...p,
        ...(p.presence !== 'invisible' &&
          live.has(u) &&
          index.games.get(u) && { game: index.games.get(u) }),
        presence:
          live.has(u) && (p.presence !== 'invisible' || u === user)
            ? p.presence
            : 'offline',
        voice,
      }
      if (u !== user) delete people[u].acceptedGuide
      else if (members[u].avatar) people[u].avatar = members[u].avatar
      delete people[u].historyBefore
      if (u !== user) {
        delete people[u].stamp
        if (p.statusUntil && p.statusUntil <= Date.now()) people[u].status = ''
      }
    }
    return {
      key: this.key,
      studio: studio.view(this.m, user),
      name,
      listed: directory.isListed(this),
      internet: !!this.opts.internet,
      photo: this.m.photo || '',
      owner,
      social,
      sharing: {
        ...this.m.sharing,
        meshSupported: !this.opts.secondary,
        dedicated: !!this.opts.dedicated,
        admissionSupported: !this.opts.secondary,
        permanentInvites: true,
        paired: !!this.opts.secondary,
        ready: [...this.clients]
          .filter(
            (c) =>
              c.mirror &&
              c.user &&
              this.m.sharing.hosts.some((x) => x.user === c.user),
          )
          .map((c) => c.user),
      },
      roles: this.m.roles,
      community: this.m.community || {},
      groupMentions: true,
      watchRoles: true,
      history: !!members[user]?.historyBefore && user !== owner,
      members: people,
      ...(testAccounts.length && { testAccounts }),
      channels: channels.filter((c) => visible(this.m, c, user)),
      welcomes: (this.m.welcomes || []).filter(
        (x) =>
          x.time >= (members[user].historyBefore || 0) &&
          members[x.user] &&
          channels.some((c) => c.id === x.room && welcomeChannel(c)),
      ),
      ...(staff
        ? {
            bans,
            invites,
            audit,
            reports: (this.db.get('reports:' + this.key) || []).length,
            welcomeRoom: this.m.welcomeRoom,
          }
        : {}),
    }
  }
  presence(joining) {
    // A reconnect burst should not trigger a full fan-out per socket.
    // A login still gets its own state before any history or ready packet.
    if (this.delegated || this.opts.secondary || this.clients.size < 24)
      return this.broadcast()
    if (joining) this.broadcast(joining)
    if (!this.presenceTimer)
      this.presenceTimer = setTimeout(() => {
        this.presenceTimer = null
        if (!this.stopping) this.broadcast()
      }, 60)
  }
  broadcast(only) {
    if (!only) {
      clearTimeout(this.presenceTimer)
      this.presenceTimer = null
      directory.announceRoutes(this)
    }
    for (const s of this.clients)
      if (
        s.voice &&
        (!this.m.members[s.user] ||
          !this.allowed(s.user, s.voice) ||
          !permission(this.m, s.user, 'voice') ||
          this.m.members[s.user]?.until > Date.now())
      )
        s.voice = null
    const idx = roster.index(this)
    const proof = this.m.sharing.hosts.length
      ? (this.proof ??= hosting.snapshot(this))
      : undefined
    for (const s of only ? [only] : this.clients) {
      if (!s.user || !this.m.members[s.user]) continue
      const state = this.view(s.user, idx)
      roster.sendState(
        this,
        s,
        roster.packet(this, s, state, idx.versions, proof),
      )
    }
  }
  log(user, op, target = '') {
    const actor = this.m.members[user]?.name
    const subject =
      this.m.members[target]?.name ||
      this.m.bans[target] ||
      this.m.roles[target]?.name ||
      this.m.channels.find((c) => c.id === target)?.name
    this.m.audit.unshift({ user, op, target, actor, subject, time: Date.now() })
    this.m.audit.length = Math.min(this.m.audit.length, 150)
  }
  handle(s, r) {
    const u = s.user,
      m = this.m,
      member = m.members[u],
      op = r.op
    check(member, 'Membership required')
    check(
      typeof op === 'string' &&
        op.length <= 16 &&
        (!r.id || (typeof r.id === 'string' && r.id.length <= 32)),
    )
    studio.authorize(m, s, u)
    if (!this.delegated && op === 'mesh')
      return require('./mesh-host.cjs').status(this, s, r)
    if (!this.delegated && op === 'meshRestore') {
      check(
        require('./mesh-gateway.cjs').authorized(this, s) &&
          typeof r.uid === 'string' &&
          s.requestedCopies?.delete(r.uid),
        'Unrequested copy',
      )
      const item = this.db.event(this.scope, r.uid)
      return item && publicChat(m, item.event.data.room)
        ? this.forReplica(item)
        : false
    }
    if (!this.delegated && op === 'meshRepair') {
      const item = typeof r.uid === 'string' && this.db.event(this.scope, r.uid)
      return item?.event.data.boxes[u] && this.allowed(u, item.event.data.room)
        ? item
        : false
    }
    if (op === 'gameActivity') {
      check(
        typeof r.game === 'string' &&
          r.game.length <= 56 &&
          !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(r.game),
      )
      if (s.game !== r.game) {
        s.game = r.game
        this.presence()
      }
      return
    }
    if (op === 'pageProof')
      return require('./page-alias.cjs').authorize(this, s, r)
    if (op === 'devices') return studio.devices(this, s, r)
    if (op === 'watch') return studio.live(this, s, { ...r, action: 'watch' })
    if (op === 'studio') return studio.handle(this, s, r)
    if (op === 'cacheFiles') {
      check(
        !this.delegated &&
          s.mirror &&
          m.sharing.hosts.some((v) => v.user === u),
        'Volunteer before enabling file caching',
      )
      s.cacheFiles = !!r.enable
      return
    }
    if (op === 'parts') return require('./parts.cjs').host(this, s, r)
    if (['report', 'reports', 'resolveReport'].includes(op))
      return require('./moderation.cjs').handle(this, u, r)
    if (op === 'readState')
      return require('./unread.cjs').store(this, s, r.record)
    if (op === 'acceptJoin') return this.acceptJoin(s, r)
    if (op === 'post') return this.post(s, r.event)
    if (op === 'history') return history.request(this, s, r)
    if (op === 'historyReply') return history.reply(this, s, r)
    if (
      ['browse', 'results', 'contribute', 'listing', 'publicCard'].includes(op)
    )
      return directory.handle(this, s, r)
    if (['hosting', 'offer', 'publish', 'withdraw', 'more'].includes(op))
      return hosting.settings(this, s, r)
    if (op === 'merge') return this.merge(s, r.event)
    if (op === 'friend') {
      const v = r.user
      check(isKey(v) && m.members[v] && v !== u, 'Unknown user')
      const list = (m.social ??= [])
      const item = list.find(
        (x) => (x.from === u && x.to === v) || (x.from === v && x.to === u),
      )
      if (r.action === 'remove') {
        m.social = list.filter((x) => x !== item)
        if (item?.offer)
          for (const peer of this.clients)
            if (peer.user === u || peer.user === v)
              this.send(peer, { unfriend: item.offer.data.uid })
      } else if (r.action === 'link') {
        check(
          item?.accepted && (r.offer || r.answer),
          'Accept the friend request first',
        )
        require('./friendship.cjs').attach(this.key, item, u, v, r)
      } else if (r.action === 'accept') {
        check(
          item?.to === u && !item.accepted && !r.offer,
          'No incoming request',
        )
        require('./friendship.cjs').attach(this.key, item, u, v, r)
        item.accepted = true
      } else {
        check(!item && list.length < 500, 'Request already sent or list full')
        const next = { from: u, to: v, note: field(r.note || '', 120) }
        require('./friendship.cjs').attach(this.key, next, u, v, r)
        list.push(next)
      }
      this.save()
      this.broadcast()
      return
    }
    if (op === 'typing') {
      const users = new Set(audience(m, r.room, u))
      for (const c of this.clients)
        if (c.user !== u && users.has(c.user))
          send(c, { typing: u, room: r.room })
      return
    }
    if (op === 'guide' || op === 'flair') {
      if (op === 'guide') {
        community.accept(m, u, r)
        if (r.interests?.length) {
          this.rotate()
          this.log(u, 'Joined interest roles', u)
        }
      } else community.flair(m, u, r)
      this.proof = null
      this.save()
      this.broadcast()
      return
    }
    if (op === 'voice') {
      community.requireRules(m, u, r.room)
      if (r.room) {
        const other = [...this.clients].find(
          (c) => c !== s && c.user === u && c.voice,
        )
        if (other) {
          check(
            r.takeover === true && other.voice === r.room && !s.voice,
            'Leave the call on your other device first',
          )
          check(
            !this.delegated &&
              s.device &&
              other.device &&
              other.device !== s.device &&
              (!m.locks?.[u] ||
                [s.device, other.device].every((k) => m.locks[u].includes(k))),
            'Move calls between two linked native devices on the primary host',
          )
        }
        check(
          permission(m, u, 'voice') && !(member.until > Date.now()),
          'Voice access denied',
        )
        audience(m, r.room, u)
        check(
          r.room.startsWith('dm:') ||
            m.channels.some((x) => x.id === r.room && x.type === 'voice'),
        )
        check(
          [...this.clients].filter(
            (c) => c !== s && c !== other && c.voice === r.room,
          ).length <
            Math.min(
              m.sharing?.mesh || m.mesh ? 16 : 8,
              m.channels.find((x) => x.id === r.room)?.limit || 8,
            ),
          'Call is full',
        )
        if (other) {
          other.voice = null
          for (const peer of this.clients)
            if (
              peer === other ||
              (peer.voice === r.room && this.allowed(peer.user, r.room))
            ) {
              try {
                this.send(peer, { voiceSwitch: { user: u, room: r.room } })
              } catch {
                peer.destroy()
              }
            }
        }
      }
      s.voice = r.room || null
      this.broadcast()
      return
    }
    if (op === 'profile') {
      setProfile(member, validatedProfile(u, r.profile, r.stamp), r.stamp)
      this.proof = null
      this.save()
      this.broadcast()
      return
    }
    if (op === 'leave') check(m.owner !== u, 'Transfer ownership first')
    else check(admin(m, u), 'Administrator permission required')
    let result
    if (op === 'invite')
      result = this.makeInvite(r.days, r.uses, r.role, r.reusable, true)
    else if (op === 'revoke') {
      check(typeof r.code === 'string')
      if (m.invites[r.code]?.reusable) this.rotate()
      delete m.invites[r.code]
    } else if (op === 'customRole' || op === 'updateRole') {
      check(m.owner === u, 'Owner permission required')
      const edit = op === 'updateRole'
      if (edit) check(Object.hasOwn(m.roles, r.id), 'Unknown role')
      check(
        (edit || Object.keys(m.roles).length < 24) &&
          /^#[a-f0-9]{6}$/i.test(r.color),
        'Invalid role or too many roles',
      )
      const name = field(r.name, 32, true)
      check(
        !Object.entries(m.roles).some(
          ([key, x]) => (!edit || key !== r.id) && x.name === name,
        ),
        'Duplicate role',
      )
      check(
        (edit && m.roles[r.id].name === name) ||
          !/^@?(everyone|here)$/i.test(name),
        'This name is reserved for channel mentions',
      )
      result = edit ? r.id : token()
      const oldRole = m.roles[result]
      m.roles[result] = {
        name,
        ...(oldRole?.rank && { rank: oldRole.rank, icon: oldRole.icon }),
        color: r.color,
        post: !!r.post,
        voice: !!r.voice,
        watchPlayback:
          r.watchPlayback === undefined
            ? (oldRole?.watchPlayback ?? oldRole?.voice ?? !!r.voice)
            : r.watchPlayback === true,
      }
      for (const permission of Object.values(mentionPermissions))
        m.roles[result][permission] =
          r[permission] === undefined
            ? oldRole?.[permission] === true
            : r[permission] === true
    } else if (op === 'dropRole') {
      check(
        m.owner === u && Object.hasOwn(m.roles, r.id),
        'Owner permission required',
      )
      for (const [user, p] of Object.entries(m.members)) {
        const ids = roleIds(p)
        if (!ids.includes(r.id)) continue
        const remaining = ids.filter((id) => id !== r.id)
        setRoles(
          p,
          remaining.length
            ? remaining
            : [user === m.owner ? 'member' : 'reader'],
        )
      }
      for (const c of m.channels) if (c.allow === r.id) c.allow = ''
      delete m.roles[r.id]
    } else if (op === 'community') community.settings(m, r, u)
    else if (op === 'automod') require('./moderation.cjs').configure(m, r)
    else if (op === 'expression') community.expression(m, r)
    else if (op === 'networkPhoto') {
      const photo = networkPhoto(r.photo)
      const name = r.name === undefined ? m.name : field(r.name, 48, true)
      if (r.welcomeRoom !== undefined && r.welcomeRoom !== m.welcomeRoom) {
        check(
          r.welcomeRoom === '' ||
            m.channels.some((c) => c.id === r.welcomeRoom && welcomeChannel(c)),
          'Choose an open text channel for welcomes',
        )
        m.welcomeRoom = r.welcomeRoom
        this.log(u, 'welcomeRoom', m.welcomeRoom)
      }
      m.name = name
      m.photo = photo
    } else if (op === 'rename') m.name = field(r.name, 48, true)
    else if (op === 'channel') {
      const c = channel(r.channel)
      check(
        !(c.limit > 8) || !!m.sharing?.mesh,
        'Enable Mesh for more than eight participants',
      )
      check(
        !c.allow ||
          (typeof c.allow === 'string' && Object.hasOwn(m.roles, c.allow)),
        'Unknown role',
      )
      if (r.id) {
        const existing = m.channels.find((x) => x.id === r.id)
        check(existing && existing.type === c.type)
        Object.assign(existing, c)
        result = r.id
      } else {
        check(m.channels.length < 100)
        result = token()
        m.channels.push({ ...c, id: result })
      }
    } else if (op === 'moveChannel') {
      m.channels = require('./order.cjs').moveChannel(m.channels, r)
    } else if (op === 'remove' || op === 'move') {
      const idx = m.channels.findIndex((x) => x.id === r.id)
      check(idx >= 0)
      if (op === 'remove') {
        check(m.channels.length > 1, 'Keep at least one channel')
        m.channels.splice(idx, 1)
      } else {
        const to = idx + (r.up ? -1 : 1)
        check(m.channels[to])
        ;[m.channels[idx], m.channels[to]] = [m.channels[to], m.channels[idx]]
      }
    } else if (op === 'unban') {
      check(isKey(r.user))
      delete m.bans[r.user]
    } else if (
      ['role', 'transfer', 'kick', 'ban', 'timeout', 'leave'].includes(op)
    ) {
      const target = op === 'leave' ? u : r.user
      const ownerChangingOwnRole =
        op === 'role' && u === m.owner && target === u
      check(
        isKey(target) &&
          m.members[target] &&
          (target !== m.owner || ownerChangingOwnRole),
        'Protected or unknown member',
      )
      check(
        u === m.owner ||
          op === 'leave' ||
          (!admin(m, target) && !['role', 'transfer'].includes(op)),
        'Owner permission required',
      )
      if (op === 'role') {
        const person = m.members[target]
        const ids = r.roles === undefined ? [r.role] : r.roles
        check(
          !person.extraRoles?.length || r.roles !== undefined,
          'Update Gnode to manage multiple roles',
        )
        check(
          Array.isArray(ids) &&
            ids.length > 0 &&
            ids.length <= 25 &&
            new Set(ids).size === ids.length &&
            ids.every(
              (id) =>
                typeof id === 'string' &&
                (id === 'admin' ||
                  Object.hasOwn(m.roles, id) ||
                  (ids.length === 1 && (id === 'member' || id === 'reader'))),
            ),
          'Invalid role selection',
        )
        if (r.previousRoles !== undefined)
          check(
            JSON.stringify(r.previousRoles) === JSON.stringify(roleIds(person)),
            'Roles changed on another device. Reopen the editor.',
          )
        setRoles(person, ids)
      } else if (op === 'transfer') {
        m.owner = target
        const custom = (p) =>
          roleIds(p).filter((id) => Object.hasOwn(m.roles, id))
        setRoles(member, ['admin', ...custom(member)])
        const next = custom(m.members[target])
        setRoles(m.members[target], next.length ? next : ['member'])
      } else if (op === 'timeout')
        m.members[target].until = r.clear ? 0 : Date.now() + 600000
      else {
        if (op === 'ban') m.bans[target] = m.members[target].name
        delete m.members[target]
        m.welcomes = m.welcomes?.filter((x) => x.user !== target)
        ;(m.departed ??= {})[target] = true
        m.social = m.social?.filter((x) => x.from !== target && x.to !== target)
        for (const c of this.clients)
          if (c.user === target) {
            if (c === s && op === 'leave')
              this.send(s, { rid: r.rid, result: true })
            c.user = null
            this.send(c, { reject: 'Membership ended', left: op === 'leave' })
            if (!this.batch) c.end()
          }
      }
    } else throw Error('Unknown action')
    if (op === 'remove' || op === 'channel') {
      const ids = new Set(m.channels.filter(welcomeChannel).map((c) => c.id))
      if (!ids.has(m.welcomeRoom)) m.welcomeRoom = ''
      m.welcomes = m.welcomes?.filter((x) => ids.has(x.room))
    }
    if (
      m.community?.start &&
      !m.channels.some(
        (x) =>
          x.id === m.community.start &&
          !x.private &&
          !x.allow &&
          x.type !== 'voice',
      )
    )
      m.community.start = ''
    if (m.community?.interests?.length)
      m.community.interests = m.community.interests.filter((id) =>
        require('./roles.cjs').interestRole(m, id),
      )
    if (!['invite', 'revoke'].includes(op)) this.rotate()
    this.log(
      u,
      op,
      typeof r.user === 'string'
        ? r.user.slice(0, 43)
        : r.id || (['channel', 'customRole'].includes(op) ? result : ''),
    )
    this.save()
    this.broadcast()
    return result
  }
  merge(s, event) {
    const author = event.data.author
    check(
      event.data.kind !== 'signal' &&
        this.m.members[author] &&
        (author === s.user ||
          this.m.sharing.hosts.some((x) => x.user === s.user)),
      'Not a recognized sender or replica',
    )
    return this.post({ user: author }, event)
  }
  post(s, event) {
    const u = s.user,
      m = this.m,
      p = m.members[u]
    const { data: d, sig } = event
    check(
      d.v === 1 &&
        d.author === u &&
        d.network === this.key &&
        typeof d.uid === 'string' &&
        /^[\w-]{24}$/.test(d.uid) &&
        verify(u, d, sig),
      'Invalid signature',
    )
    check(
      typeof d.body === 'string' &&
        typeof d.ref === 'string' &&
        d.ref.length <= 64,
    )
    check(!p.until || p.until <= Date.now(), 'Member timed out')
    require('./mesh-order.cjs').validate(d)
    const users = audience(m, d.room, u)
    const channel = m.channels.find((c) => c.id === d.room)
    const recipients = Object.keys(d.boxes)
    const allowedUsers = new Set(users)
    check(
      recipients.length &&
        recipients.every(
          (x) =>
            allowedUsers.has(x) &&
            typeof d.boxes[x] === 'string' &&
            d.boxes[x].length === 107,
        ),
      'Recipient list changed',
    )
    if (p.bot)
      check(
        !p.bot.paused &&
          !d.room.startsWith('dm:') &&
          p.bot.rooms.includes(d.room),
        'Bot access paused or unavailable',
      )
    if (d.kind === 'signal') {
      check(
        s.voice === d.room && recipients.length === 1 && d.body.length < 200000,
      )
      for (const c of this.clients)
        if (c.voice === d.room && c.user === recipients[0])
          send(c, { signal: event })
      return
    }
    check(recipients.includes(u), 'Missing sender')
    check(
      permission(m, u, 'post') &&
        (channel?.type !== 'announcement' || admin(m, u)),
      'Read-only channel',
    )
    let purgeAt = d.expires
    if (d.expires !== undefined)
      check(
        d.kind === 'message' &&
          Number.isSafeInteger(d.expires) &&
          d.expires > Date.now() &&
          d.expires <= Date.now() + 7 * 86400000 + 60000 &&
          !d.shareText,
        'Message expired',
      )
    if (this.db.event(this.scope, d.uid)) return
    if (d.kind === 'message') {
      const k = u + ':' + d.room
      check(
        admin(m, u) ||
          !channel?.slow ||
          !this.last.has(k) ||
          Date.now() - this.last.get(k) >= channel.slow * 1000,
        'Slow mode is active',
      )
      community.requireRules(m, u, d.room)
      community.rate(this, u, d.room)
      this.last.set(k, Date.now())
    } else {
      check(
        ['edit', 'delete', 'pin', 'reaction', 'vote'].includes(d.kind),
        'Invalid action',
      )
      const original = this.db.event(this.scope, d.ref)?.event.data
      check(
        original?.kind === 'message' &&
          original.room === d.room &&
          (original.boxes[u] ||
            (!this.delegated &&
              original.shareText &&
              history.allowed(
                this,
                u,
                d.room,
                history.index(this).get(d.room)?.byId.get(d.ref),
              ))),
        'Original message unavailable',
      )
      if (original.expires) {
        check(
          original.expires > Date.now() && !d.shareText,
          'Original message expired or private',
        )
        purgeAt = original.expires
      }
      if (d.kind === 'edit' || d.kind === 'delete')
        check(
          original.author === u ||
            (d.kind === 'delete' && channel && admin(m, u)),
          'Only the author can do that',
        )
      if (d.kind === 'pin' && channel)
        check(admin(m, u), 'Administrator permission required')
    }
    const item = {
      event: { data: d, sig },
      time: Date.now(),
      branch: this.delegated,
    }
    if (
      d.shareText === true &&
      (d.kind === 'message' || d.kind === 'edit') &&
      publicChat(m, d.room) &&
      users.length === recipients.length
    )
      item.shareText = true
    // Stamp the sender's permissions on channel posts, independently of
    // the sealed text. The host never needs to know which tags were used.
    if (channel && (d.kind === 'message' || d.kind === 'edit')) {
      const rights = mentionGrants(m, u)
      if (rights.length) item.mentionGrants = rights
    }
    if (
      this.traffic.budget &&
      !this.traffic.budget.allow(0, bytes(item).length + 64)
    )
      throw Error('Hosting limit reached')
    if (purgeAt && !this.delegated) {
      const slot = 'expiry:' + this.key
      const list = this.db.get(slot) || {}
      check(Object.keys(list).length < 4000, 'Timed message limit reached')
      list[d.uid] = purgeAt
      this.db.set(slot, list)
    }
    if (p.bot && d.kind === 'message') {
      p.bot.lastPost = Date.now()
      p.bot.posts = (p.bot.posts || 0) + 1
      this.save()
      this.broadcast()
    }
    this.db.append(this.scope, d.uid, item)
    if (this.traffic.budget) this.traffic.budget.size = null
    item.seq = this.db.event(this.scope, d.uid).seq
    if (this.historyIndex) history.record(this.historyIndex, item)
    if (this.deliveries) this.trackDelivery(this.deliveries, item)
    if (this.synced) send(this.secondary, { event: item })
    this.record?.(item)
    let copy, frame, ticket
    if (!this.delegated && m.sharing.mesh && channel && publicChat(m, d.room)) {
      this.latestCopy = {
        seq: item.seq,
        uid: d.uid,
        hash: require('./mesh-host.cjs').digest(event),
      }
      this.meshLatest = item.seq
      this.db.set('meshLatest:' + this.key, item.seq)
    }
    for (const c of this.clients) {
      if (c.mirror && c.user)
        this.send(c, { copy: (copy ??= this.forReplica(item)) })
      if (!c.replay && c.user && Object.hasOwn(d.boxes, c.user)) {
        if (
          !this.delegated &&
          m.sharing.mesh &&
          c.meshRoute &&
          !this.batch &&
          !d.room.startsWith('dm:') &&
          c.meshUntil > Date.now()
        ) {
          ticket ??= require('./mesh-host.cjs').ticket(item)
          send(c, ticket)
        } else if (this.batch) this.send(c, { item })
        else sendFrame(c, (frame ??= bytes({ item })))
      }
    }
  }
  async stop() {
    clearTimeout(this.presenceTimer)
    clearInterval(this.cleaner)
    this.stopping = true
    shortLinks.stop(this)
    clearTimeout(this.reannounce)
    this.unregister?.()
    clearInterval(this.renewal)
    for (const s of this.clients) s.destroy()
    this.server?.close()
    this.lan?.close()
    if (this.dht) await this.dht.destroy({ force: true })
  }
}
module.exports = Host
