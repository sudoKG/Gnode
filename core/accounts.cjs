const { id, check, isKey, sign, verify } = require('./crypto.cjs')
const { parse, invite, endpoints } = require('./transport.cjs')
const { profile } = require('./rules.cjs')
const { COMMUNITY } = require('./directory.cjs')

// Original profiles keep their unprefixed records. Each additional identity
// gets independent messages, cursors, outbox, preferences and host records.
function accountStore(root, key) {
  if (!key || !root.get('identity') || id(root.get('identity').seed) === key)
    return root
  check(isKey(key), 'Invalid account')
  const db = {}
  for (const op of [
    'get',
    'set',
    'del',
    'append',
    'rows',
    'event',
    'remove',
    'clear',
    'size',
  ])
    if (root[op])
      db[op] = (name, ...args) =>
        root[op]('account:' + key + ':' + name, ...args)
  return db
}
function list(root) {
  const first = root.get('identity')
  if (!first) return []
  return [id(first.seed), ...(root.get('otherAccounts') || [])].map((key) => {
    const identity = accountStore(root, key).get('identity')
    check(identity && id(identity.seed) === key, 'Account unavailable')
    return { key, name: identity.profile.name }
  })
}
function select(root, key) {
  check(
    list(root).some((x) => x.key === key),
    'Unknown account',
  )
  root.set('activeAccount', key)
}
function active(root) {
  return accountStore(root, root.get('activeAccount'))
}
// Rebuild from public connection details. Never transfer invite codes,
// authority/volunteer keys, pending messages, or local host configuration.
function cleanRoute(value) {
  const route = parse(
    invite(
      {
        key: value.key,
        hosts: value.hosts,
        publicDht: value.publicDht === true,
        bridge: value.bridge,
      },
      '0'.repeat(24),
    ),
  )
  delete route.code
  if (Number.isSafeInteger(value.historyThrough) && value.historyThrough > 0)
    route.historyThrough = value.historyThrough
  route.internet = !!(route.publicDht && value.internet)
  return route
}
function bundle(identity, networks, hosts, clients, db) {
  const routes = []
  for (const entry of networks) {
    const route = entry.route || entry
    const c = clients.get(route.key)
    if (c?.status === 'Denied' || (!c?.meta && !entry.options && !route.local))
      continue
    const local = entry.options || route.local
    const info =
      hosts.get(route.key)?.route() ||
      (local
        ? {
            key: route.key,
            hosts: endpoints(local.port),
            publicDht: !!local.internet,
            bridge: local.bridge || undefined,
          }
        : route)
    routes.push(
      cleanRoute({
        ...info,
        historyThrough: c?.after,
        internet: local ? !!info.publicDht : !!c?.prefs.internet,
      }),
    )
  }
  return {
    v: 1,
    seed: identity.seed,
    profile: profile(identity.profile),
    revision: identity.revision || 0,
    ...(db?.get('communityLeft') ? { communityLeft: true } : {}),
    ...contacts(db?.get('friendLinks'), id(identity.seed)),
    routes,
  }
}
// Only the device-link channel and encrypted account files carry these
// capabilities. Do not include them in profiles or renderer snapshots.
function contacts(list, me) {
  if (!list?.length) return {}
  check(Array.isArray(list) && list.length <= 100)
  const friends = list.map((f) => {
    if (f.group) return require('./groups.cjs').clean(f, me)
    const { user, network, secret, tag, profile: p } = f
    check(
      isKey(user) &&
        user !== me &&
        isKey(network) &&
        isKey(secret) &&
        typeof tag === 'string' &&
        /^[\w-]{24}$/.test(tag),
      'Invalid friend connection',
    )
    return { user, network, secret, tag, profile: profile({ name: p.name }) }
  })
  check(new Set(friends.map((f) => f.tag)).size === friends.length)
  return { friends }
}
function validate(data) {
  check(
    data?.v === 1 &&
      isKey(data.seed) &&
      Array.isArray(data.routes) &&
      data.routes.length <= 32 &&
      Number.isSafeInteger(data.revision) &&
      data.revision >= 0 &&
      data.revision <= Date.now() + 300000,
    'Invalid account data or clock',
  )
  const routes = data.routes.map(cleanRoute)
  check(
    new Set(routes.map((x) => x.key)).size === routes.length,
    'Duplicate Network',
  )
  return {
    v: 1,
    seed: data.seed,
    profile: profile(data.profile),
    revision: data.revision,
    ...contacts(data.friends, id(data.seed)),
    ...(data.communityLeft === true ? { communityLeft: true } : {}),
    routes,
  }
}
function install(root, data, mobile, allowInternet) {
  const { routes, seed, profile, revision, friends } = validate(data)
  const identity = { seed, profile, revision }
  const key = id(identity.seed)
  const known = list(root)
  const exists = known.some((x) => x.key === key)
  check(exists || known.length < 8, 'This device already has eight accounts')
  const db = accountStore(root, key)
  const slot = mobile ? 'routes' : 'networks'
  const current = db.get(slot) || []
  const optedOut =
    db.get('communityLeft') ||
    (data.communityLeft === true &&
      !current.some((n) => (n.route || n).key === COMMUNITY))
  for (const route of routes) {
    if (route.key === COMMUNITY && optedOut) continue
    route.internet = !!(route.publicDht && allowInternet)
    const i = current.findIndex((n) => (n.route || n).key === route.key)
    if (i >= 0 && (current[i].local || current[i].options)) continue
    const n = mobile ? route : { route, internet: route.internet }
    if (i >= 0) {
      delete route.historyThrough
      current[i] = n
    } else current.push(n)
  }
  check(current.length <= 32, 'Too many Networks to link')
  if (optedOut) db.set('communityLeft', true)
  if (!exists && !allowInternet) {
    if (mobile) db.set('mobilePrefs', { discovery: false })
    else
      db.set('prefs', {
        mode: 'standard',
        internet: false,
        tray: true,
        alerts: true,
        size: '15',
        fps: '30',
        width: '1920',
      })
  }
  if (friends) {
    const existing = db.get('friendLinks') || [],
      revoked = new Set(db.get('friendRevoked') || [])
    for (const f of friends)
      if (
        !revoked.has(f.tag) &&
        !existing.some(
          (x) =>
            (f.group
              ? x.group?.join(',') === f.group.join(',')
              : x.user === f.user) || x.tag === f.tag,
        ) &&
        existing.length < 100
      )
        existing.push(f)
    db.set('friendLinks', existing)
  }
  db.set(slot, current)
  if (!exists || (db.get('identity').revision || 0) < identity.revision)
    db.set('identity', identity)
  if (known.length && !exists)
    root.set('otherAccounts', [...known.slice(1).map((x) => x.key), key])
  return key
}

