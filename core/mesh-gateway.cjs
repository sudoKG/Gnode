// The volunteer switches opaque Noise bytes between two authenticated links.
// Only the end points run the ordinary primary/member protocol inside them.
const Noise = require('@hyperswarm/secret-stream')
const { keys, check, token } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const capacity = require('./capacity.cjs')
const chunk = 96 * 1024
function stream(client, seed) {
  const s = new Noise(client, null, { keyPair: keys(seed) })
  s.on('error', () => {})
  return s
}
function bind(s, write) {
  s.rawStream.on('data', (data) => {
    for (let i = 0; i < data.length && !s.destroying; i += chunk)
      write(Buffer.from(data.subarray(i, i + chunk)).toString('base64'))
  })
}
function valid(data) {
  return (
    typeof data === 'string' &&
    data.length > 0 &&
    data.length <= (chunk * 4) / 3
  )
}
function input(s, data) {
  if (!s || s.destroyed || s.destroying) return
  if (!valid(data) || s.rawStream._writableState.buffered > 10 * 1048576)
    return s.destroy()
  s.rawStream.write(Buffer.from(data, 'base64'))
}
function authorized(h, parent) {
  const p = h.m.sharing
  return (
    !h.delegated &&
    !h.opts.secondary &&
    !parent.gatewayParent &&
    !parent.destroying &&
    !parent.destroyed &&
    !!parent.mirror &&
    !!p.mesh &&
    p.hosts.some(
      (x) =>
        x.user === parent.user &&
        x.key === parent.offer?.key &&
        x.mesh === 1 &&
        x.gateway === 1,
    )
  )
}
function primary(h, parent, { id, open, data, close }) {
  check(typeof id === 'string' && /^[\w-]{24}$/.test(id))
  const children = (parent.children ??= new Map())
  const child = children.get(id)
  const reply = (packet) => send(parent, { meshMux: { id, ...packet } })
  if (close) return child?.destroy()
  if (child) return input(child, data)
  if (!open) return
  const now = Date.now()
  if (!parent.windowStart || now - parent.windowStart > 10000) {
    parent.windowStart = now
    parent.starts = 0
  }
  if (
    ++parent.starts > 80 ||
    !authorized(h, parent) ||
    typeof open !== 'string' ||
    !Object.hasOwn(h.m.members, open) ||
    open === h.m.owner ||
    open === parent.user ||
    children.size >= 64 ||
    h.clients.size >= capacity.logical
  )
    return reply({ close: 1 })
  const s = stream(false, h.opts.seed)
  s.gatewayParent = parent
  s.gatewayUser = open
  s.gatewayId = id
  s.viaBridge = true
  children.set(id, s)
  s.once('close', () => {
    children.delete(id)
    reply({ close: 1 })
  })
  h.accept(s)
  bind(s, (data) => reply({ data }))
}
// Bind the upstream stream ID locally. A subscriber never nominates another
// member or chooses an existing stream on the volunteer's primary link.
function attach(mesh, s) {
  const parent = mesh.c.s,
    id = token()
  const forward = (packet) => send(parent, { meshMux: { id, ...packet } })
  mesh.tunnels ??= new Map()
  mesh.tunnels.set(id, s)
  s.once('close', () => {
    mesh.tunnels.delete(id)
    forward({ close: 1 })
  })
  s.forwardBytes = (data) => {
    check(mesh.c.s === parent && valid(data))
    forward({ data })
  }
  forward({ open: s.feed })
}
function downstream(mesh, { id, close, data, history }) {
  const s = mesh.tunnels?.get(id)
  if (!s || s.destroyed || s.destroying) return
  if (close || !mesh.serving || !mesh.feeds.has(s)) return s.destroy()
  if (history) {
    const p = mesh.pool,
      row = p.db.event(p.copy, history)
    if (!row) return
    const { event } = row,
      d = event.data
    if (
      d.boxes[s.feed] &&
      !d.room.startsWith('dm:') &&
      p.listener.allowed(s.feed, d.room)
    ) {
      send(s, { event })
      mesh.delivered++
    }
    return
  }
  if (!valid(data)) return s.destroy()
  send(s, { tunnel: data })
}
module.exports = {
  stream,
  bind,
  input,
  authorized,
  primary,
  attach,
  downstream,
}
