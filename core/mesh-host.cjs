// The primary authenticates ordering and permissions on its existing connection.
// Volunteers deliver the large encrypted events, never the authoritative headers.
const { check } = require('./crypto.cjs')
const { digest } = require('./mesh-digest.cjs')
function ticket(item) {
  const { event, seq, time, mentionGrants, shareText } = item
  return {
    meshTicket: {
      uid: event.data.uid,
      hash: digest(event),
      seq,
      time,
      mentionGrants,
      shareText,
    },
  }
}

function status(h, s, r) {
  const p = h.m.sharing
  check(
    p.mesh?.version === 1 && !h.opts.secondary && r.version === 1,
    'Mesh unavailable',
  )
  const now = Date.now()
  s.meshRoute = null
  const hosts = new Map(
    p.hosts.filter((x) => x.mesh === 1).map((x) => [x.key, x.user]),
  )
  if (s.mirror && hosts.get(s.offer?.key) === s.user && r.offer) {
    const { load, slots, links, delivered, ack } = r.offer
    check(
      [load, slots, delivered, ack].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) &&
        load <= slots &&
        slots <= 64 &&
        (r.offer.pressure === undefined ||
          [0, 1, 2, 3, 4].includes(r.offer.pressure)) &&
        Array.isArray(links) &&
        links.length <= 8,
      'Invalid Mesh status',
    )
    require('./mesh-copies.cjs').accept(h, s, r)
    s.meshReport = {
      key: s.offer.key,
      user: s.user,
      load,
      slots,
      pressure: r.offer.pressure || 0,
      files: r.offer.files === true,
      delivered,
      ack,
      links: links.filter((k) => hosts.has(k)),
      until: now + 15000,
    }
  }
  const ready = new Map(),
    peers = new Map()
  for (const c of h.clients) {
    const m = c.meshReport
    if (
      c.mirror &&
      m?.until > now &&
      c.offer?.key === m.key &&
      hosts.get(m.key) === c.user
    ) {
      ready.set(m.key, m)
      peers.set(m.key, c)
    }
  }
  if (r.route && ready.has(r.route) && r.grant === p.version && !s.mirror) {
    check(!s.gatewayParent || s.gatewayParent.offer.key === r.route)
    s.meshRoute = r.route
    s.meshUntil = now + 14000
  }
  const latest = (h.meshLatest ??= h.db.get('meshLatest:' + h.key) || 0)
  const { stored, confirmed, verifyIds } = require('./mesh-copies.cjs').summary(
    h,
    s,
    r,
    peers,
    latest,
  )
  const rows = [...ready.values()].map(
    ({ key, user, load, slots, delivered, ack, links, pressure, files }) => ({
      key,
      user,
      load,
      slots,
      pressure,
      files,
      delivered,
      links,
      ack: Math.min(latest, ack),
      stored: stored.has(key),
    }),
  )
  return { rows, latest, route: s.meshRoute, confirmed, verifyIds }
}
module.exports = { digest, ticket, status }
