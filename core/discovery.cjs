const dgram = require('node:dgram')
const { once } = require('node:events')
const { verify, sign, token } = require('./crypto.cjs')
const { parse, invite } = require('./transport.cjs')
const { activeInvite } = require('./invites.cjs')
const PORT = 45823
async function advertise(host, port = PORT, bind = '0.0.0.0') {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
  let last = 0,
    code
  socket.bind(port, bind)
  await once(socket, 'listening')
  socket.on('error', () => {})
  socket.on('message', (buf, peer) => {
    if (
      buf.length !== 32 ||
      Date.now() - last < 200 ||
      buf.subarray(0, 8).toString() !== 'GNODE-V1'
    )
      return
    last = Date.now()
    try {
      const current = host.m.invites[code]
      if (!activeInvite(current, last))
        code = parse(host.makeInvite(1, 50)).code
      const data = {
        nonce: buf.subarray(8).toString(),
        name: host.m.name,
        key: host.key,
        code,
        port: host.opts.port,
      }
      socket.send(
        Buffer.from(JSON.stringify({ data, sig: sign(host.opts.seed, data) })),
        peer.port,
        peer.address,
      )
    } catch {}
  })
  return socket
}
async function discover(port = PORT, target = '255.255.255.255') {
  const socket = dgram.createSocket('udp4'),
    nonce = token(),
    results = new Map()
  socket.bind(0)
  await once(socket, 'listening')
  socket.on('error', () => {})
  socket.setBroadcast(true)
  socket.on('message', (buf, peer) => {
    if (buf.length > 1024 || results.size >= 32) return
    try {
      const { data, sig } = JSON.parse(buf)
      if (
        data.nonce !== nonce ||
        typeof data.name !== 'string' ||
        data.name.length > 48 ||
        !verify(data.key, data, sig)
      )
        return
      const link = invite(
        { key: data.key, hosts: [{ host: peer.address, port: data.port }] },
        data.code,
      )
      parse(link)
      results.set(data.key, { link, name: data.name, key: data.key })
    } catch {}
  })
  socket.send(Buffer.from('GNODE-V1' + nonce), port, target)
  await new Promise((r) => setTimeout(r, 1100))
  socket.close()
  return [...results.values()]
}
module.exports = { advertise, discover }
