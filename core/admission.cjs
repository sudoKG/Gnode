const capacity = require('./capacity.cjs')
// A volunteer can forward a signed application, never choose its role.
// Reusable links prove possession without sharing the invite code with a host.
const sodium = require('sodium-native')
const {
  bytes,
  encode,
  sign,
  verify,
  id,
  isKey,
  check,
} = require('./crypto.cjs')
const { field } = require('./rules.cjs')
const { activeInvite } = require('./invites.cjs')
const lease = 7 * 86400000
function digest(value) {
  const out = Buffer.alloc(32)
  sodium.crypto_generichash(out, bytes(value))
  return encode(out)
}
function secret(network, code) {
  return digest(['gnode-reusable-v1', network, code])
}
function policy(h) {
  const { sharing: p, invites, bans, departed } = h.m
  if (h.m.studio?.lockedUntil > Date.now() || h.m.studio?.raid) return
  if (!p.hosts.length || p.offlineJoins === false || h.opts.secondary) return
  const grants = {}
  if (p.inviteJoins !== false) {
    const now = Date.now()
    for (const [code, v] of Object.entries(invites)) {
      if (v.reusable && activeInvite(v, now))
        grants[id(secret(h.key, code))] = {
          ...(v.short && h.opts.internet && { lookup: v.lookup }),
          role: v.role,
          // Permanent links still require periodically renewed volunteer authority.
          expires: v.expires ?? now + lease,
        }
    }
  }
  const listed = !!(p.publicJoins !== false && h.m.listed && h.opts.internet)
  if (!listed && !Object.keys(grants).length) return
  return {
    listed,
    grants,
    blocked: Object.keys({ ...bans, ...departed }).map((u) =>
      digest([h.key, u]),
    ),
  }
}
function application(c, host) {
  const { code, publicJoin } = c.route
  if (!code && !publicJoin) return
  const seed = !publicJoin && secret(c.key, code)
  const data = {
    kind: 'gnode-join-v1',
    network: c.key,
    host: host.key,
    user: c.me,
    name: c.profile.name,
    issued: Date.now(),
    access: publicJoin || id(seed),
  }
  return {
    data,
    sig: sign(c.seed, data),
    ...(seed && { ticket: sign(seed, data) }),
  }
}
function member(network, policy, host, request) {
  const { data: d, sig, ticket } = request
  const now = Date.now()
  check(
    policy &&
      d.kind === 'gnode-join-v1' &&
      d.network === network &&
      d.host === host &&
      Number.isSafeInteger(d.issued) &&
      d.issued <= now + 60000 &&
      d.issued > now - lease &&
      bytes(request).length < 1200 &&
      verify(d.user, d, sig) &&
      !policy.blocked.includes(digest([network, d.user])),
    'Join requires the primary host',
  )
  let role = 'member'
  if (d.access === 'join' || d.access === 'auto')
    check(policy.listed, 'Network is not public')
  else {
    const grant = policy.grants[d.access]
    check(
      isKey(d.access) && grant?.expires > now && verify(d.access, d, ticket),
      'Expired or invalid reusable invite',
    )
    role = grant.role
  }
  return { name: field(d.name, 32, true), role, presence: 'online' }
}
// Preserve the original signed checkpoint. Reconstruct the temporary roster
// independently on every client before permitting encryption or delivery.
function roster(d, host, joins = []) {
  check(Array.isArray(joins) && joins.length <= capacity.members)
  if (!joins.length) return d
  const members = { ...d.members }
  for (const request of joins) {
    const m = member(d.network, d.admission, host, request)
    const u = request.data.user
    check(
      !members[u] &&
        u !== d.owner &&
        Object.keys(members).length < capacity.members,
    )
    members[u] = m
  }
  return { ...d, members }
}
function inviteRoutes(h, code, expires) {
  if (
    !h.m.sharing.hosts.length ||
    h.m.sharing.offlineJoins === false ||
    h.m.sharing.inviteJoins === false
  )
    return
  const hosts = h.m.sharing.hosts
    .slice(0, 6)
    .map(({ key, hosts, publicDht }) => ({
      key,
      hosts: publicDht ? [] : hosts,
      publicDht,
    }))
  const data = {
    kind: 'gnode-invite-routes-v1',
    network: h.key,
    invite: id(secret(h.key, code)),
    expires: Math.min(expires ?? Infinity, Date.now() + lease),
    hosts,
  }
  return { data, sig: sign(h.opts.seed, data) }
}
function inviteHosts(route) {
  const { data: d, sig } = route.fallback || {}
  if (
    !d ||
    !['gnode-invite-routes-v1', 'gnode-short-v1'].includes(d.kind) ||
    d.network !== route.key ||
    !Number.isSafeInteger(d.expires) ||
    d.expires <= Date.now() ||
    !Array.isArray(d.kind === 'gnode-short-v1' ? d.routes : d.hosts) ||
    (d.kind === 'gnode-short-v1' ? d.routes : d.hosts).length > 6 ||
    !verify(route.key, d, sig) ||
    d.invite !== id(secret(route.key, route.code))
  )
    return []
  if (d.kind === 'gnode-short-v1')
    return d.routes.every(isKey)
      ? d.routes.map((key) => ({ key, hosts: [], publicDht: true }))
      : []
  // A Network key in a pasted link is untrusted. Accept only plain TCP
  // endpoints, never an arbitrary net.connect options object.
  const hosts = []
  for (const h of d.hosts) {
    if (!isKey(h?.key) || !Array.isArray(h.hosts) || h.hosts.length > 1)
      return []
    const addresses = []
    for (const x of h.hosts) {
      if (
        typeof x?.host !== 'string' ||
        !/^[0-9a-fA-F:.]{1,45}$/.test(x.host) ||
        !Number.isInteger(x.port) ||
        x.port < 1 ||
        x.port > 65535
      )
        return []
      addresses.push({ host: x.host, port: x.port })
    }
    hosts.push({
      key: h.key,
      publicDht: h.publicDht === true,
      hosts: addresses,
    })
  }
  return hosts
}
module.exports = {
  secret,
  policy,
  application,
  member,
  roster,
  inviteRoutes,
  inviteHosts,
  lease,
}
