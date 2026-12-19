const net = require('node:net')
const { randomInt } = require('node:crypto')
const { once } = require('node:events')
const {
  check,
  newSeed,
  token,
  id,
  keys,
  encode,
  decode,
  bytes,
  isKey,
} = require('./crypto.cjs')
const { Noise, endpoints, dht, dial, send, read } = require('./transport.cjs')
const { validate } = require('./accounts.cjs')

const prefix = 'gnode://device/'
function parseLink(link) {
  try {
    check(
      typeof link === 'string' && link.startsWith(prefix) && link.length < 2048,
    )
    const { key, hosts, secret, internet } = JSON.parse(
      decode(link.slice(prefix.length)),
    )
    check(
      isKey(key) && typeof secret === 'string' && /^[\w-]{24}$/.test(secret),
    )
    check(Array.isArray(hosts) && hosts.length && hosts.length <= 9)
    const targets = hosts.map(({ host, port }) => {
      check(
        net.isIPv4(host) && Number.isInteger(port) && port > 0 && port <= 65535,
      )
      return { host, port }
    })
    return { key, targets, secret, internet: internet === true }
  } catch {
    throw Error('Paste a device link from Settings on your other device.')
  }
}

// Pair over a short-lived separately keyed Noise connection. A link only
// allows requesting access. The existing device must enter the code first.
class Linking {
  constructor(notify, exportAccount, discovery = {}) {
    this.discovery = discovery
    this.notify = notify
    this.exportAccount = exportAccount
    this.state = { stage: 'idle' }
  }
  show(stage, extra = {}) {
    this.state = { stage, ...extra }
    this.notify()
  }
  cancel(stage = 'idle', extra = {}) {
    const session = this.session
    this.session = null
    if (session) {
      clearTimeout(session.timer)
      session.server?.close()
      for (const s of session.sockets) s.destroy()
      session.node?.destroy({ force: true }).catch(() => {})
    }
    this.show(stage, extra)
  }
  begin() {
    this.cancel('connecting')
    const ctx = (this.session = { seed: newSeed(), sockets: new Set() })
    ctx.timer = setTimeout(
      () => this.fail(ctx, 'Device link expired. Create another link.'),
      180000,
    )
    ctx.timer.unref()
    return ctx
  }
  fail(ctx, message = 'Link interrupted. Start again on both devices.') {
    if (this.session === ctx) this.cancel('error', { message })
  }
  watch(ctx, s, handler) {
    if (this.session !== ctx || ctx.sockets.size >= 8) return s.destroy()
    ctx.sockets.add(s)
    s.on('error', () => {})
    s.on('close', () => {
      ctx.sockets.delete(s)
      if (ctx.peer === s) this.fail(ctx)
    })
    s.setTimeout(15000)
    s.setKeepAlive(4000)
    s.on('data', (buf) => {
      if (this.session !== ctx || buf.length > 196608) return s.destroy()
      try {
        handler(read(buf))
      } catch {
        s.destroy()
      }
    })
  }
  async offer(internet) {
    const ctx = this.begin()
    const secret = token()
    const accept = (s) =>
      this.watch(ctx, s, (msg) => {
        if (!ctx.peer && msg.request === secret) {
          ctx.peer = s
          ctx.code = String(randomInt(10000000, 100000000))
          send(s, { code: ctx.code })
          this.show('verify')
        } else if (ctx.peer === s && ctx.sent && msg.received === true) {
          this.cancel('done')
        } else s.destroy()
      })
    try {
      ctx.server = net.createServer((raw) => {
        raw.on('error', () => {})
        accept(new Noise(false, raw, { keyPair: keys(ctx.seed) }))
      })
      ctx.server.maxConnections = 8
      ctx.server.listen(0, '0.0.0.0')
      await once(ctx.server, 'listening')
      if (ctx !== this.session) return
      ctx.server.on('error', () => this.fail(ctx))
      const hosts = endpoints(ctx.server.address().port)
      if (internet) {
        ctx.node = dht(this.discovery)
        const server = ctx.node.createServer(accept)
        await server.listen(keys(ctx.seed))
        if (ctx !== this.session || ctx.peer) return
      }
      const link =
        prefix + encode(bytes({ key: id(ctx.seed), hosts, secret, internet }))
      this.show('offer', { link })
    } catch {
      this.fail(
        ctx,
        'Could not start linking. Check connectivity or try local pairing.',
      )
    }
  }
  async receive(link, internet) {
    const route = parseLink(link)
    const ctx = this.begin()
    const targets = route.targets.filter((t) => t.host !== '127.0.0.1')
    if (internet && route.internet) targets.splice(1, 0, { dht: true })
    targets.push(...route.targets.filter((t) => t.host === '127.0.0.1'))
    const next = async () => {
      if (ctx !== this.session || ctx.peer || ctx.data) return
      const target = targets.shift()
      if (!target)
        return this.fail(
          ctx,
          'Device unreachable. Try the same Wi-Fi or enable Internet pairing on both devices.',
        )
      let s
      try {
        s = await dial(
          target,
          route,
          ctx.seed,
          () => (ctx.node ??= dht(this.discovery)),
        )
      } catch {
        return next()
      }
      if (ctx !== this.session) return s.destroy()
      const timeout = setTimeout(() => s.destroy(), target.dht ? 25000 : 2700)
      s.once('connect', () => {
        if (ctx !== this.session || encode(s.remotePublicKey) !== route.key)
          return s.destroy()
        send(s, { request: route.secret })
      })
      s.once('close', () => {
        clearTimeout(timeout)
        if (!ctx.peer) next()
      })
      this.watch(ctx, s, (msg) => {
        check(!ctx.data)
        if (!ctx.peer) {
          check(
            typeof msg.code === 'string' &&
              /^\d{8}$/.test(msg.code) &&
              encode(s.remotePublicKey) === route.key,
          )
          clearTimeout(timeout)
          ctx.peer = s
          this.show('code', { code: msg.code })
        } else {
          check(ctx.peer === s && !ctx.data)
          ctx.data = validate(msg.account)
          ctx.peer = null
          // Detach the peer before acknowledging. A close cannot discard the review.
          send(s, { received: true })
          const { seed, profile, routes } = ctx.data
          this.show('review', {
            name: profile.name,
            key: id(seed),
            count: routes.length,
            online: routes.some((r) => r.publicDht),
          })
        }
      })
    }
    await next()
  }
  approve(code) {
    const ctx = this.session
    check(
      ctx?.peer && !ctx.sent && this.state.stage === 'verify',
      'No device is waiting',
    )
    if (ctx.code !== code)
      return this.fail(
        ctx,
        'Code did not match. No access granted. Create another link.',
      )
    const account = this.exportAccount()
    check(
      bytes(account).length < 190000,
      'Too much Network information to link',
    )
    ctx.sent = true
    this.show('sending')
    send(ctx.peer, { account })
  }
  take() {
    check(this.state.stage === 'review' && this.session?.data, 'Link expired')
    const data = this.session.data
    this.cancel()
    return data
  }
  run({ action, link, internet, code }, canShare, standard = true) {
    if (action === 'cancel') return this.cancel()
    check(standard, 'Use Standard connection mode to link devices')
    if (action === 'offer') {
      check(canShare, 'No active account')
      return this.offer(internet === true)
    }
    if (action === 'receive')
      return this.receive(link?.trim(), internet === true)
    if (action === 'approve' && canShare) return this.approve(code)
    throw Error('Invalid linking action')
  }
}
module.exports = Linking
