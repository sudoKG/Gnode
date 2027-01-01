const { check, verify, token, open } = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const files = () => require('./parts.cjs')
const stamp = (network, packet, count, until) => [
  'gnode-file-v1',
  network,
  packet.sig,
  count,
  until,
]
const valid = (key) => typeof key === 'string' && /^[\w-]{24}$/.test(key)
const cache = (m) =>
  m.serving && m.pool.options?.cacheFiles && !m.pool.budget.held
function read(m, key, index, other) {
  const f = files().prune(m.c)[key]
  if (
    !f ||
    f.next <= index ||
    f.room.startsWith('dm:') ||
    !m.pool.listener.allowed(other, f.room)
  )
    return
  const row = m.c.db.event(
    'volunteerFiles:' + m.c.key + ':' + key,
    key + '.' + index,
  )
  if (row?.stamp && row.packet.data.boxes[other])
    return {
      key,
      index,
      count: f.count,
      until: f.until,
      packet: row.packet,
      stamp: row.stamp,
    }
}
// Share only with originally addressed volunteers. Advertise counts, then
// fetch one missing signed chunk at a time, respecting local cache quotas.
function offer(m, s, other) {
  if (!cache(m) || !s.files) return
  const list = []
  for (const [key, f] of Object.entries(files().prune(m.c)))
    if (read(m, key, 0, other)) list.push({ key, next: f.next })
  if (list.length) send(s, { fileList: list })
}
function pull(m, s) {
  if (
    !cache(m) ||
    s.destroyed ||
    s.destroying ||
    !s.files ||
    s.fetching?.until > Date.now()
  )
    return
  const all = files().prune(m.c)
  for (const { key, next } of s.catalog || []) {
    if (
      !valid(key) ||
      !Number.isInteger(next) ||
      next < 1 ||
      next > files().MAX
    )
      continue
    const index = all[key]?.next || 0
    if (index >= next) continue
    s.fetching = { key, index, until: Date.now() + 10000 }
    send(s, { fileWant: { key, index } })
    return
  }
}
function peer(m, s, other, msg) {
  if (!cache(m) || !s.files) return
  if (msg.fileList) {
    check(Array.isArray(msg.fileList) && msg.fileList.length <= 30)
    s.catalog = msg.fileList.filter((x) => valid(x?.key))
    return pull(m, s)
  }
  if (msg.fileWant) {
    const { key, index } = msg.fileWant
    check(
      valid(key) &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < files().MAX,
    )
    const fileCopy = read(m, key, index, other)
    if (fileCopy) send(s, { fileCopy })
    return
  }
  const f = msg.fileCopy
  if (!s.fetching || f.key !== s.fetching.key || f.index !== s.fetching.index)
    return
  s.fetching = null
  check(
    !f.packet.data.room.startsWith('dm:') &&
      verify(m.c.key, stamp(m.c.key, f.packet, f.count, f.until), f.stamp),
  )
  files().receive(m.c, f)
  if (files().prune(m.c)[f.key]?.next > f.index) {
    m.fileCopies = (m.fileCopies || 0) + 1
    setTimeout(() => pull(m, s), 180).unref?.()
  }
}
function serve(m, s, { id, key, room, index, count }) {
  check(valid(id) && typeof room === 'string' && !room.startsWith('dm:'))
  if (!cache(m) || !m.online || !m.feeds.has(s) || s.nextFile > Date.now())
    return send(s, { fileResult: id })
  s.nextFile = Date.now() + 10
  let packet
  try {
    packet = files().host(
      m.pool.listener,
      { user: s.feed },
      { action: 'get', key, room, index, count },
    )
  } catch {}
  send(s, { fileResult: id, packet })
}
function result(m, s, frame) {
  const job = m.fileJobs?.get(frame.fileResult)
  if (job?.s === s) job.done(frame.packet)
}
async function download(c, { room, key, count, index, author }) {
  const m = c.pool.mesh
  if (!m?.route?.ready || room.startsWith('dm:')) return
  const extra = count > 1 && m.fileSource?.()
  const routes = [m.route, extra].filter(
    (x) => x?.ready && x.files && x.s && !x.s.destroyed,
  )
  if (index % 2) routes.reverse()
  for (const route of routes) {
    const value = await get(c, route, {
      room,
      key,
      count,
      index,
      author,
    }).catch(() => null)
    if (value) return value
  }
}
async function get(c, r, { room, key, count, index, author }) {
  const m = c.pool.mesh
  if (
    !r?.ready ||
    !r.files ||
    !r.s ||
    r.s.destroyed ||
    room.startsWith('dm:') ||
    m.fileJobs?.size >= 8
  )
    return
  const id = token(),
    s = r.s
  const packet = await new Promise((resolve) => {
    const done = (value) => {
      clearTimeout(timer)
      m.fileJobs.delete(id)
      resolve(value)
    }
    const timer = setTimeout(done, 2300)
    m.fileJobs ??= new Map()
    m.fileJobs.set(id, { s, done })
    send(s, { fileGet: { id, key, room, index, count } })
  })
  if (
    !packet ||
    (m.route !== r && m.extra !== r) ||
    packet.data?.author !== author ||
    packet.data.kind !== 'part' ||
    packet.data.room !== room ||
    packet.data.ref !== key + '.' + index
  )
    return
  try {
    const value = open(c.seed, c.key, packet)
    m.fileReads = (m.fileReads || 0) + 1
    return value
  } catch {}
}
module.exports = { stamp, peer, offer, download, serve, result }
