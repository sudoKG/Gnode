const capacity = require('./capacity.cjs')
const {
  check,
  isKey,
  token,
  sign,
  verify,
  keys,
  bytes,
} = require('./crypto.cjs')
const { send } = require('./transport.cjs')
const { networkPhoto } = require('./rules.cjs')
const { setTimeout: delay } = require('node:timers/promises')
const COMMUNITY = 'V7Gx7-e8XrBgKONBRz4mtgLsluvQCEzUS166SQIXKBo'
const NAME = 'Gnode Community'

// The signed card is the entire public record. No invite, IP address, user
// key, member list or referral path travels with it. Join by Network key.
const { lease, inviteHosts } = require('./admission.cjs')
function fallbackCard(h, limit = 32) {
  const p = h.m.sharing
  if (
    !isListed(h) ||
    p.offlineJoins === false ||
    p.publicJoins === false ||
    h.opts.secondary
  )
    return
  const routes = p.hosts
    .filter((x) => x.publicDht)
    .slice(0, limit)
    .map((x) => x.key)
  if (!routes.length) return
  const data = {
    type: 'gnode-public-v2',
    key: h.key,
    name: h.m.name,
    members: capacity.count(h.m.members),
    expires: Date.now() + lease,
    routes,
  }
  return { data, sig: sign(h.opts.seed, data) }
}
// A first-time public join by key has no directory result. Publish only
// public transport IDs, never LAN addresses, member IDs or invite secrets.
function announceRoutes(h) {
  if (h.delegated || !h.announced || !h.dht) return
  const card = fallbackCard(h, 8)
  const routes = JSON.stringify(card?.data.routes)
  if (!card && !h.lastRoutes) return
  if (routes === h.lastRoutes && h.nextRoutes > Date.now()) return
  h.lastRoutes = routes
  h.nextRoutes = Date.now() + 30 * 60000
  h.dht
    .mutablePut(keys(h.opts.seed), bytes(card || null), { seq: Date.now() })
    .catch(() => {
      h.nextRoutes = 0
    })
}
function card(host) {
  check(
    host.m.listed && host.opts.internet && !host.delegated,
    'Network is private',
  )
  const offline = fallbackCard(host)
  if (offline) return offline
  const data = {
    type: 'gnode-public-v1',
    key: host.key,
    name: host.m.name,
    members: capacity.count(host.m.members),
    expires: Date.now() + 60000,
  }
  return { data, sig: sign(host.opts.seed, data) }
}
function checked(value) {
  try {
    const { type, key, name, members, expires } = value.data
    const now = Date.now()
    const extended = type === 'gnode-public-v2'
    const routes = value.data.routes
    if (
      extended &&
      (!Array.isArray(routes) || routes.length > 32 || !routes.every(isKey))
    )
      return
    if (
      (!extended && type !== 'gnode-public-v1') ||
      !isKey(key) ||
      typeof name !== 'string' ||
      name.length > 48 ||
      !name.trim() ||
      !Number.isInteger(members) ||
      members < 1 ||
      members > capacity.members ||
      !Number.isSafeInteger(expires) ||
      expires <= now ||
      expires > now + (extended ? lease : 120000)
    )
      return
    const data = {
      type,
      key,
      name,
      members,
      expires,
      ...(extended && { routes }),
    }
    if (verify(key, data, value.sig)) return { data, sig: value.sig }
  } catch {}
}
function isListed(h) {
  return !!(h.m.listed && h.opts.internet && !h.delegated)
}
function handle(h, s, r) {
  if (r.op === 'listing') {
    check(
      !h.delegated && s.user === h.m.owner,
      'Only the Network owner can change public access',
    )
    check(
      typeof r.on === 'boolean' && (!r.on || h.opts.internet),
      'Enable Internet invites on the primary first',
    )
    h.m.listed = r.on
    h.rotate()
    h.log(s.user, r.on ? 'listed publicly' : 'made invite-only')
    h.save()
    h.broadcast()
    return true
  }
  if (r.op === 'publicCard') return card(h)
  const now = Date.now()
  if (r.op === 'browse') {
    // Coalesce requests, keeping the union only for this short search.
    if (!h.search || h.search.until <= now) {
      h.search = { id: token(), until: now + 5000, cards: new Map() }
      const current = h.search
      setTimeout(() => {
        if (h.search === current) h.search = null
      }, 5000).unref()
      for (const c of h.clients)
        if (c.user && h.m.members[c.user]) send(c, { browse: h.search.id })
    }
    // A second browser opening near the end of the window can read the
    // collected cards immediately, before this scan is discarded.
    return h.search.until - now < 3300
      ? { cards: [...h.search.cards.values()] }
      : { scan: h.search.id }
  }
  const scan = h.search
  if (!scan || scan.id !== r.scan || scan.until <= now) return []
  if (r.op === 'results') return [...scan.cards.values()]
  check(r.op === 'contribute' && Array.isArray(r.cards) && r.cards.length <= 32)
  if (s.contributed === scan.id) return true
  s.contributed = scan.id
  for (const item of r.cards) {
    if (scan.cards.size >= 160) break
    const entry = checked(item)
    if (entry && entry.data.key !== h.key) scan.cards.set(entry.data.key, entry)
  }
  return true
}
function available(c) {
  return (
    c.status === 'Connected' && (!c.prefs.mode || c.prefs.mode === 'standard')
  )
}
// Answer with directly joined public Networks only. Never forward search
// results, which would expand discovery to friends of friends.
function attach(client, clients) {
  client.on('browse', async (scan) => {
    if (
      !available(client) ||
      typeof scan !== 'string' ||
      !/^[-\w]{24}$/.test(scan) ||
      client.nextBrowse > Date.now()
    )
      return
    client.nextBrowse = Date.now() + 3500
    const channel = client.s
    const cards = []
    const sources = [...clients.values()].filter(
      (c) => c !== client && available(c) && c.meta?.listed,
    )
    if (!sources.length) return
    const jobs = sources.map(async (c) => {
      try {
        const entry = checked(
          c.delegate
            ? c.pool.proof?.data.publicCard
            : await c.request('publicCard'),
        )
        if (entry?.data.key === c.key && available(c) && c.meta?.listed)
          cards.push(entry)
      } catch {}
    })
    await Promise.race([Promise.all(jobs), delay(1100)])
    if (cards.length && channel === client.s && available(client))
      client.request('contribute', { scan, cards }).catch(() => {})
  })
}
async function browse(clients) {
  const found = new Map()
  const peers = [...clients.values()].filter(available)
  let reached = 0
  const jobs = peers.map(async (c) => {
    try {
      const { scan, cards } = await c.request('browse')
      let rows = cards
      if (!rows) {
        if (typeof scan !== 'string' || !/^[-\w]{24}$/.test(scan)) return
        await delay(1650)
        if (!available(c)) return
        rows = await c.request('results', { scan })
      }
      if (!available(c) || clients.get(c.key) !== c || !Array.isArray(rows))
        return
      reached++
      for (const item of rows.slice(0, 160)) {
        const entry = checked(item)
        if (!entry || clients.has(entry.data.key)) continue
        const { key, name, members } = entry.data
        found.set(key, {
          key,
          name,
          members,
          ...(entry.data.routes && { card: entry }),
        })
      }
    } catch {} // An older or disconnected host cannot answer a search.
  })
  if (jobs.length)
    await Promise.race([
      Promise.all(jobs),
      delay(4000, undefined, { ref: false }),
    ])
  const community = found.get(COMMUNITY)
  found.delete(COMMUNITY)
  const rows = [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
  if (!clients.has(COMMUNITY))
    rows.unshift({
      key: COMMUNITY,
      name: NAME,
      community: true,
      ...(community?.card && { card: community.card }),
    })
  return { reached, rows: rows.slice(0, 160) }
}
function joinHosts(route) {
  if (route.publicJoin) {
    const entry = checked(route.card)
    if (entry?.data.key === route.key && entry.data.routes)
      return entry.data.routes.map((key) => ({
        key,
        publicDht: true,
        hosts: [],
      }))
  } else if (route.code) return inviteHosts(route)
  return []
}
function route(key, automatic = false, card) {
  check(isKey(key), 'Invalid public Network')
  return {
    key,
    hosts: [],
    internet: true,
    publicDht: true,
    ...(card && { card }),
    publicJoin: automatic ? 'auto' : 'join',
  }
}
function automatic(db, networks) {
  if (
    networks.length >= 32 ||
    db.get('communityLeft') ||
    networks.some((n) => (n.route || n).key === COMMUNITY)
  )
    return
  return route(COMMUNITY, true)
}
const welcome = [
  'Welcome to Gnode! 👋',
  'Gnode is a decentralized chat app for text, voice and video. Each server is called a Network. People run their own Networks, and members can volunteer to keep them online.',
  'Gnode Community is a shared starting point. Say hello in #general, ask for help, or meet people who share your interests.',
  'Find a Network · Open the compass below your Network icons. On mobile, tap ☰ first. You’ll see public Networks shared through people who are online, without their names. Pick one and tap Join.',
  'Have an invite? Select + and paste the link. You can also use + to create your own Network.',
  'Community is optional. You can leave in Network settings and come back through the compass anytime.',
].join('\n\n')
function preparePrimary(host, photo) {
  if (host.key !== COMMUNITY || host.delegated) return
  if (host.m.listed === undefined) {
    if (!host.m.photo && photo) host.m.photo = networkPhoto(photo())
    host.opts.internet = true
    host.m.listed = true
    host.save()
  }
  // Configure only the existing Community welcome channel, once. Administrative
  // edits, including removal of its welcome or later changes to access, stick.
  if (host.m.communityWelcomeConfigured) return
  const matches = host.m.channels?.filter(
    (c) =>
      c.name === 'WELCOME TO GNODE' &&
      ['text', 'announcement'].includes(c.type),
  )
  if (matches?.length !== 1) return
  const channel = matches[0]
  Object.assign(channel, {
    type: 'announcement',
    private: false,
    allow: '',
    welcome,
  })
  host.m.communityWelcomeConfigured = true
  host.rotate()
  host.log(host.m.owner, 'channel', channel.id)
  host.save()
}
module.exports = {
  isListed,
  fallbackCard,
  joinHosts,
  checked,
  announceRoutes,
  handle,
  attach,
  browse,
  route,
  automatic,
  preparePrimary,
  COMMUNITY,
  NAME,
}
