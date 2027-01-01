const roster = require('./roster.cjs')
const { EventEmitter } = require('node:events')
const {
  id,
  token,
  check,
  verify,
  seal,
  open,
  encode,
  decode,
} = require('./crypto.cjs')
const { allowedPacket } = require('./checkpoint.cjs')
const { read, send, dial, dht } = require('./transport.cjs')
const Pool = require('./pool.cjs')
const { application } = require('./admission.cjs')
const recent = require('./recent.cjs')
const { Media } = require('./media.cjs')
const { audience } = require('./rules.cjs')
const accounts = require('./accounts.cjs')
const { roleIds, builtIn, mentionGrants } = require('./roles.cjs')

// Keep the local delivery context alongside the encrypted event so replaying
// history after reconnecting or changing roles never creates a new @here hit.
function deliveryContext(client, item) {
  if (
    !Array.isArray(item.mentionGrants) ||
    item.event.data.room.startsWith('dm:')
  )
    return
  const person = client.meta?.members[client.me]
  return {
    roles: roleIds(person),
    online:
      client.status === 'Connected' &&
      ['online', 'idle', 'busy'].includes(person?.presence),
    own: client.me === item.event.data.author,
  }
}

// Mentions live inside the sealed body. Only accept ordered, non-overlapping
// @name ranges referring to a recipient of this particular event.
function cleanMentions(text, mentions, boxes, rights, delivery) {
  const result = []
  let cursor = 0
  if (!Array.isArray(mentions)) return result
  for (const item of mentions.slice(0, 96)) {
    if (!item) continue
    const { id, start, end, kind } = item
    if (
      typeof id !== 'string' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < cursor ||
      end > text.length ||
      end - start < 2 ||
      end - start > (kind === 'channel' ? 41 : 33) ||
      text[start] !==
        (kind === 'channel'
          ? '#'
          : kind === 'emoji' || kind === 'sticker'
            ? ':'
            : '@') ||
      /[\r\n]/.test(text.slice(start, end))
    )
      continue
    if (['channel', 'emoji', 'sticker'].includes(kind)) {
      if (!/^[\w-]{24}$/.test(id)) continue
      result.push({ kind, id, start, end })
    } else if (kind === undefined) {
      if (id.length !== 43 || !Object.hasOwn(boxes, id)) continue
      result.push({ id, start, end })
    } else {
      if (!delivery || !rights.includes(kind)) continue
      let hit
      if (
        kind === 'role' &&
        (Object.hasOwn(builtIn, id) || /^[\w-]{24}$/.test(id))
      ) {
        hit = delivery.roles.includes(id)
      } else if (
        (kind === 'everyone' || kind === 'here') &&
        id === kind &&
        text.slice(start, end).toLowerCase() === '@' + kind
      ) {
        hit = kind === 'everyone' || delivery.online
      } else continue
      result.push({ id, kind, start, end, hit: hit && !delivery.own })
    }
    cursor = end
  }
  return result
}
function cleanBody(body, item, delivery) {
  const text = typeof body.text === 'string' ? body.text.slice(0, 8000) : ''
  const { file, poll } = body
  const value = { text }
  const files = require('./chat-tools.cjs').attachments(body)
  if (files.length) value.files = files
  if (Number.isSafeInteger(item.event.data.expires))
    value.expires = item.event.data.expires
  const mentions = cleanMentions(
    text,
    body.mentions,
    item.event.data.boxes,
    item.mentionGrants,
    delivery,
  )
  if (mentions.length) value.mentions = mentions
  if (
    file &&
    typeof file.name === 'string' &&
    typeof file.url === 'string' &&
    /^data:[\w.+/-]*;base64,[a-zA-Z0-9+/=]+$/.test(file.url)
  )
    value.file = { name: file.name.slice(0, 160), url: file.url }
  if (Array.isArray(poll) && poll.every((x) => typeof x === 'string'))
    value.poll = poll.slice(0, 10).map((x) => x.slice(0, 128))
  if (typeof body.reply === 'string') value.reply = body.reply.slice(0, 24)
  return value
}
class Client extends EventEmitter {
  constructor(db, seed, profile, route, prefs = {}) {
    super()
    this.db = db
    this.seed = seed
    this.profile = profile
    this.route = route
    this.prefs = prefs
    this.me = id(seed)
    this.key = route.key
    if (db.size && !route.independent && !route.archiveRoom) {
      const slot = 'deviceSeed:' + this.key
      this.deviceSeed = db.get(slot)
      if (!this.deviceSeed) {
        this.deviceSeed = require('./crypto.cjs').newSeed()
        db.set(slot, this.deviceSeed)
      }
    }
    this.scope = 'client:' + this.key
    this.home = this.meta = db.get(this.scope)
    this.pool = new Pool(this)
    this.media = new Media(this)
    this.afterByPeer = db.get('cursors:' + this.key) || {}
    this.pending = db.get('pending:' + this.key) || []
    this.status = 'Offline'
    this.after = 0
    this.messages = new (require('./message-index.cjs'))()
    this.pages = new Map()
    // Keep references to DMs so refreshing the inbox never scans channel history.
    this.directRooms = new Map()
    this.calls = new Map()
    this.attempt = 0
    this.reads = new (require('./unread.cjs').Reads)(this)
    for (const { item, via, delivery } of db.rows(this.scope))
      if (!route.archiveRoom || item.event.data.room === route.archiveRoom)
        this.apply(item, via, delivery)
    if (!route.archiveRoom) this.reads.restored()
    if (this.pending.some((p) => p.event.data.expires))
      require('./chat-tools.cjs').expire(this)
    this.after = Math.max(this.after, db.get('primaryCursor:' + this.key) || 0)
  }
  update(status, error = '') {
    this.status = status
    this.error = error
    this.emit('change')
  }
  profileData() {
    return {
      profile: this.profile,
      stamp: this.revision
        ? accounts.proof(this.seed, this.profile, this.revision)
        : undefined,
    }
  }
  start() {
    this.closed = false
    this.pool
      .resume()
      .then(() => this.connect())
      .catch((e) => this.update('Unavailable', e.message))
    return this
  }
  dial({ target, key }) {
    if (target.gateway && this.pool.mesh)
      return this.pool.mesh.dial(target.gateway)
    return dial(
      target,
      { key },
      this.seed,
      () => (this.dht ??= dht(this.prefs)),
    )
  }
  async connect() {
    if (this.closed) return
    this.update(this.attempt ? 'Reconnecting' : 'Connecting')
    const targets = this.pool.candidates()
    const entry =
      this.pool.next ||
      this.pool.mesh?.preferred?.(targets) ||
      targets[this.attempt % targets.length]
    this.pool.next = null
    const { target, key, host } = entry
    this.delegate = host
    let s
    try {
      if (
        target.dht &&
        !host &&
        this.route.publicJoin &&
        !(this.route.card?.data?.expires > Date.now()) &&
        !(this.lookupAfter > Date.now())
      ) {
        this.lookupAfter = Date.now() + 60000
        const node = (this.dht ??= dht(this.prefs))
        node
          .mutableGet(decode(this.key))
          .then((result) => {
            if (!this.closed && this.route.publicJoin && result) {
              const card = require('./directory.cjs').checked(
                JSON.parse(result.value),
              )
              if (card?.data.key === this.key) this.route.card = card
            }
          })
          .catch(() => {})
      }
      if (entry.reserved?.destroyed || entry.reserved?.destroying) {
        this.migrating = null
        this.activeVoice = null
        this.media.prune(true)
        return this.retry(targets.length)
      }
      s = entry.reserved || (await this.dial(entry))
    } catch {
      if (!this.closed) return this.retry(targets.length)
      return
    }
    s.on('error', () => {})
    if (this.closed) return s.destroy()
    this.s = s
    s.gnodeMeter = this.traffic ??= { tx: 0, rx: 0 }
    let authenticated = false,
      verified = false
    const handshakeLimit = target.gateway
      ? 18000
      : target.web
        ? 62000
        : target.dht
          ? 30000
          : this.pool.proof
            ? 3200
            : 6500
    let timer = setTimeout(() => s.destroy(), handshakeLimit)
    const handoff =
      !target.gateway &&
      this.pool.accelerate &&
      this.pool.proof &&
      setTimeout(() => {
        if (!authenticated && !this.closed && this.s === s)
          this.pool.accelerate(s, entry)
      }, 550)
    s.setKeepAlive(4000)
    s.setTimeout(15000)
    const login = () => {
      if (encode(s.remotePublicKey) !== key) return s.destroy()
      clearTimeout(handoff)
      s.gnodeAuthenticated = true
      authenticated = true
      send(s, {
        op: 'hello',
        roster: 1,
        replay: 1,
        device: this.deviceSeed ? id(this.deviceSeed) : undefined,
        history: !host,
        resumeRoom: entry.reserved ? entry.room : undefined,
        rid: token(),
        ...(host
          ? {
              application: !this.pool.proof?.data.members[this.me]
                ? application(this, host)
                : undefined,
            }
          : this.profileData()),
        code: host ? undefined : this.route.code,
        publicJoin: host ? undefined : this.route.publicJoin,
        network: this.key,
        minVersion: this.pool.proof?.data.version || 0,
        after: host ? this.afterByPeer[key] || 0 : this.after,
      })
    }
    if (entry.reserved) queueMicrotask(login)
    else s.on('connect', login)
    s.on('close', () => {
      clearTimeout(handoff)
      clearTimeout(timer)
      if (this.s !== s) return
      const backup = !this.pool.next && this.pool.mesh?.calls?.take()
      if (backup) {
        this.pool.next = backup
        this.migrating = backup.room
      } else {
        this.migrating = null
        this.activeVoice = null
        this.media.prune(true)
      }
      if (target.gateway && !this.closed && !this.pool.next)
        this.pool.next = targets[0]
      this.pool.disconnected()
      for (const [, cb] of this.calls) cb({ error: 'Disconnected' })
      this.calls.clear()
      if (!this.closed && this.s === s) this.retry(targets.length)
    })
    const assemble = roster.receiver()
    let baseline
    s.on('data', (buf) => {
      this.traffic.rx += buf.length
      let receivingState = true
      try {
        if (!authenticated || this.s !== s || this.closed) return s.destroy()
        let r = assemble(read(buf))
        if (!r) return
        receivingState = !!(r.state || r.delta)
        if (r.deviceChallenge && this.deviceSeed && !verified) {
          const p = r.deviceChallenge
          check(
            p.type === 'gnode-device-v1' &&
              p.network === this.key &&
              p.user === this.me &&
              p.device === id(this.deviceSeed) &&
              /^[\w-]{24}$/.test(p.nonce) &&
              Object.keys(p).length === 5,
          )
          send(s, {
            op: 'deviceProof',
            rid: token(),
            signature: require('./crypto.cjs').sign(this.deviceSeed, p),
          })
          return
        }
        if (r.reject) {
          if (host) return s.destroy()
          if (this.pool.options) this.pool.withdraw().catch(() => {})
          this.pool.proof = null
          this.pool.denied?.()
          this.db.del('proof:' + this.key)
          this.closed = true
          this.update(
            'Denied',
            String(r.reject) +
              (this.deviceSeed && String(r.reject).includes('approved device')
                ? ' Device ID · ' + id(this.deviceSeed)
                : ''),
          )
          if (
            r.left === true ||
            (this.route.publicJoin === 'auto' &&
              r.reject === 'Membership ended')
          )
            this.emit('left')
          s.destroy()
          return
        }
        if (host && r.live) {
          require('./community.cjs').validate(r.proof?.data?.community)
          this.pool.delegated(host, r.proof, r.live, r.joins)
          this.media.prune()
          verified = true
          this.emit('change')
        } else if (!host && (r.state || r.delta)) {
          const delta = !!r.delta
          if (delta) r = roster.apply(this.key, this.me, baseline, r)
          else
            check(
              r.state.key === this.key && verify(this.key, r.state, r.sig),
              'Network signature mismatch',
            )
          require('./community.cjs').validate(r.state.community)
          this.pool.primary(
            r.state,
            r.proof,
            delta && r.transient && baseline.state === this.home,
          )
          this.pool.mesh?.refresh()
          baseline = r
          receivingState = false
          this.friends?.observe(this, r.state)
          const p = r.state.members[this.me]
          if (!p?.voice) this.activeVoice = null
          if (
            p?.stamp?.revision > (this.revision || 0) &&
            accounts.authentic(this.me, p, p.stamp)
          ) {
            this.emit('profile', p, p.stamp.revision)
          }
          this.media.prune()
          verified = true
          this.emit('change')
        } else if (!verified) return s.destroy()
        else if (!host && r.shareHistory) recent.share(this, r.shareHistory)
        else if (r.activity && !host) this.emit('activity', r.activity)
        else if (r.browse) this.emit('browse', r.browse)
        else if (r.media) this.media.receive(r)
        else if (!host && r.workspaceAvailable)
          require('./workspace-sync.cjs').notify(this)
        else if (!host && r.syncAvailable) require('./sync.cjs').receive(this)
        else if (!host && r.partMirror)
          require('./parts.cjs').receive(this, r.partMirror)
        else if (!host && r.meshMux) this.pool.mesh?.downstream?.(r.meshMux)
        else if (r.copy) this.pool.receive(r.copy, host)
        else if (r.copied) this.pool.copied(host)
        else if (r.replayMore && !s.mediaReady) {
          clearTimeout(timer)
          timer = setTimeout(() => s.destroy(), Math.max(15000, handshakeLimit))
          const resume = () =>
            send(s, { op: 'continueReplay', rid: token(), nonce: r.replayMore })
          const delivery = this.pool.mesh?.delivery
          if (target.gateway && delivery?.pending.length)
            delivery.resume = resume
          else resume()
        } else if (r.ready) {
          s.mediaReady = r.mediaReady === true
          clearTimeout(timer)
          this.attempt = 0
          this.via = target.gateway
            ? 'Mesh'
            : target.web
              ? 'WebRTC'
              : target.dht
                ? 'HyperDHT'
                : target.relay || target.bridge
                  ? 'Relay'
                  : target.tor
                    ? 'Tor'
                    : 'TCP'
          if (this.migrating) {
            if (this.meta.members[this.me]?.voice === this.migrating) {
              this.pool.mesh.calls.migrations++
              this.mediaHoldUntil = Date.now() + 3000
              setTimeout(() => this.media.prune(), 3100).unref?.()
            } else {
              this.activeVoice = null
              this.media.prune(true)
            }
            this.migrating = null
          }
          this.connectedAt = Date.now()
          this.update('Connected')
          if (!host && (this.route.publicJoin || this.route.fallback)) {
            // A confirmed membership no longer needs a reusable credential.
            // Never automatically spend it again after removal.
            delete this.route.code
            delete this.route.fallback
            delete this.route.card
            delete this.route.publicJoin
            this.emit('joinedPublic')
          }
          this.reads.connected(host ? undefined : r.reads)
          this.pool.connected(host, target)
          if (!host) {
            require('./sync.cjs').receive(this)
            this.lastWorkspace = null
            require('./workspace-sync.cjs').notify(this)
          }
          this.flush()
        } else if (!host && r.unfriend) {
          this.friends?.revokeTag(r.unfriend, this.key)
        } else if (!host && Object.hasOwn(r, 'reads')) {
          this.reads.receive(r.reads)
        } else if (
          !host &&
          this.pool.mesh &&
          (r.meshTicket || (r.item && this.pool.mesh.delivery.pending.length))
        ) {
          this.pool.mesh.delivery.enqueue(r, s)
        } else if (r.item) {
          this.receiveItem(r.item, host, key)
        } else if (r.voiceSwitch) {
          const { user, room } = r.voiceSwitch
          if (this.activeVoice === room) {
            if (user === this.me) {
              this.activeVoice = null
              this.migrating = null
              this.media.prune(true)
            }
            this.emit('voiceSwitch', { room, user })
          }
        } else if (r.typing) this.emit('typing', r)
        else if (r.signal) {
          const { data } = r.signal
          check(data.kind === 'signal')
          this.emit('signal', {
            from: data.author,
            room: data.room,
            value: this.media.describe(
              data.room,
              data.author,
              open(this.seed, this.key, r.signal),
              false,
            ),
          })
        } else if (r.rid) this.calls.get(r.rid)?.(r)
      } catch (e) {
        if (!verified || this.pool.syncing || host || receivingState)
          s.destroy()
        this.emit('warning', 'Ignored malformed or unauthenticated packet')
      }
    })
  }
  wake() {
    if (this.closed || this.route.independent) return
    if (this.status === 'Offline' && this.timer) {
      clearTimeout(this.timer)
      this.timer = null
      this.start()
      return
    }
    if (
      this.status !== 'Connected' ||
      this.waking ||
      Date.now() - this.lastWake < 2500
    )
      return
    const stream = this.s
    this.lastWake = Date.now()
    this.waking = setTimeout(() => {
      if (!this.closed && this.s === stream && this.status === 'Connected')
        stream.destroy()
    }, 5500)
    // An older host's "unknown request" reply also proves the socket is live.
    const done = () => {
      clearTimeout(this.waking)
      this.waking = null
    }
    this.request('ping').then(done, done)
  }
  retry(n) {
    if (this.closed) return
    this.attempt++
    this.update('Offline', 'Waiting for a host')
    this.timer = setTimeout(
      () => {
        this.timer = null
        this.start()
      },
      this.pool.next ? 0 : require('./mobile-power.cjs').delay(this, n),
    )
  }
  receiveItem(item, host, key) {
    check(Number.isSafeInteger(item.seq) && item.seq > 0)
    const d = item.event.data
    if (item.seq <= (host ? this.afterByPeer[key] || 0 : this.after)) return
    check(
      d.network === this.key &&
        d.boxes[this.me] &&
        verify(d.author, d, item.event.sig),
      'Invalid event',
    )
    if (
      host &&
      !allowedPacket(
        { data: this.pool.active || this.pool.proof.data },
        item,
        this.me,
      )
    )
      return
    if (host && d.author === this.me && !item.receipt)
      this.pool.remember(item.event)
    const delivery = deliveryContext(this, item)
    if (
      this.db.append(this.scope, d.uid, {
        item,
        via: host?.key,
        delivery,
      })
    )
      this.apply(item, host?.key, delivery)
    if (host) {
      this.afterByPeer[key] = item.seq
      this.db.set('cursors:' + this.key, this.afterByPeer)
    } else {
      this.after = item.seq
      this.db.set('primaryCursor:' + this.key, this.after)
      this.db.remove(this.pool.unsent, d.uid)
      this.pool.mesh?.track?.(item)
    }
  }
  apply(item, via, delivery) {
    if (!via) this.after = Math.max(this.after, item.seq)
    try {
      const event = item.event,
        d = event.data,
        body = open(this.seed, this.key, event)
      if (
        ['message', 'edit'].includes(d.kind) &&
        !require('./rules.cjs').admin(this.meta || { members: {} }, this.me) &&
        require('./moderation.cjs').reason(this.meta, d.author, d.room, body)
      )
        return
      const ordering = require('./mesh-order.cjs')
      ordering.observe(this, d)
      const msg = this.messages.get(d.ref)
      if (d.kind === 'message') {
        const m = {
          ...cleanBody(body, item, delivery),
          id: d.uid,
          room: d.room,
          author: d.author,
          time: d.clock ? ordering.stamp(d, item.time)[0] : item.time,
          ...(d.clock && { meshOrder: ordering.stamp(d, item.time) }),
          reactions: {},
          votes: {},
        }
        if (m.expires && m.expires <= Date.now()) {
          this.db.remove?.(this.scope, m.id)
          return
        }
        recent.remember(m, item, body)
        this.messages.set(d.uid, m)
        if (m.expires) require('./chat-tools.cjs').expire(this)
        this.reads.add(m, via ? 0 : item.seq)
        if (d.room.startsWith('dm:')) {
          let thread = this.directRooms.get(d.room)
          if (!thread) {
            thread = { messages: new Map(), latest: m }
            this.directRooms.set(d.room, thread)
          }
          thread.messages.set(m.id, m)
          if (m.time >= thread.latest.time) thread.latest = m
        }
        // A linked device loads the existing timeline from the host. Only
        // messages newer than the source cursor should raise notifications.
        if (
          via ||
          !this.route.historyThrough ||
          item.seq > this.route.historyThrough
        )
          this.emit('message', m)
      } else if (msg && msg.room === d.room) {
        if (
          d.kind === 'edit' &&
          msg.author === d.author &&
          ordering.wins(msg, d, item)
        ) {
          if (msg.expires) {
            this.expiringEdits ??= new Map()
            let refs = this.expiringEdits.get(msg.id)
            if (!refs) this.expiringEdits.set(msg.id, (refs = []))
            refs.push(d.uid)
          }
          const edited = cleanBody(body, item, delivery)
          msg.text = edited.text
          msg.mentions = edited.mentions
          msg.edited = true
          recent.remember(msg, item, body)
        }
        if (
          d.kind === 'delete' &&
          (msg.author === d.author ||
            (!d.room.startsWith('dm:') &&
              this.meta &&
              (this.meta.owner === d.author ||
                this.meta.members[d.author]?.role === 'admin')))
        ) {
          this.messages.delete(msg.id)
          this.reads.pending.delete(msg.id)
          const thread = this.directRooms.get(msg.room)
          if (thread) {
            thread.messages.delete(msg.id)
            if (!thread.messages.size) this.directRooms.delete(msg.room)
            else if (msg === thread.latest) {
              thread.latest = thread.messages.values().next().value
              for (const item of thread.messages.values())
                if (item.time >= thread.latest.time) thread.latest = item
            }
          }
        }
        if (d.kind === 'pin' && ordering.wins(msg, d, item))
          msg.pin = !!body.active
        if (
          d.kind === 'reaction' &&
          typeof body.text === 'string' &&
          (body.text.length <= 16 ||
            (!d.room.startsWith('dm:') && /^:gnode:[\w-]{24}$/.test(body.text)))
        ) {
          if (!ordering.wins(msg, d, item, body.text)) return
          const set = new Set(
            Object.hasOwn(msg.reactions, body.text)
              ? msg.reactions[body.text]
              : [],
          )
          if (body.active) set.add(d.author)
          else set.delete(d.author)
          msg.reactions = { ...msg.reactions, [body.text]: [...set] }
        }
        if (
          d.kind === 'vote' &&
          Number.isInteger(body.index) &&
          ordering.wins(msg, d, item)
        )
          msg.votes[d.author] = body.index
      }
      this.emit('change')
    } catch {
      this.emit('warning', 'Unreadable event')
    }
  }
  // Only the signed Network state can add these rows. Chat payloads
  // cannot impersonate a join or trigger a new-message notification.
  timeline(room) {
    const messages = require('./mesh-order.cjs').sort(
      this.messages.inRoom(room),
    )
    const welcomes = (this.meta?.welcomes || []).filter(
      (x) => x.room === room && this.meta.members[x.user],
    )
    for (const x of welcomes) {
      const name = this.meta.members[x.user].name
      const row = {
        id: x.id,
        room,
        author: x.user,
        time: x.time,
        join: true,
        text: 'Welcome, ' + name + '!',
      }
      const index = messages.findIndex((m) => m.time > x.time)
      if (index === -1) messages.push(row)
      else messages.splice(index, 0, row)
    }
    return messages
  }
  history(room, older = false) {
    return recent.page(this, room, older)
  }
  request(op, args = {}) {
    if (op === 'meshAdmin')
      args = {
        decision: require('./mesh-grants.cjs').create(
          this,
          args.action,
          args.target,
        ),
      }
    if (op === 'transferPart') return require('./parts.cjs').client(this, args)
    if (op === 'pageAlias')
      return require('./page-alias.cjs').manage(this, args)
    if (op === 'syncDevice') return require('./sync.cjs').run(this, args)
    if (op === 'report') args = require('./moderation.cjs').report(this, args)
    if (op === 'friend' && this.friends) args = this.friends.prepare(this, args)
    if (op === 'voice' && !args.room) this.media.prune(true)
    return new Promise((resolve, reject) => {
      check(this.status === 'Connected', 'Network is offline')
      const rid = token()
      const timeout = setTimeout(() => {
        this.calls.delete(rid)
        reject(Error('Request timed out'))
      }, 15000)
      this.calls.set(rid, (r) => {
        this.calls.delete(rid)
        clearTimeout(timeout)
        if (!r.error && op === 'voice') {
          this.activeVoice = args.room
          this.pool.mesh?.calls?.tick()
        }
        r.error
          ? reject(Error(r.error))
          : resolve(
              op === 'reports'
                ? require('./moderation.cjs').list(this, r.result)
                : r.result,
            )
      })
      send(this.s, { ...args, op, rid })
    })
  }
  signal(room, to, value) {
    value = this.media.describe(room, to, value, true)
    return this.request('post', {
      event: seal(this.seed, this.key, room, 'signal', '', [to], value),
    })
  }
  post(room, body, kind = 'message', ref = '') {
    check(this.meta && this.status !== 'Denied', 'Join a Network first')
    check(this.pending.length < 100, 'Outbox full')
    if (['message', 'edit'].includes(kind)) {
      const why = require('./moderation.cjs').reason(
        this.meta,
        this.me,
        room,
        body,
      )
      check(!why, why + ' · Review this Network’s AutoMod rules')
    }
    const users = audience(this.meta, room, this.me)
    // Someone may have lost access between drafting and sending.
    if (Array.isArray(body?.mentions)) {
      const rights = mentionGrants(this.meta, this.me)
      const mentions = body.mentions.filter((tag) => {
        if (!tag?.kind) return users.includes(tag?.id)
        if (tag.kind === 'channel')
          return (
            !room.startsWith('dm:') &&
            this.meta.channels.some(
              (x) => x.id === tag.id && x.type !== 'voice',
            )
          )
        if (tag.kind === 'emoji' || tag.kind === 'sticker')
          return (
            !room.startsWith('dm:') &&
            this.meta.community?.assets?.some(
              (x) => x.id === tag.id && x.kind === tag.kind,
            )
          )
        check(
          !room.startsWith('dm:') &&
            this.meta.groupMentions &&
            rights.includes(tag.kind),
          'You do not have permission to use this group mention.',
        )
        if (tag.kind === 'role')
          check(
            typeof tag.id === 'string' &&
              (Object.hasOwn(builtIn, tag.id) ||
                Object.hasOwn(this.meta.roles, tag.id)),
            'Mentioned role no longer exists',
          )
        return true
      })
      body = { ...body, mentions }
    }
    if (body?.expires)
      check(
        kind === 'message' &&
          Number.isSafeInteger(body.expires) &&
          body.expires > Date.now() &&
          body.expires <= Date.now() + 7 * 86400000,
        'Invalid expiry',
      )
    const shareText =
      !body?.expires &&
      !this.messages.get(ref)?.expires &&
      (kind === 'message' || kind === 'edit') &&
      recent.publicChat(this.meta, room) &&
      typeof body?.text === 'string' &&
      !!body.text.trim() &&
      body.text.length <= 8000
    const event = seal(
      this.seed,
      this.key,
      room,
      kind,
      ref,
      users,
      body,
      shareText,
      this.meta.sharing?.mesh && !room.startsWith('dm:')
        ? require('./mesh-order.cjs').next(this)
        : undefined,
    )
    check(event.data.body.length < 8200000, 'Attachment too large')
    this.pending.push({ event })
    this.savePending()
    if (event.data.expires) require('./chat-tools.cjs').expire(this)
    this.flush()
    return event.data.uid
  }
  savePending() {
    this.db.set('pending:' + this.key, this.pending)
    this.emit('change')
  }
  async flush() {
    if (this.sending) return
    const stream = this.s
    this.sending = true
    try {
      while (!this.closed && this.status === 'Connected') {
        const p = this.pending.find((x) => !x.failed)
        if (!p) break
        try {
          const viaStandby = !!this.delegate
          await this.request('post', { event: p.event })
          if (viaStandby) this.pool.remember(p.event)
          this.pending = this.pending.filter((x) => x !== p)
        } catch (e) {
          if (
            this.status !== 'Connected' ||
            this.closed ||
            stream !== this.s ||
            stream?.destroying ||
            stream?.destroyed
          )
            break
          p.failed = e.message
          this.emit('warning', e.message)
        }
        this.savePending()
      }
    } finally {
      this.sending = false
      if (!this.closed && stream !== this.s && this.status === 'Connected')
        this.flush()
    }
  }
  outbox() {
    return this.pending.map(({ event, failed }) => ({
      ...cleanBody(
        open(this.seed, this.key, event),
        { event, mentionGrants: mentionGrants(this.meta, this.me) },
        { own: true, roles: [] },
      ),
      id: event.data.uid,
      room: event.data.room,
      author: this.me,
      time: 0,
      kind: event.data.kind,
      failed,
      pending: true,
    }))
  }
  async stop() {
    this.media.prune(true)
    this.closed = true
    clearTimeout(this.expiryTimer)
    clearTimeout(this.waking)
    clearTimeout(this.workspaceTimer)
    clearTimeout(this.syncTimer)
    clearTimeout(this.reads.timer)
    clearTimeout(this.timer)
    this.s?.destroy()
    this.update('Offline')
    await this.pool.stop()
    if (this.dht) {
      await this.dht.destroy({ force: true })
      this.dht = null
    }
  }
}
module.exports = Client
