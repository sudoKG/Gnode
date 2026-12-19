const { EventEmitter } = require('node:events')
const { id, token, check, verify, seal, open, encode } = require('./crypto.cjs')
const { allowedPacket } = require('./hosting.cjs')
const { read, send, dial, dht } = require('./transport.cjs')
const Pool = require('./pool.cjs')
const { Media } = require('./media.cjs')
const { audience } = require('./rules.cjs')
const accounts = require('./accounts.cjs')
function cleanBody(body) {
  const text = typeof body.text === 'string' ? body.text.slice(0, 8000) : ''
  const { file, poll } = body
  const value = { text }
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
    this.scope = 'client:' + this.key
    this.home = this.meta = db.get(this.scope)
    this.pool = new Pool(this)
    this.media = new Media(this)
    this.afterByPeer = db.get('cursors:' + this.key) || {}
    this.pending = db.get('pending:' + this.key) || []
    this.status = 'Offline'
    this.after = 0
    this.messages = new Map()
    // Keep references to DMs so refreshing the inbox never scans channel history.
    this.directRooms = new Map()
    this.calls = new Map()
    this.attempt = 0
    for (const { item, via } of db.rows(this.scope)) this.apply(item, via)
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
    const entry = this.pool.next || targets[this.attempt % targets.length]
    this.pool.next = null
    const { target, key, host } = entry
    this.delegate = host
    let s
    try {
      s = await this.dial(entry)
    } catch {
      if (!this.closed) return this.retry(targets.length)
      return
    }
    s.on('error', () => {})
    if (this.closed) return s.destroy()
    this.s = s
    let authenticated = false,
      verified = false
    const timer = setTimeout(
      () => s.destroy(),
      target.dht ? 30000 : this.pool.proof ? 3200 : 6500,
    )
    s.setKeepAlive(4000)
    s.setTimeout(15000)
    s.on('connect', () => {
      if (encode(s.remotePublicKey) !== key) return s.destroy()
      authenticated = true
      send(s, {
        op: 'hello',
        rid: token(),
        ...(host ? {} : this.profileData()),
        code: host ? undefined : this.route.code,
        publicJoin: host ? undefined : this.route.publicJoin,
        network: this.key,
        minVersion: this.pool.proof?.data.version || 0,
        after: host ? this.afterByPeer[key] || 0 : this.after,
      })
    })
    s.on('close', () => {
      clearTimeout(timer)
      if (this.s !== s) return
      this.activeVoice = null
      this.media.prune(true)
      this.pool.disconnected()
      for (const [, cb] of this.calls) cb({ error: 'Disconnected' })
      this.calls.clear()
      if (!this.closed && this.s === s) this.retry(targets.length)
    })
    s.on('data', (buf) => {
      try {
        if (!authenticated || this.s !== s || this.closed) return s.destroy()
        const r = read(buf)
        if (r.reject) {
          if (host) return s.destroy()
          if (this.pool.options) this.pool.withdraw().catch(() => {})
          this.pool.proof = null
          this.db.del('proof:' + this.key)
          this.closed = true
          this.update('Denied', String(r.reject))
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
          this.pool.delegated(host, r.proof, r.live)
          this.media.prune()
          verified = true
          this.emit('change')
        } else if (!host && r.state) {
          check(
            r.state.key === this.key && verify(this.key, r.state, r.sig),
            'Network signature mismatch',
          )
          this.pool.primary(r.state, r.proof)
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
        else if (r.browse) this.emit('browse', r.browse)
        else if (r.media) this.media.receive(r)
        else if (r.copy) this.pool.receive(r.copy, host)
        else if (r.copied) this.pool.copied(host)
        else if (r.ready) {
          s.mediaReady = r.mediaReady === true
          clearTimeout(timer)
          this.attempt = 0
          this.via = target.dht
            ? 'HyperDHT'
            : target.relay || target.bridge
              ? 'Relay'
              : target.tor
                ? 'Tor'
                : 'TCP'
          this.update('Connected')
          if (!host && this.route.publicJoin) {
            delete this.route.publicJoin
            this.emit('joinedPublic')
          }
          this.pool.connected(host, target)
          this.flush()
        } else if (r.item) {
          const item = r.item
          check(Number.isSafeInteger(item.seq) && item.seq > 0)
          const d = item.event.data
          if (item.seq <= (host ? this.afterByPeer[key] || 0 : this.after))
            return
          check(
            d.network === this.key &&
              d.boxes[this.me] &&
              verify(d.author, d, item.event.sig),
            'Invalid event',
          )
          if (host && !allowedPacket(this.pool.proof, item, this.me)) return
          if (host && d.author === this.me && !item.receipt)
            this.pool.remember(item.event)
          if (this.db.append(this.scope, d.uid, { item, via: host?.key }))
            this.apply(item, host?.key)
          if (host) {
            this.afterByPeer[key] = item.seq
            this.db.set('cursors:' + this.key, this.afterByPeer)
          } else {
            this.after = item.seq
            this.db.set('primaryCursor:' + this.key, this.after)
            this.db.remove(this.pool.unsent, d.uid)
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
        if (!verified || this.pool.syncing || host) s.destroy()
        this.emit('warning', 'Ignored malformed or unauthenticated packet')
      }
    })
  }
  retry(n) {
    if (this.closed) return
    this.attempt++
    this.update('Offline', 'Waiting for a host')
    this.timer = setTimeout(
      () => this.start(),
      this.attempt % n
        ? 150
        : Math.min(12000, 700 * 2 ** Math.min(4, this.attempt / n - 1)),
    )
  }
  apply(item, via) {
    if (!via) this.after = Math.max(this.after, item.seq)
    try {
      const event = item.event,
        d = event.data,
        body = open(this.seed, this.key, event)
      const msg = this.messages.get(d.ref)
      if (d.kind === 'message') {
        const m = {
          ...cleanBody(body),
          id: d.uid,
          room: d.room,
          author: d.author,
          time: item.time,
          reactions: {},
          votes: {},
        }
        this.messages.set(d.uid, m)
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
        if (d.kind === 'edit' && msg.author === d.author) {
          msg.text = cleanBody(body).text
          msg.edited = true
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
        if (d.kind === 'pin') msg.pin = !!body.active
        if (
          d.kind === 'reaction' &&
          typeof body.text === 'string' &&
          body.text.length <= 16
        ) {
          const set = new Set(
            Object.hasOwn(msg.reactions, body.text)
              ? msg.reactions[body.text]
              : [],
          )
          if (body.active) set.add(d.author)
          else set.delete(d.author)
          msg.reactions = { ...msg.reactions, [body.text]: [...set] }
        }
        if (d.kind === 'vote' && Number.isInteger(body.index))
          msg.votes[d.author] = body.index
      }
      this.emit('change')
    } catch {
      this.emit('warning', 'Unreadable event')
    }
  }
  request(op, args = {}) {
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
        if (!r.error && op === 'voice') this.activeVoice = args.room
        r.error ? reject(Error(r.error)) : resolve(r.result)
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
    const users = audience(this.meta, room, this.me)
    const event = seal(this.seed, this.key, room, kind, ref, users, body)
    check(event.data.body.length < 8200000, 'Attachment too large')
    this.pending.push({ event })
    this.savePending()
    this.flush()
    return event.data.uid
  }
  savePending() {
    this.db.set('pending:' + this.key, this.pending)
    this.emit('change')
  }
  async flush() {
    if (this.sending) return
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
          if (this.status !== 'Connected' || this.closed) break
          p.failed = e.message
          this.emit('warning', e.message)
        }
        this.savePending()
      }
    } finally {
      this.sending = false
    }
  }
  outbox() {
    return this.pending.map(({ event, failed }) => ({
      ...cleanBody(open(this.seed, this.key, event)),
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
