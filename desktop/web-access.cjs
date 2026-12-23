const { EventEmitter } = require('node:events')
const {
  check,
  open,
  seal,
  verify,
  isKey,
  decode,
} = require('../core/crypto.cjs')

class MemberSocket extends EventEmitter {
  constructor(user, send, close) {
    super()
    this.remotePublicKey = decode(user)
    this.send = send
    this.close = close
  }
  setKeepAlive() {}
  setTimeout() {}
  write(buf) {
    if (this.destroyed) return false
    this.send(buf.toString())
    return true
  }
  end(buf) {
    if (buf) this.write(buf)
    this.destroy()
  }
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.emit('close')
    this.close()
  }
}
// Only authenticated, sealed browser offers enter the normal Host login path.
// The website cannot authorize a member or consume a private invitation.
class WebAccess {
  constructor(
    hosts,
    emit,
    enabled,
    endpoint = 'https://gnode.chat/app/connect.php',
  ) {
    this.hosts = hosts
    this.emit = emit
    this.enabled = enabled
    this.endpoint = endpoint
    this.sessions = new Map()
    this.seen = new Map()
  }
  async exchange(data) {
    const response = await fetch(this.endpoint, {
      method: 'POST',
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    })
    check(response.ok, 'Browser connection service unavailable')
    return response.json()
  }
  clear() {
    for (const s of this.sessions.values()) this.close(s.sid)
  }
  close(sid) {
    const s = this.sessions.get(sid)
    if (!s) return
    this.sessions.delete(sid)
    clearTimeout(s.timeout)
    s.socket?.destroy()
    this.emit('memberClosed', sid)
  }
  async poll(key) {
    const host = this.hosts.get(key)
    if (!host || !this.enabled(host)) return []
    const { offers } = await this.exchange({ action: 'poll', key })
    if (this.hosts.get(key) !== host || !this.enabled(host)) return []
    const result = []
    for (const [sid, time] of this.seen)
      if (time < Date.now()) this.seen.delete(sid)
    for (const { sid, packet } of offers.slice(0, 24)) {
      if (
        this.sessions.size >= 20 ||
        this.seen.has(sid) ||
        this.sessions.has(sid) ||
        !/^[-\w]{24}$/.test(sid)
      )
        continue
      try {
        const reply = packet.data.author
        check(
          isKey(reply) &&
            packet.data.room === sid &&
            packet.data.kind === 'web-offer',
        )
        const { offer, expires, user, proofOfIdentity } = open(
          host.opts.seed,
          key,
          packet,
        )
        check(
          isKey(user) &&
            !host.m.bans[user] &&
            verify(
              user,
              { kind: 'web-login', key, sid, reply, offer, expires },
              proofOfIdentity,
            ),
        )
        check(
          typeof offer === 'string' &&
            offer.length < 22000 &&
            Number.isSafeInteger(expires) &&
            expires > Date.now() &&
            expires <= Date.now() + 120000,
        )
        this.seen.set(sid, expires)
        this.sessions.set(sid, {
          host,
          key,
          sid,
          user,
          reply,
          uid: packet.data.uid,
          timeout: setTimeout(() => this.close(sid), 35000),
        })
        result.push({ offer, sid })
      } catch {}
    }
    return result
  }
  async run({ action, key, sid, value }) {
    if (action === 'poll') return this.poll(key)
    if (action === 'close') return this.close(sid)
    const s = this.sessions.get(sid)
    if (!s || this.hosts.get(s.key) !== s.host || !this.enabled(s.host))
      return this.close(sid)
    if (action === 'answer') {
      check(!s.sent && typeof value === 'string' && value.length <= 22000)
      s.sent = true
      const packet = seal(
        s.host.opts.seed,
        s.key,
        sid,
        'web-answer',
        '',
        [s.reply],
        { offer: s.uid, user: s.user, answer: value },
      )
      await this.exchange({ action, key: s.key, sid, packet })
    } else if (action === 'ready') {
      check(s.sent && !s.socket)
      clearTimeout(s.timeout)
      s.socket = new MemberSocket(
        s.user,
        (data) => this.emit('memberData', { sid, data }),
        () => this.close(sid),
      )
      s.host.accept(s.socket)
    } else if (action === 'data') {
      check(
        typeof value === 'string' &&
          value.length <= 9 * 1024 * 1024 &&
          s.socket,
      )
      s.socket.emit('data', Buffer.from(value))
    }
  }
}
module.exports = WebAccess
