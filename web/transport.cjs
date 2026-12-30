const { EventEmitter } = require('events')
const {
  id,
  token,
  newSeed,
  sign,
  open,
  seal,
  check,
  isKey,
  decode,
} = require('../core/crypto.cjs')
const { wire, connection, code, parseCode } = require('../ui/pairing.js')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function exchange(data) {
  const r = await fetch('./connect.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(9500),
  })
  if (!r.ok) throw Error('Web connection service unavailable')
  return r.json()
}
async function dial(target, { key }, seed) {
  const user = id(seed),
    sid = token()
  const socket = new EventEmitter()
  let send, timeout
  const close = () => {
    if (socket.destroyed) return
    socket.destroyed = true
    clearTimeout(timeout)
    session.end()
    socket.emit('close')
  }
  const session = connection(
    !location.hostname.match(/^(localhost|127\.0\.0\.1)$/),
    close,
  )
  const pc = session.pc
  const channel = pc.createDataChannel('gnode-member')
  socket.setKeepAlive = socket.setTimeout = () => {}
  socket.destroy = close
  socket.write = (b) => {
    send(b.toString())
    return true
  }
  socket.remotePublicKey = decode(key)
  const start = async () => {
    const offer = await code(pc, true)
    if (socket.destroyed) return
    // Bind the real account to this one-use return address inside the sealed body.
    const ephemeral = newSeed(),
      expires = Date.now() + 70000
    const proofOfIdentity = sign(seed, {
      kind: 'web-login',
      key,
      sid,
      reply: id(ephemeral),
      offer,
      expires,
      ...(target.network ? { network: target.network } : {}),
    })
    const packet = seal(ephemeral, key, sid, 'web-offer', '', [key], {
      offer,
      expires,
      user,
      proofOfIdentity,
    })
    const result = await exchange({ action: 'offer', key, sid, packet })
    if (!result.ok) throw Error()
    if (result.community) target.onCommunity?.(result.community)
    for (let i = 0; i < (target.quick ? 9 : 20) && !socket.destroyed; i++) {
      await sleep(i < 4 ? 1200 : 2000)
      const { packet: answer } = await exchange({ action: 'read', key, sid })
      if (!answer) continue
      check(
        answer.data.author === key &&
          answer.data.room === sid &&
          answer.data.kind === 'web-answer',
      )
      const proof = open(ephemeral, key, answer)
      check(proof.offer === packet.data.uid && proof.user === user)
      await pc.setRemoteDescription(parseCode(proof.answer, 'answer'))
      return
    }
    close()
  }
  channel.onopen = () => {
    if (socket.destroyed) return
    clearTimeout(timeout)
    send = wire(
      channel,
      (p) => {
        if (typeof p !== 'string' || p.length > 9 * 1024 * 1024) return close()
        socket.emit('data', Buffer.from(p))
      },
      close,
    )
    socket.emit('connect')
  }
  timeout = setTimeout(close, target.quick ? 23000 : 52000)
  setTimeout(() => start().catch(close), 0)
  return socket
}
function parse(link) {
  check(
    typeof link === 'string' &&
      link.length < 4096 &&
      /^gnode:\/\/join\/[\w-]+\/?$/.test(link),
    'Paste a Gnode invite',
  )
  const data = JSON.parse(decode(link.slice(13).replace(/\/$/, '')))
  const publicNetwork = require('../core/public-page.cjs').publicRoute(
    data,
    isKey,
  )
  if (publicNetwork) return { ...publicNetwork, internet: true }
  check(isKey(data.key) && /^[\w-]{24}$/.test(data.code), 'Invalid invitation')
  return {
    key: data.key,
    code: data.code,
    ...(data.fallback && { fallback: data.fallback }),
    hosts: [],
    publicDht: true,
    internet: true,
  }
}
module.exports = {
  dial,
  parse,
  send: (s, r) => s.write(Buffer.from(JSON.stringify(r))),
  read: (b) => JSON.parse(b),
}
