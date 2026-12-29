// Only the chosen Network's authority and host records go into this archive.
const {
  check,
  protect,
  restore,
  sign,
  verify,
  id,
  seal,
  open,
  bytes,
  isKey,
} = require('./crypto.cjs')
const { setRoles } = require('./roles.cjs')
const limit = 64 * 1024 * 1024
function pack(h, identity, target, password) {
  const from = id(identity.seed),
    key = h.key
  check(
    !h.delegated &&
      !h.opts.secondary &&
      !h.stopping &&
      h.m.owner === from &&
      h.m.members[target] &&
      id(h.opts.seed) === key,
    'Use the active primary owner and choose an existing member',
  )
  check(
    !h.m.members[target].until || h.m.members[target].until < Date.now(),
    'Choose an active member',
  )
  check(!(h.db.size?.(h.scope) > limit), 'Network archive exceeds 64 MiB')
  const m = structuredClone(h.m)
  const rows = []
  for (const row of h.db.rows(h.scope)) rows.push(row)
  const handoff = target !== from
  if (handoff) {
    m.owner = target
    setRoles(m.members[from], ['member'])
    m.sharing.allowed = m.sharing.allowed.filter((u) => u !== target)
    m.sharing.hosts = m.sharing.hosts.filter((x) => x.user !== target)
    m.sharing.version++
    m.audit = [
      { time: Date.now(), user: from, op: 'handoff', target },
      ...(m.audit || []),
    ].slice(0, 150)
  }
  const reads = Object.keys(m.members)
    .map((u) => [u, h.db.get('readState:' + key + ':' + u)])
    .filter(([, r]) => r)
  const data = {
    type: 'gnode-primary-v1',
    key,
    from,
    target,
    time: Date.now(),
    internet: !!h.opts.internet,
    seed: h.opts.seed,
    m,
    rows,
    reads,
    reports: h.db.get('reports:' + key) || [],
  }
  check(bytes(data).length <= limit, 'Network archive exceeds 64 MiB')
  const payload = handoff
    ? {
        key,
        packet: seal(identity.seed, key, 'move', 'handoff', '', [target], data),
      }
    : { data, sig: sign(identity.seed, data) }
  return protect(payload, password)
}
function unpack(file, password, identity) {
  check(file.length <= 96 * 1024 * 1024, 'Archive too large')
  const x = restore(file, password)
  check(
    !x.packet || identity,
    'A handoff requires the selected member’s desktop account',
  )
  const d = x.packet ? open(identity.seed, x.key, x.packet) : x.data
  check(
    d?.type === 'gnode-primary-v1' &&
      isKey(d.seed) &&
      id(d.seed) === d.key &&
      d.target === d.m.owner &&
      d.m.members[d.target] &&
      d.m.members[d.from] &&
      Array.isArray(d.rows) &&
      Array.isArray(d.m.channels),
    'Invalid Network file',
  )
  check(
    x.packet
      ? x.key === d.key &&
          x.packet.data.kind === 'handoff' &&
          x.packet.data.author === d.from
      : d.from === d.target && verify(d.from, d, x.sig),
    'Invalid transfer signature',
  )
  if (identity)
    check(
      id(identity.seed) === d.target,
      'Sign in to the intended owner account',
    )
  let last = 0
  for (const row of d.rows) {
    const e = row.event
    check(
      row.seq > last &&
        Number.isSafeInteger(row.seq) &&
        e.data.network === d.key &&
        verify(e.data.author, e.data, e.sig),
      'Invalid Network event',
    )
    last = row.seq
  }
  return d
}
function install(db, d) {
  const scope = 'host:' + d.key
  check(
    !db.get(scope) && !db.rows(scope).next().value,
    'A local primary already exists. No data was replaced.',
  )
  db.set(scope, d.m)
  for (const row of d.rows) {
    const { seq, ...item } = row
    check(db.append(scope, item.event.data.uid, item, seq), 'Duplicate event')
  }
  for (const [u, v] of d.reads)
    if (isKey(u) && d.m.members[u]) db.set('readState:' + d.key + ':' + u, v)
  db.set('reports:' + d.key, d.reports)
}
module.exports = { pack, unpack, install }
