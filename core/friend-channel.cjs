// A friend connection is separate from the Network roster. The rendezvous
// topic comes from a random, sealed invitation. Transport IDs rotate at
// startup. Both ends prove account ownership on this exact Noise stream.
const { createHash } = require('node:crypto')
const {
  bytes,
  check,
  token,
  newSeed,
  keys,
  encode,
  lock,
  unlock,
  open,
  sign,
  verify,
} = require('./crypto.cjs')
const Client = require('./client.cjs')
const { profile } = require('./rules.cjs')
const { roomFor } = require('./friendship.cjs')
const { send, read } = require('./transport.cjs')
const digest = (...x) => createHash('sha256').update(bytes(x)).digest()
const valid = (x) => typeof x === 'string' && /^[\w-]{24}$/.test(x)
class FriendChannel extends Client {
  constructor(db, identity, contact) {
    const key = 'friend:' + contact.tag
    super(db, identity.seed, identity.profile, { key, independent: true })
    this.identity = identity
    this.user = contact.user
    this.group = contact.group
    this.ids = this.group || [this.me, this.user]
    this.room = this.group
      ? 'dm:' + this.group.join(',')
      : roomFor(this.me, this.user)
    this.contact = contact
    this.saved = new Map()
    this.topic = digest('gnode-friend-topic-v1', contact.secret)
    this.auth = digest('gnode-friend-auth-v1', contact.secret)
    this.peers = new Set()
    this.dialing = new Set()
    this.cursor = db.get('friendCursor:' + key) || {}
    this.log = db.get('friendLog:' + key) || token()
    db.set('friendLog:' + key, this.log)
    this.meta = {
      name: this.group ? 'Direct group' : 'Direct',
      key,
      independent: true,
      group: !!this.group,
      channels: [],
      roles: {},
      members: {
        [this.me]: { ...identity.profile, role: 'member' },
        ...Object.fromEntries(
          this.ids
            .filter((u) => u !== this.me)
            .map((u) => [
              u,
              {
                ...(this.group ? { name: contact.names[u] } : contact.profile),
                role: 'member',
                presence: 'offline',
              },
            ]),
        ),
      },
      social: this.group
        ? []
        : [{ from: this.me, to: this.user, accepted: true }],
    }
    this.on('read', () => {
      for (const s of this.peers)
        if (s.same) send(s, { marks: this.reads.snapshot() })
    })
    this.flush(this.pending)
  }
  post(room, ...args) {
    check(this.trusted, 'Trust this connection on this device first.')
    check(!this.closed && room === this.room, 'Friend connection unavailable')
    return super.post(room, ...args)
  }
  history() {}
  // Project existing encrypted local history on demand. Never place former
  // Network messages in the independent log sent to other devices.
  *archived(clients) {
    for (const [key, name] of this.contact.former || []) {
      if (clients.has(key)) continue
      if (!this.saved.has(key)) {
        const local = new Client(this.db, this.seed, this.profile, {
          key,
          archiveRoom: this.room,
        })
        this.saved.set(
          key,
          local.directRooms.get(this.room)?.messages || new Map(),
        )
      }
      for (const msg of this.saved.get(key).values())
        yield { ...msg, archived: true, sourceName: name }
    }
  }
  discard(uid) {
    if (!this.pending.some((p) => p.event.data.uid === uid)) return
    this.pending = this.pending.filter((p) => p.event.data.uid !== uid)
    this.db.remove(this.scope, uid)
    this.messages.delete(uid)
    const thread = this.directRooms.get(this.room)
    if (thread) {
      thread.messages.delete(uid)
      if (!thread.messages.size) this.directRooms.delete(this.room)
      else if (thread.latest.id === uid)
        thread.latest = [...thread.messages.values()].at(-1)
    }
    this.savePending()
    for (const s of this.peers) this.pump(s)
  }
  // Live frames are never appended to the message log. Older friends
  // don't understand the extra frames, so negotiate support in the proof.
  mediaSocket(user) {
    return [...this.peers].find(
      (s) => s.account === user && s.voice && !s.destroyed,
    )
  }
  signal(room, to, value) {
    check(
      this.activeVoice === this.room && room === this.room && to !== this.me,
    )
    const s = this.mediaSocket(to)
    check(s, 'Friend has left the call.')
    const v = this.media.describe(room, to, value, true)
    check(bytes(v).length < 131072)
    send(s, { signal: v })
  }
  async request(op, args = {}) {
    if (op === 'voice') {
      const { room } = args
      const sockets = [...this.peers].filter((s) => !s.same && s.directCalls)
      if (room)
        check(
          room === this.room && sockets.length,
          'Your friend needs to be online with an updated app.',
        )
      this.activeVoice = room || null
      this.meta.members[this.me].voice = this.activeVoice
      if (!room) this.media.prune(true)
      for (const s of sockets) send(s, { voice: !!room })
      this.emit('change')
      return
    }
    if (op === 'watch') {
      check(
        this.activeVoice === this.room && args.room === this.room,
        'Join the call first',
      )
      const watch = require('./watch.cjs')(args.command, args.time)
      const targets = [...this.peers].filter(
        (s) => s.watch && s.voice && !s.same,
      )
      check(targets.length, 'Ask a friend with an updated app to join the call')
      for (const peer of targets) send(peer, { watch })
      return
    }
    if (op === 'typing') return
    if (
      !this.group &&
      op === 'friend' &&
      args.action === 'remove' &&
      args.user === this.user
    )
      return this.disconnectFriend()
    throw Error('Select a shared Network for this action.')
  }
  // The local append is durable before transmission. Only a friend's device
  // can clear a pending message, never another device of our own.
  flush(batch = this.pending.slice(-1)) {
    for (const { event } of batch) this.append({ event, time: Date.now() })
    this.mail?.submit(this)
  }
  append(item) {
    const uid = item.event.data.uid
    if (!this.db.append(this.scope, uid, { item, via: 'friend' })) return
    this.apply(item, 'friend')
    for (const s of this.peers) this.pump(s)
  }
  pump(s) {
    if (s.busy || s.after === undefined || s.destroyed) return
    const rows = this.db.rows(this.scope, s.after)
    const row = rows.next().value
    rows.return?.()
    if (!row) return
    // Keep queued sends on the originating device until delivered. A linked
    // device must not relay a message that the sender can still discard.
    if (
      s.same &&
      this.pending.some((p) => p.event.data.uid === row.item.event.data.uid)
    )
      return
    s.busy = { seq: row.seq, uid: row.item.event.data.uid }
    if (!send(s, { item: row.item, seq: row.seq })) s.destroy()
  }
  receive(s, r) {
    if (r.mail && !this.group) return this.mail?.receive(this, s, r.mail)
    if (r.remove && !this.group && !s.same) return this.disconnectFriend(false)
    if (r.groupInvite || r.groupReceived) return this.groups.receive(this, s, r)
    if (typeof r.voice === 'boolean' && !s.same && s.directCalls) {
      s.voice = r.voice
      this.refresh()
      return
    }
    if (r.watch) {
      if (!s.same && s.voice && s.watch && this.activeVoice === this.room)
        this.emit('activity', {
          type: 'watch',
          room: this.room,
          from: s.account,
          ...require('./watch.cjs')(r.watch.command, r.watch.time),
        })
      return
    }
    if (r.signal || r.media) {
      if (
        !this.activeVoice ||
        !s.voice ||
        s.same ||
        this.mediaSocket(s.account)?.log !== s.log
      )
        return
      if (r.media)
        return this.media.receive({ from: s.account, media: r.media })
      check(bytes(r.signal).length < 131072)
      this.emit('signal', {
        from: s.account,
        room: this.room,
        value: this.media.describe(this.room, s.account, r.signal, false),
      })
      return
    }
    if (r.marks && s.same) {
      const before = JSON.stringify(this.reads.snapshot())
      this.reads.merge(r.marks)
      if (JSON.stringify(this.reads.snapshot()) !== before) {
        this.reads.save()
        this.emit('change')
      }
    } else if (
      Number.isSafeInteger(r.after) &&
      r.after >= 0 &&
      s.after === undefined
    ) {
      s.after = r.after
      this.pump(s)
    } else if (r.item) {
      const { item, seq } = r,
        d = item.event?.data
      check(
        Number.isSafeInteger(seq) &&
          seq > 0 &&
          Number.isSafeInteger(item.time) &&
          item.time > 0 &&
          d?.network === this.key &&
          d.room === this.room &&
          valid(d.uid) &&
          this.ids.includes(d.author) &&
          this.ids.every((u) => d.boxes?.[u]) &&
          Object.keys(d.boxes).length === this.ids.length &&
          ['message', 'edit', 'delete', 'reaction', 'vote', 'pin'].includes(
            d.kind,
          ) &&
          (d.kind === 'message' || valid(d.ref)),
      )
      open(this.seed, this.key, item.event)
      this.append({ event: item.event, time: item.time })
      this.cursor[s.log] = seq
      this.cursor = Object.fromEntries(Object.entries(this.cursor).slice(-32))
      this.db.set('friendCursor:' + this.key, this.cursor)
      send(s, { ack: seq })
    } else if (s.busy && r.ack === s.busy.seq) {
      if (
        !s.same &&
        this.pending.some((p) => p.event.data.uid === s.busy.uid)
      ) {
        this.pending = this.pending.filter(
          (p) => p.event.data.uid !== s.busy.uid,
        )
        this.savePending()
        for (const peer of this.peers) if (peer.same) this.pump(peer)
      }
      s.after = r.ack
      s.busy = null
      this.pump(s)
    } else throw Error('Invalid frame')
  }
  attach(s, pair) {
    s.on('error', () => {})
    if (this.pair !== pair || this.peers.size >= (this.group ? 32 : 12))
      return s.destroy()
    s.setKeepAlive(5000)
    s.setTimeout(25000)
    const timer = setTimeout(() => s.destroy(), 18000)
    const hello = () => {
      if (!s.handshakeHash || this.pair !== pair) return s.destroy()
      const proof = {
        kind: 'gnode-friend-session-v1',
        key: this.key,
        channel: encode(s.handshakeHash),
        sender: encode(pair.publicKey),
        account: this.me,
        log: this.log,
        profile: this.identity.profile,
        room: this.room,
        directCalls: true,
        watch: true,
        mailCap: !this.group,
      }
      s.write(lock(this.auth, bytes({ proof, sig: sign(this.seed, proof) })))
    }
    s.on('close', () => {
      clearTimeout(timer)
      if (this.peers.delete(s)) this.refresh()
    })
    s.on('data', (buf) => {
      try {
        check(this.pair === pair && !this.closed)
        if (this.peers.has(s)) return this.receive(s, read(buf))
        check(buf.length < 60000)
        const { proof, sig } = JSON.parse(unlock(this.auth, buf))
        check(
          proof.kind === 'gnode-friend-session-v1' &&
            proof.key === this.key &&
            proof.channel === encode(s.handshakeHash) &&
            proof.sender === encode(s.remotePublicKey) &&
            proof.sender !== encode(pair.publicKey) &&
            this.ids.includes(proof.account) &&
            (!this.group || proof.room === this.room) &&
            valid(proof.log) &&
            verify(proof.account, proof, sig),
        )
        s.account = proof.account
        s.same = proof.account === this.me
        s.mailCap = proof.mailCap === true && !this.group
        s.mediaReady = s.directCalls = proof.directCalls === true && !s.same
        s.watch = proof.watch === true && s.directCalls
        s.log = this.group ? proof.account + '.' + proof.log : proof.log
        if (!s.same) {
          const p = profile(proof.profile)
          this.meta.members[s.account] = { ...p, role: 'member' }
          if (this.group) this.contact.names[s.account] = p.name
          else this.contact.profile = p
          this.emit('contact')
        }
        clearTimeout(timer)
        this.peers.add(s)
        this.refresh()
        send(s, { after: this.cursor[s.log] || 0 })
        if (s.same) send(s, { marks: this.reads.snapshot() })
        if (s.directCalls && this.activeVoice) send(s, { voice: true })
        this.groups.sync(this, s)
        if (s.mailCap) this.mail?.sync(this, s)
      } catch {
        s.destroy()
      }
    })
    if (s.handshakeHash) hello()
    else s.once('connect', hello)
  }
  refresh() {
    const live = [...this.peers].some((s) => !s.same)
    for (const u of this.ids) {
      if (u === this.me) continue
      const person = this.meta.members[u]
      if (![...this.peers].some((s) => s.account === u))
        person.presence = 'offline'
      person.voice = this.mediaSocket(u) ? this.room : null
    }
    this.meta.callReady = [...this.peers].some((s) => s.directCalls)
    this.media.prune()
    this.update(
      live ? 'Connected' : 'Offline',
      live
        ? ''
        : this.group
          ? 'Messages queue until another group member connects.'
          : 'Messages queue on this device until your friend connects.',
    )
  }
  async listen(node, interval) {
    if (!this.trusted || this.pair || this.closed) return
    const pair = (this.pair = keys(newSeed()))
    const tick = async () => {
      if (this.pair !== pair) return
      try {
        if (!this.listener) {
          const listener = node.createServer((s) => this.attach(s, pair))
          await listener.listen(pair)
          if (this.pair !== pair) return listener.close().catch(() => {})
          this.listener = listener
        }
        for await (const { peers } of node.announce(this.topic, pair, [], {
          lookup: true,
        })) {
          if (this.pair !== pair) return
          for (const { publicKey } of peers) {
            const peer = encode(publicKey)
            if (
              publicKey.equals(pair.publicKey) ||
              this.dialing.has(peer) ||
              this.dialing.size >= (this.group ? 32 : 12) ||
              [...this.peers].some((s) => s.remotePublicKey.equals(publicKey))
            )
              continue
            const socket = node.connect(publicKey, { keyPair: pair })
            this.dialing.add(peer)
            socket.once('close', () => this.dialing.delete(peer))
            this.attach(socket, pair)
          }
        }
      } catch {
        /* A private discovery topic can be temporarily unreachable. */
      }
      if (this.pair === pair)
        this.timer = setTimeout(
          tick,
          interval || (this.peers.size && !this.group ? 90000 : 20000),
        )
    }
    await tick()
  }
  pause() {
    this.activeVoice = null
    this.meta.members[this.me].voice = null
    this.media.prune(true)
    this.pair = null
    clearTimeout(this.timer)
    this.listener?.close().catch(() => {})
    this.listener = null
    for (const s of this.peers) s.destroy()
    this.peers.clear()
    this.dialing.clear()
    this.refresh()
  }
  stop() {
    this.closed = true
    this.pause()
  }
}
module.exports = FriendChannel
