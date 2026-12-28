// A short link commits to one Network and one random invite code. Only a
// recipient with the fragment can decrypt the DHT value. The Network signs
// the routing data separately, since any bearer can derive the lookup keys.
const { createHash } = require('node:crypto')
const {
  check,
  bytes,
  encode,
  decode,
  id,
  keys,
  lock,
  unlock,
  sign,
  verify,
  isKey,
} = require('./crypto.cjs')
const { activeInvite } = require('./invites.cjs')
const { lease, secret } = require('./admission.cjs')
const transport = require('./transport.cjs')
const prefix = 'gnode://join/s1_'
const digest = (...fields) =>
  createHash('sha256').update(bytes(fields)).digest()
const tokenFor = (network, code) =>
  encode(digest('gnode-short-v1', network, code).subarray(0, 24))
const lookup = (token) => keys(encode(digest('gnode-short-lookup-v1', token)))
const boxKey = (token) => digest('gnode-short-box-v1', token)
const unavailable =
  'Short invite unavailable. Retry when a host is online or ask for the full invite.'
const refresh = 20 * 60000

function pack(h, code, entry, now) {
  const p = h.m.sharing
  const routes =
    entry.reusable && p.offlineJoins !== false && p.inviteJoins !== false
      ? p.hosts
          .filter((x) => x.publicDht)
          .slice(0, 6)
          .map((x) => x.key)
      : []
  const data = {
    kind: 'gnode-short-v1',
    network: h.key,
    invite: id(secret(h.key, code)),
    expires: Math.min(entry.expires ?? Infinity, now + lease),
    routes,
    ...(h.opts.bridge && { bridge: h.opts.bridge }),
  }
  const payload = bytes({ code, data, sig: sign(h.opts.seed, data) })
  const value = lock(boxKey(tokenFor(h.key, code)), payload)
  check(value.length <= 1000)
  return value
}

function unpack(token, value) {
  check(value && value.length <= 1000)
  const { code, data, sig } = JSON.parse(unlock(boxKey(token), value))
  check(
    data?.kind === 'gnode-short-v1' &&
      isKey(data.network) &&
      typeof code === 'string' &&
      /^[\w-]{24}$/.test(code) &&
      tokenFor(data.network, code) === token &&
      verify(data.network, data, sig) &&
      data.invite === id(secret(data.network, code)) &&
      Number.isSafeInteger(data.expires) &&
      data.expires > Date.now() &&
      Array.isArray(data.routes) &&
      data.routes.length <= 6 &&
      data.routes.every(isKey),
  )
  if (data.bridge !== undefined) {
    check(typeof data.bridge === 'string' && data.bridge.length <= 260)
    transport.address(data.bridge)
  }
  return {
    key: data.network,
    code,
    hosts: [],
    publicDht: true,
    ...(data.bridge && { bridge: data.bridge }),
    fallback: { data, sig },
  }
}

async function resolve(link, prefs) {
  if (!link.startsWith(prefix)) return transport.parse(link)
  const token = link.slice(prefix.length).replace(/\/$/, '')
  check(
    /^[\w-]{32}$/.test(token),
    'Incomplete short link. Ask for the full invite.',
  )
  check(
    prefs.internet && (!prefs.mode || prefs.mode === 'standard'),
    'Short links require Standard mode and Internet discovery. You can use a full invite instead.',
  )
  let timer, node
  try {
    node = transport.dht(prefs)
    const result = await Promise.race([
      node.mutableGet(lookup(token).publicKey),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 15000)
      }),
    ])
    return unpack(token, result?.value)
  } catch {
    throw Error(unavailable)
  } finally {
    clearTimeout(timer)
    if (node) await node.destroy({ force: true }).catch(() => {})
  }
}

// Bound outgoing work even when all 100 active invitations need refreshing.
// A volunteer knows only public lookup keys. HyperDHT's refresh option
// republishes the existing verified ciphertext without sharing invite codes.
function stop(h) {
  clearTimeout(h.shortTimer)
  h.shortState = null
}
function sync(h) {
  if (
    !h.announced ||
    !h.dht ||
    !h.opts.internet ||
    h.stopping ||
    (h.delegated && !h.proof)
  )
    return stop(h)
  const state = (h.shortState ??= { next: new Map(), seq: 0 })
  if (state.running) {
    state.dirty = true
    return
  }
  clearTimeout(h.shortTimer)
  h.shortTimer = setTimeout(() => run(h, state), 50).unref()
}
async function run(h, state) {
  if (h.shortState !== state) return
  state.running = true
  state.dirty = false
  const node = h.dht
  const now = Date.now()
  const entries = new Map()
  if (h.delegated) {
    for (const grant of Object.values(
      h.proof.data.admission?.grants || {},
    ).slice(0, 100)) {
      if (grant?.expires > now && isKey(grant.lookup))
        entries.set(grant.lookup, {
          until: Math.min(h.proof.data.expires, grant.expires),
        })
    }
  } else {
    for (const [code, v] of Object.entries(h.m.invites))
      if (v.short && activeInvite(v, now))
        entries.set(code, { entry: v, until: v.expires ?? Infinity })
  }
  const sharing = h.m.sharing
  const version = JSON.stringify([
    sharing.offlineJoins,
    sharing.inviteJoins,
    sharing.hosts
      .filter((x) => x.publicDht)
      .slice(0, 6)
      .map((x) => x.key),
  ])
  const queue = []
  for (const [key, prior] of state.next) {
    if (entries.has(key)) continue
    state.next.delete(key)
    if (!h.delegated) queue.push([key, null]) // overwrite stale records on revoke or exhaustion
  }
  for (const [key, v] of entries) {
    const prior = state.next.get(key)
    if (
      !prior ||
      prior.at <= now ||
      (v.entry?.reusable && version !== prior.version) ||
      (!h.delegated && h.opts.bridge !== prior.bridge)
    )
      queue.push([key, v])
  }
  async function work() {
    while (queue.length && h.shortState === state) {
      const [key, item] = queue.shift()
      let ok = false
      try {
        if (h.delegated) {
          const result = await node.mutableGet(decode(key), {
            refresh: (r) =>
              h.shortState === state &&
              item.until > Date.now() &&
              r.value.length <= 1000 &&
              r.value.length > 40,
          })
          ok = !!result && result.value.length > 40
        } else {
          const pair = lookup(tokenFor(h.key, key))
          const value = item
            ? pack(h, key, item.entry, Date.now())
            : Buffer.from([0])
          state.seq = Math.max(Date.now(), state.seq + 1)
          const result = await node.mutablePut(pair, value, { seq: state.seq })
          ok = !!result.closestNodes?.length
        }
      } catch {
        /* Full links work independently of DHT storage. */
      }
      if (item)
        state.next.set(key, {
          at: Math.min(item.until, Date.now() + (ok ? refresh : 30000)),
          version,
          bridge: h.opts.bridge,
        })
    }
  }
  await Promise.all([work(), work(), work()])
  if (h.shortState !== state) return
  state.running = false
  if (state.dirty) return sync(h)
  if (state.next.size) {
    const earliest = Math.min(...Array.from(state.next.values(), (x) => x.at))
    h.shortTimer = setTimeout(
      () => run(h, state),
      Math.max(100, earliest - Date.now()),
    ).unref()
  }
}

module.exports = { sync, stop, resolve, tokenFor, lookup, pack, unpack }
