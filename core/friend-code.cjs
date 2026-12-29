// A one-use, in-memory invitation. The DHT locates a temporary public key.
// Both accounts sign this particular Noise handshake before saving a contact.
const {
  check,
  id,
  isKey,
  keys,
  newSeed,
  token,
  encode,
  decode,
  sign,
  verify,
} = require('./crypto.cjs')
const { send, read } = require('./transport.cjs')
const { profile } = require('./rules.cjs')
const prefix = 'gnode://friend/'
class FriendCode {
  constructor(owner) {
    this.owner = owner
    this.state = {}
    this.sockets = new Set()
  }
  update(state) {
    this.state = state
    this.owner.changed()
  }
  clear(state = {}) {
    clearTimeout(this.timer)
    this.session = null
    this.server?.close().catch(() => {})
    this.server = null
    for (const s of this.sockets) s.destroy()
    this.sockets.clear()
    this.update(state)
  }
  track(s, session) {
    this.sockets.add(s)
    s.on('error', () => {})
    s.once('close', () => {
      this.sockets.delete(s)
      if (
        this.session === session &&
        (session.socket === s || session.outgoing)
      )
        this.clear({ error: 'Connection closed. Ask for a new friend code.' })
    })
    s.setKeepAlive(5000)
    s.setTimeout(30000)
  }
  proof(session, s, kind, extra = {}) {
    const { seed, profile: p } = this.owner.identity
    const data = {
      kind,
      channel: encode(s.handshakeHash),
      code: session.code,
      account: id(seed),
      name: p.name,
      ...extra,
    }
    return { data, sig: sign(seed, data) }
  }
  checkProof(session, s, buf, kind) {
    check(
      this.session === session &&
        session.expires > Date.now() &&
        buf.length < 4096,
    )
    const { data, sig } = read(buf)
    check(
      data.kind === kind &&
        data.channel === encode(s.handshakeHash) &&
        data.code === session.code &&
        verify(data.account, data, sig),
    )
    this.owner.canAdd(data.account)
    return { user: data.account, profile: profile({ name: data.name }) }
  }
  async run({ action, code, request, trusted }) {
    if (action === 'cancel') return this.clear()
    check(
      trusted === true,
      'Confirm IP sharing with this trusted friend first.',
    )
    const owner = this.owner
    check(
      owner.enabled,
      'Enable independent friend DMs and Internet discovery in Standard mode first.',
    )
    if (action === 'accept') {
      const session = this.session
      check(
        session?.request &&
          request === session.request &&
          session.expires > Date.now(),
        'Friend request expired.',
      )
      const { socket: s, contact } = session
      owner.canAdd(contact.user)
      const link = { secret: newSeed(), tag: token(), network: session.host }
      check(
        send(s, this.proof(session, s, 'gnode-code-accept-v1', link)),
        'Friend disconnected.',
      )
      this.sockets.delete(s)
      s.end()
      this.finish({ ...contact, ...link })
      return
    }
    check(!this.session, 'Finish or cancel the current friend request first.')
    const me = id(owner.identity.seed)
    const expires = Date.now() + 10 * 60 * 1000
    const node = owner.discovery()
    if (action === 'generate') {
      const pair = keys(newSeed())
      const session = (this.session = {
        expires,
        host: me,
        code: prefix + encode(pair.publicKey) + '.' + me + '.' + token(),
      })
      this.timeout(session)
      this.update({ status: 'Preparing your code…' })
      try {
        const server = (this.server = node.createServer((s) => {
          if (
            this.session !== session ||
            session.socket ||
            this.sockets.size >= 6
          ) {
            s.on('error', () => {})
            return s.destroy()
          }
          this.track(s, session)
          s.once('data', (buf) => {
            try {
              check(!session.socket)
              session.contact = this.checkProof(
                session,
                s,
                buf,
                'gnode-code-request-v1',
              )
              session.socket = s
              session.request = token()
              this.update({
                request: session.request,
                name: session.contact.profile.name,
                user: session.contact.user,
                expires,
              })
            } catch {
              s.destroy()
            }
          })
        }))
        await server.listen(pair)
        if (this.session === session && !session.socket)
          this.update({ code: session.code, expires })
      } catch {
        if (this.session === session)
          this.clear({
            error:
              'Could not create a code. Check your connection and try again.',
          })
      }
      return
    }
    check(
      action === 'redeem' &&
        typeof code === 'string' &&
        code.startsWith(prefix) &&
        code.length < 180,
      'Paste a Gnode friend code.',
    )
    const parts = code.slice(prefix.length).split('.')
    const [key, host, nonce] = parts
    check(
      parts.length === 3 &&
        isKey(key) &&
        isKey(host) &&
        /^[\w-]{24}$/.test(nonce),
      'Invalid friend code.',
    )
    owner.canAdd(host)
    const s = node.connect(decode(key), { keyPair: keys(newSeed()) })
    const session = (this.session = { code, expires, host, outgoing: true })
    this.track(s, session)
    this.timeout(session)
    this.update({ status: 'Connecting to your friend…' })
    s.once('connect', () => {
      if (this.session !== session) return
      try {
        send(s, this.proof(session, s, 'gnode-code-request-v1'))
        this.update({ status: 'Waiting for your friend to accept…' })
      } catch {
        s.destroy()
      }
    })
    s.once('data', (buf) => {
      try {
        const contact = this.checkProof(session, s, buf, 'gnode-code-accept-v1')
        const {
          data: { network, secret, tag },
        } = read(buf)
        check(
          contact.user === host &&
            network === host &&
            isKey(secret) &&
            /^[\w-]{24}$/.test(tag),
        )
        this.finish({ ...contact, network, secret, tag })
      } catch {
        s.destroy()
      }
    })
  }
  timeout(session) {
    this.timer = setTimeout(() => {
      if (this.session === session)
        this.clear({ error: 'Friend code expired. Create a new one.' })
    }, session.expires - Date.now())
  }
  finish(contact) {
    this.owner.remember(contact, true)
    const c = this.owner.add(contact)
    check(c, 'Could not save this friend.')
    this.owner.save()
    this.clear({
      ready: { key: c.key, room: c.room, name: contact.profile.name },
    })
  }
}
module.exports = FriendCode
