// Encrypted attachments live in a bounded, separate cache. The host sees
// recipients, part counts and timing, never file names or plaintext hashes.
const {
  bytes,
  check,
  seal,
  verify,
  open,
  token,
  isKey,
} = require('./crypto.cjs')
const { audience, permission, admin } = require('./rules.cjs')
const MAX = 8192,
  DAY = 86400000
function valid(f) {
  return (
    f &&
    /^[\w-]{24}$/.test(f.id) &&
    Number.isInteger(f.count) &&
    f.count > 0 &&
    f.count <= MAX &&
    typeof f.name === 'string' &&
    f.name.length <= 160 &&
    Number.isInteger(f.size) &&
    f.size > 0 &&
    f.size <= MAX * 262144 &&
    f.count === Math.ceil(f.size / 262144) &&
    /^[a-f0-9]{64}$/.test(f.hash)
  )
}
function namespace(h) {
  return (h.delegated || h.pool ? 'volunteerFiles:' : 'files:') + h.key
}
function drop(h) {
  const slot = namespace(h)
  for (const id of Object.keys(h.db.get(slot) || {}))
    h.db.clear(slot + ':' + id)
  h.db.del(slot)
}
function receive(c, r) {
  const pool = c.pool
  if (!pool?.options?.cacheFiles || !pool.mine || !pool.listener) return
  const { key, index, count, packet, until } = r,
    d = packet?.data
  if (
    !/^[\w-]{24}$/.test(key) ||
    !Number.isInteger(index) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX ||
    index < 0 ||
    index >= count ||
    !(until > Date.now() && until <= Date.now() + 8 * DAY)
  )
    return
  if (
    !d?.boxes?.[c.me] ||
    d.network !== c.key ||
    d.ref !== key + '.' + index ||
    d.kind !== 'part' ||
    !verify(d.author, d, packet.sig)
  )
    return
  const slot = namespace(c),
    all = prune(c),
    item = all[key],
    length = bytes(packet).length
  if (
    length > 900000 ||
    (item &&
      (item.room !== d.room ||
        item.count !== count ||
        item.user !== d.author ||
        item.until !== until)) ||
    index !== (item?.next || 0) ||
    (!item &&
      (Object.keys(all).length >= 30 ||
        Object.values(all).reduce((n, x) => n + x.count, 0) + count >
          MAX + 512))
  )
    return
  if (!pool.budget.allow(length, length)) return
  c.db.append(slot + ':' + key, d.ref, { packet, stamp: r.stamp })
  all[key] = {
    user: d.author,
    room: d.room,
    count,
    next: index + 1,
    until,
    size: (item?.size || 0) + length,
  }
  c.db.set(slot, all)
  pool.budget.size = null
}
function prune(h) {
  const slot = namespace(h),
    all = h.db.get(slot) || {}
  let changed = false
  for (const [id, v] of Object.entries(all)) {
    if (v.until > Date.now()) continue
    h.db.clear(slot + ':' + id)
    delete all[id]
    changed = true
  }
  if (changed) h.db.set(slot, all)
  return all
}
function host(h, s, r) {
  const { room, key, index, count } = r,
    u = s.user
  check(
    (!h.delegated ||
      (r.action === 'get' && h.client?.pool.options?.cacheFiles)) &&
      /^[\w-]{24}$/.test(key) &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= MAX,
    'Invalid transfer',
  )
  check(h.allowed(u, room), 'No access')
  const slot = namespace(h),
    all = prune(h),
    entry = all[key],
    scope = slot + ':' + key
  check(
    !entry || (entry.room === room && entry.count === count),
    'Transfer mismatch',
  )
  if (r.action === 'progress') {
    check(!entry || entry.user === u, 'Only the uploader can resume')
    return { next: entry?.next || 0, complete: !!entry && entry.next === count }
  }
  check(Number.isInteger(index) && index >= 0 && index < count, 'Invalid part')
  const ref = key + '.' + index
  if (r.action === 'get') {
    const p = entry && h.db.event(scope, ref)?.packet
    check(p?.data.boxes[u], 'File unavailable or expired')
    return p
  }
  const packet = r.packet,
    d = packet?.data
  const ch = h.m.channels.find((c) => c.id === room)
  check(
    r.action === 'put' &&
      permission(h.m, u, 'post') &&
      !(h.m.members[u].until > Date.now()) &&
      (ch?.type !== 'announcement' || admin(h.m, u)),
    'Upload not permitted',
  )
  require('./community.cjs').requireRules(h.m, u, room)
  check(
    (!entry || entry.user === u) && index === (entry?.next || 0),
    'Resume this upload',
  )
  check(
    d?.network === h.key &&
      d.room === room &&
      d.author === u &&
      d.kind === 'part' &&
      d.ref === ref &&
      bytes(packet).length < 900000 &&
      verify(u, d, packet.sig),
    'Invalid encrypted part',
  )
  const users = audience(h.m, room, u)
  check(
    users.length === Object.keys(d.boxes).length &&
      users.every((id) => d.boxes[id]),
    'Recipients changed',
  )
  const group = Object.keys(d.boxes).sort().join()
  if (entry)
    check(group === entry.group, 'Members changed. Start a fresh upload.')
  else {
    const files = Object.values(all)
    check(
      files.length < 150 &&
        files.reduce((n, x) => n + x.count, 0) + count <= 2 * MAX + 2048 &&
        files.filter((x) => x.user === u).reduce((n, x) => n + x.count, 0) +
          count <=
          MAX + 512,
      'Seven-day file quota reached',
    )
    all[key] = {
      user: u,
      group,
      room,
      count,
      next: 0,
      until: Date.now() + 7 * DAY,
    }
  }
  h.db.append(scope, ref, { packet })
  all[key].next++
  h.db.set(slot, all)
  const stamp = h.m.sharing.mesh
    ? require('./crypto.cjs').sign(
        h.opts.seed,
        require('./mesh-files.cjs').stamp(h.key, packet, count, all[key].until),
      )
    : undefined
  for (const peer of h.clients)
    if (
      peer.mirror &&
      peer.cacheFiles &&
      peer.user &&
      d.boxes[peer.user] &&
      h.m.sharing.hosts.some((v) => v.user === peer.user)
    ) {
      try {
        h.send(peer, {
          partMirror: {
            packet,
            key,
            count,
            index,
            stamp,
            until: all[key].until,
          },
        })
      } catch {}
    }
  return { next: index + 1, until: all[key].until }
}
function checkpoint(c, r) {
  check(
    isKey(r.author) &&
      /^[\w-]{24}$/.test(r.key) &&
      /^[a-f0-9]{64}$/.test(r.hash) &&
      Number.isInteger(r.count) &&
      r.count > 0 &&
      r.count <= MAX,
  )
  const slot = 'receiving:' + c.key
  const all = c.db.get(slot) || {}
  const now = Date.now()
  for (const [name, until] of Object.entries(all))
    if (until < now) {
      c.db.clear(name)
      delete all[name]
    }
  const scope = [slot, r.author, r.key, r.hash, r.count].join(':')
  if (r.action === 'clearDownload') {
    c.db.clear(scope)
    delete all[scope]
  } else if (!all[scope]) {
    check(
      Object.keys(all).length < 20,
      'Too many partial downloads. Finish a transfer first.',
    )
    all[scope] = now + 7 * DAY
  } else return scope
  c.db.set(slot, all)
  return scope
}
async function pace(c, count) {
  if (count <= 128) return
  // Allow headroom for chat and signaling on a busy connection.
  const at = Math.max(c.nextTransfer || 0, Date.now())
  c.nextTransfer = at + 35
  if (at > Date.now())
    await new Promise((resolve) => setTimeout(resolve, at - Date.now()))
}
async function client(c, r) {
  if (r.action === 'clearDownload') {
    checkpoint(c, r)
    return true
  }
  const { room, action, index, author } = r
  if (action === 'cache') {
    const options = c.pool.options
    check(options && (!r.enable || c.pool.listener), 'Start volunteering first')
    if (r.enable) await c.request('cacheFiles', { enable: true })
    else if (c.status === 'Connected' && !c.delegate)
      c.request('cacheFiles', { enable: false }).catch(() => {})
    if (c.pool.options !== options) return
    options.cacheFiles = !!r.enable
    if (!r.enable) {
      drop(c)
      c.pool.budget.size = null
    }
    c.pool.save()
    return
  }
  check(
    !c.route.independent && (!c.meta?.standby || action === 'get'),
    'File transfer needs a primary Network host',
  )
  if (action === 'progress') {
    check(/^[a-f0-9]{64}$/.test(r.hash), 'Invalid file')
    const slot = 'upload:' + c.key + ':' + room + ':' + r.hash
    const key = (!r.restart && c.db.get(slot)) || token()
    c.db.set(slot, key)
    const progress = await c.request('parts', {
      room,
      action,
      key,
      count: r.count,
    })
    if (progress.complete) c.db.del(slot)
    return { ...progress, key }
  }
  const { key, count } = r,
    ref = key + '.' + index
  check(
    /^[\w-]{24}$/.test(key) &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < count &&
      count <= MAX,
    'Invalid part',
  )
  if (action === 'put') {
    await pace(c, count)
    check(
      typeof r.content === 'string' && r.content.length <= 349528,
      'Invalid data',
    )
    const packet = seal(
      c.seed,
      c.key,
      room,
      'part',
      ref,
      audience(c.meta, room, c.me),
      { content: r.content },
    )
    return c.request('parts', { room, action, key, index, count, packet })
  }
  check(action === 'get' && isKey(author), 'Invalid sender')
  const scope = r.resume ? checkpoint(c, r) : null
  const saved = scope && c.db.event(scope, ref)
  if (saved) return { content: saved.content }
  const remember = (value) => {
    check(
      typeof value.content === 'string' && value.content.length <= 349528,
      'Invalid part',
    )
    if (scope) c.db.append(scope, ref, { content: value.content })
    return value
  }
  const cached = await require('./mesh-files.cjs').download(c, r)
  if (cached) return remember(cached)
  await pace(c, count)
  const packet = await c.request('parts', { room, action, key, index, count })
  const d = packet.data
  check(
    d.author === author &&
      d.kind === 'part' &&
      d.room === room &&
      d.ref === ref,
    'File does not match message',
  )
  return remember(open(c.seed, c.key, packet))
}
module.exports = { MAX, checkpoint, valid, host, client, prune, drop, receive }
