const { check, sign, verify, bytes } = require('./crypto.cjs')
const capacity = require('./capacity.cjs')

// Build these once per broadcast. Never cache a recipient's private view on
// another socket. The cache stores revision identities, not shared permissions.
function index(host) {
  const live = new Map(),
    games = new Map()
  for (const socket of host.clients) {
    if (!socket.user) continue
    if (!live.has(socket.user)) live.set(socket.user, [])
    if (socket.game) games.set(socket.user, socket.game)
    if (socket.voice) live.get(socket.user).push(socket.voice)
  }
  const versions = new Map(),
    profiles = [],
    testAccounts = []
  // Leave room for the signed checkpoint and per-recipient fields in the
  // bounded send queue. The host retains every original photo.
  let photos = 14 * 1024 * 1024
  for (const [id, member] of Object.entries(host.m.members)) {
    const length = member.avatar?.length || 0
    const p = length <= photos ? member : { ...member, avatar: '' }
    if (length <= photos) photos -= length
    if (capacity.parked(p)) {
      testAccounts.push(p.name)
      continue
    }
    profiles.push([id, p])
    const text = JSON.stringify(p)
    const old = host.memberVersions?.get(id)
    versions.set(id, old?.text === text ? old : { text })
  }
  host.memberVersions = versions
  return { live, games, versions, profiles, testAccounts }
}

// The initial signed snapshot is unchanged. Each subsequent signed update
// names its recipient and predecessor. A gap requires a fresh connection.
function packet(host, socket, state, versions, proof) {
  if (!socket.incremental)
    return { state, sig: sign(host.opts.seed, state), proof }
  const old = socket.baseline
  const fields = {},
    changed = {},
    removed = [],
    rows = new Map(),
    keys = new Map()
  for (const [id, person] of Object.entries(state.members)) {
    const previous = old?.rows.get(id)
    const version = versions.get(id)
    const { voice, presence, game } = person
    rows.set(id, { version, voice, presence, game })
    if (
      !previous ||
      previous.version !== version ||
      previous.voice !== voice ||
      previous.game !== game ||
      previous.presence !== presence
    )
      changed[id] = person
  }
  if (old) for (const id of old.rows.keys()) if (!rows.has(id)) removed.push(id)
  for (const [k, v] of Object.entries(state)) {
    if (k === 'members' || v === undefined) continue
    const text = JSON.stringify(v)
    keys.set(k, text)
    if (text !== old?.keys.get(k)) fields[k] = v
  }
  const unset = old ? [...old.keys.keys()].filter((k) => !keys.has(k)) : []
  const checkpoint = proof?.sig
  if (
    old &&
    !removed.length &&
    !unset.length &&
    !Object.keys(changed).length &&
    !Object.keys(fields).length &&
    old.checkpoint === checkpoint
  )
    return
  const delta = old && {
    type: 'gnode-roster-v1',
    network: host.key,
    user: socket.user,
    previous: old.sig,
    fields,
    unset,
    changed,
    removed,
    checkpoint,
  }
  const sig = sign(host.opts.seed, delta || state)
  socket.baseline = { rows, keys, sig, checkpoint }
  return delta
    ? { delta, sig, proof: checkpoint === old.checkpoint ? undefined : proof }
    : { state, sig, proof }
}

function apply(key, user, last, frame) {
  const d = frame.delta
  check(
    last &&
      d?.type === 'gnode-roster-v1' &&
      d.network === key &&
      d.user === user &&
      d.previous === last.sig &&
      verify(key, d, frame.sig),
    'Invalid Network update',
  )
  const members = { ...last.state.members, ...d.changed }
  for (const id of d.removed) delete members[id]
  const state = { ...last.state, ...d.fields }
  for (const name of d.unset) delete state[name]
  state.members = members
  check(
    state.key === key &&
      members[user] &&
      Object.keys(members).length <= capacity.members,
  )
  const proof = d.checkpoint ? frame.proof || last.proof : undefined
  check(proof?.sig === d.checkpoint)
  // Online/voice changes are transient. Avoid rewriting a full encrypted
  // roster on disk whenever one listener changes rooms.
  const transient =
    !Object.keys(d.fields).length &&
    !d.unset.length &&
    !d.removed.length &&
    proof === last.proof &&
    Object.entries(d.changed).every(([id, person]) => {
      const strip = ({ presence, voice, ...rest }) => rest
      return (
        last.state.members[id] &&
        JSON.stringify(strip(person)) ===
          JSON.stringify(strip(last.state.members[id]))
      )
    })
  return { state, sig: frame.sig, proof, transient }
}

// Avatar-heavy rosters can exceed a single 9 MiB transport frame. Only
// negotiated metadata may be split. Keep the ordinary message ceiling intact.
const chunk = 3 * 1024 * 1024
const maxParts = 12
function sendState(host, s, frame) {
  if (!frame) return
  const data = bytes(frame)
  // A paired primary queues this until the secondary acknowledges the
  // transaction. Later joins can mutate the signed channels, audit or invites.
  if (host.batch) frame = JSON.parse(data)
  if (!s.incremental) {
    if (data.length > 9 * 1024 * 1024)
      return s.end(bytes({ reject: 'Update Gnode to join this large Network' }))
    return host.send(s, frame)
  }
  if (data.length <= chunk) return host.send(s, frame)
  const count = Math.ceil(data.length / chunk)
  if (count > maxParts)
    return s.end(bytes({ reject: 'Network snapshot too large' }))
  for (let i = 0; i < count; i++)
    host.send(s, {
      rosterPart: {
        i,
        count,
        body: data.subarray(i * chunk, (i + 1) * chunk).toString('base64'),
      },
    })
}
function receiver() {
  let parts = [],
    total
  return (frame) => {
    if (!frame.rosterPart) {
      check(!parts.length)
      return frame
    }
    const { i, count, body } = frame.rosterPart
    check(
      Number.isInteger(count) &&
        count >= 2 &&
        count <= maxParts &&
        i === parts.length &&
        (!i || count === total) &&
        typeof body === 'string' &&
        body.length <= (chunk * 4) / 3,
    )
    total = count
    parts.push(Buffer.from(body, 'base64'))
    if (parts.length !== total) return
    const result = JSON.parse(Buffer.concat(parts).toString('utf8'))
    parts = []
    check(result.state || result.delta || result.live)
    return result
  }
}
module.exports = { index, packet, apply, sendState, receiver }
