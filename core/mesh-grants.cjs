// A delegation signs a decision about one exact Network checkpoint. It cannot
// replace a roster, enroll hosts, change a role or mint another delegation.
const { check, sign, verify, isKey } = require('./crypto.cjs')
const week = 7 * 86400000,
  timeout = 600000
function authorized(d, user) {
  const p = d?.members?.[user]
  return !!(
    d?.mesh?.delegation &&
    d.meshBase &&
    p &&
    !p.bot &&
    !(p.until > Date.now()) &&
    (user === d.owner || p.role === 'admin')
  )
}
function protect(d, user) {
  const target = d.members[user]
  check(
    isKey(user) &&
      target &&
      user !== d.owner &&
      target.role !== 'admin' &&
      !target.bot,
    'Protected or unknown member',
  )
}
function create(c, action, target) {
  const p = c.pool.proof,
    d = p?.data
  check(
    c.delegate && authorized(d, c.me) && d.expires > Date.now(),
    'Offline administrator permission required',
  )
  check(action === 'renew' || action === 'timeout')
  if (action === 'timeout') protect(d, target)
  const issued = Date.now()
  const data = {
    type: 'gnode-mesh-action-v1',
    network: c.key,
    checkpoint: p.sig,
    author: c.me,
    action,
    issued,
    ...(action === 'timeout'
      ? { target, until: issued + timeout }
      : { until: d.meshBase + week }),
  }
  return { data, sig: sign(c.seed, data) }
}
function validate(p, entry, action) {
  const d = p.data,
    a = entry?.data
  check(
    a?.type === 'gnode-mesh-action-v1' &&
      a.action === action &&
      a.network === d.network &&
      a.checkpoint === p.sig &&
      authorized(d, a.author) &&
      Number.isSafeInteger(a.issued) &&
      a.issued <= Date.now() + 120000 &&
      a.issued >= d.meshBase - week - 120000 &&
      a.issued <= (action === 'renew' ? d.meshBase : d.expires) &&
      verify(a.author, a, entry.sig),
    'Invalid offline decision',
  )
  if (action === 'renew')
    check(a.until === d.meshBase + week, 'Invalid renewal')
  else {
    protect(d, a.target)
    check(a.until === a.issued + timeout, 'Invalid timeout')
  }
  return a
}
function checked(key, p) {
  const d = p.data
  const original = p.extension ? { ...d, expires: d.meshBase } : d
  check(
    verify(key, original, p.sig),
    'Expired or invalid Network authorization',
  )
  if (p.extension) {
    const a = validate(p, p.extension, 'renew')
    check(
      Number.isSafeInteger(d.meshBase) && d.expires === a.until,
      'Invalid extended grant',
    )
  }
  if (!p.sanctions) return d
  check(Array.isArray(p.sanctions) && p.sanctions.length <= 64)
  const members = { ...d.members }
  for (const entry of p.sanctions) {
    const a = validate(p, entry, 'timeout')
    if (a.until > Date.now() && a.until > (members[a.target].until || 0))
      members[a.target] = { ...members[a.target], until: a.until }
  }
  return { ...d, members }
}
// A slower peer with the same signed checkpoint must not roll back a
// local renewal or shorten a still-active timeout.
function merge(local, remote) {
  if (
    !local?.sig ||
    remote?.sig !== local.sig ||
    (!local.extension && !local.sanctions?.length)
  )
    return remote
  checked(local.data.network, remote)
  const combined = { ...remote }
  if (local.extension && !remote.extension) {
    combined.extension = local.extension
    combined.data = { ...remote.data, expires: local.data.expires }
  }
  const map = new Map()
  for (const entry of [
    ...(local.sanctions || []),
    ...(remote.sanctions || []),
  ]) {
    const { target, until } = entry.data
    if (
      until > Date.now() &&
      until > (map.get(target)?.data.until || 0) &&
      (map.has(target) || map.size < 64)
    )
      map.set(target, entry)
  }
  combined.sanctions = [...map.values()]
  return combined
}
function bundle(p) {
  if (p?.extension || p?.sanctions?.length)
    return { base: p.sig, extension: p.extension, sanctions: p.sanctions }
}
function sync(h) {
  const payload = bundle(h.proof)
  if (payload)
    for (const s of h.client.pool.mesh.links.peers.values())
      require('./transport.cjs').send(s, { decisions: payload })
}
function apply(h, changes) {
  const p = h.proof
  if (
    !p ||
    changes.base !== p.sig ||
    !p.data.mesh?.delegation ||
    p.data.expires <= Date.now()
  )
    return false
  let next = p
  if (changes.extension && !p.extension) {
    const a = validate(p, changes.extension, 'renew')
    next = {
      ...p,
      data: { ...p.data, expires: a.until },
      extension: changes.extension,
    }
  }
  const map = new Map(
    (p.sanctions || [])
      .filter((x) => x.data.until > Date.now())
      .map((x) => [x.data.target, x]),
  )
  if (changes.sanctions) {
    check(Array.isArray(changes.sanctions) && changes.sanctions.length <= 64)
    for (const entry of changes.sanctions) {
      const a = validate(next, entry, 'timeout')
      if (
        a.until > Date.now() &&
        a.until > (map.get(a.target)?.data.until || 0)
      ) {
        check(map.has(a.target) || map.size < 64, 'Too many active timeouts')
        map.set(a.target, entry)
        next = { ...next, sanctions: [...map.values()] }
      }
    }
  }
  if (p === next) return false
  h.install(next)
  const pool = h.client.pool
  if (pool.proof?.sig === p.sig) {
    pool.proof = next
    pool.db.set('proof:' + h.key, next)
    pool.notify()
  }
  sync(h)
  return true
}
function handle(h, s, r) {
  const entry = r.decision
  check(
    h.canAdminister() && entry?.data?.author === s.user,
    'Administration unavailable',
  )
  const renewal = entry.data.action === 'renew'
  check(
    apply(h, {
      base: h.proof.sig,
      ...(renewal ? { extension: entry } : { sanctions: [entry] }),
    }),
    'Decision already applied',
  )
}
module.exports = { merge, authorized, create, checked, bundle, apply, handle }