// Only an update signed by the account can be carried to other Networks.
function proof(seed, p, revision) {
  const { statusUntil, ...plain } = profile(p)
  // Keep the original proof verifiable by hosts that only know plain status.
  const data = { type: 'gnode-profile-v1', revision, profile: plain }
  return {
    revision,
    sig: sign(seed, data),
    ...(statusUntil && { timed: sign(seed, { ...data, statusUntil }) }),
  }
}
function authentic(user, p, stamp) {
  if (
    !stamp ||
    !Number.isSafeInteger(stamp.revision) ||
    stamp.revision <= 0 ||
    stamp.revision > Date.now() + 300000
  )
    return false
  const { statusUntil, ...plain } = profile(p)
  const data = {
    type: 'gnode-profile-v1',
    revision: stamp.revision,
    profile: plain,
  }
  return (
    verify(user, data, stamp.sig) &&
    (!statusUntil ||
      (typeof stamp.timed === 'string' &&
        verify(user, { ...data, statusUntil }, stamp.timed)))
  )
}
function update(db, identity, clients, p, revision) {
  identity.profile = profile(p)
  identity.revision =
    revision || Math.max(Date.now(), (identity.revision || 0) + 1)
  db.set('identity', identity)
  for (const c of clients.values()) {
    c.profile = identity.profile
    c.revision = identity.revision
    if (
      c.status === 'Connected' &&
      !c.delegate &&
      c.home?.members[c.me]?.stamp?.revision !== identity.revision
    )
      c.request('profile', c.profileData()).catch(() =>
        c.emit('warning', 'Profile saved locally. Reconnect to sync.'),
      )
  }
}
module.exports = {
  active,
  list,
  select,
  bundle,
  contacts,
  validate,
  install,
  proof,
  authentic,
  update,
}
