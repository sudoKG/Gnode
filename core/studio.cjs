// Network-owned settings and time-limited live controls. No global directory.
const { check, token, isKey, verify, bytes, encode } = require('./crypto.cjs')
const { admin, field, permission, audience, visible } = require('./rules.cjs')
const { send } = require('./transport.cjs')
const now = () => Date.now()
function settings(m) {
  return (m.studio ??= {})
}
function view(m, user) {
  const x = m.studio || {}
  const stage = Object.fromEntries(
    Object.entries(x.stage || {}).filter(([k]) =>
      m.channels.some((c) => c.id === k && visible(m, c, user)),
    ),
  )
  return {
    ...x,
    stage,
    events: (x.events || []).filter(
      (e) =>
        !e.room ||
        m.channels.some((c) => c.id === e.room && visible(m, c, user)),
    ),
    locks: undefined,
  }
}
function locked(m) {
  return (m.studio?.lockedUntil || 0) > now()
}
function admit(h) {
  const m = h.m,
    x = settings(m)
  check(!locked(m), 'New joins paused by Network administrators')
  if (!x.raid) return
  h.arrivals = (h.arrivals || []).filter((t) => now() - t < 60000)
  if (h.arrivals.length >= x.raid) {
    x.lockedUntil = now() + 10 * 60000
    h.log(m.owner, 'Automatic lockdown')
    h.rotate()
    h.save()
    h.broadcast()
    throw Error('Join spike detected. New joins paused for ten minutes.')
  }
}
function challenge(h, s, r) {
  const user = encode(s.remotePublicKey)
  if (s.challenge) {
    const pending = s.challenge
    check(
      r.op === 'deviceProof' && verify(pending.key, pending.proof, r.signature),
      'Invalid device response',
    )
    s.device = pending.key
    s.challenge = null
    return pending.hello
  }
  check(r.op === 'hello')
  if (r.device) {
    check(isKey(r.device), 'Invalid device')
    const proof = {
      type: 'gnode-device-v1',
      network: h.key,
      user,
      device: r.device,
      nonce: token(),
    }
    s.challenge = { hello: r, key: r.device, proof }
    send(s, { deviceChallenge: proof })
    return
  }
  return r
}
function authorize(m, s, user) {
  const allowed = m.locks?.[user]
  check(
    !allowed || allowed.includes(s.device),
    'This Network requires an approved device. Ask a linked device to add its public device ID.',
  )
}
function devices(h, s, r) {
  const m = h.m,
    u = s.user,
    list = m.locks?.[u]
  check(s.device, 'Update this device to use device controls')
  if (r.action === 'list')
    return {
      current: s.device,
      allowed: list || [],
      online: [
        ...new Set(
          [...h.clients]
            .filter((p) => p.user === u && p.device)
            .map((p) => p.device),
        ),
      ],
    }
  const box = (device) => 'workspace:' + h.key + ':' + u + ':' + device
  if (r.action === 'workspaceClear') {
    h.db.del(box(s.device))
    return
  }
  if (r.action === 'workspaceGet') {
    check(
      list?.includes(s.device) && list.includes(r.source),
      'Sync source is not approved',
    )
    const record = h.db.get(box(r.source))
    return {
      packet:
        record?.time > r.after && record.packet.data.boxes[s.device]
          ? record.packet
          : undefined,
    }
  }
  if (r.action === 'workspacePut') {
    const p = r.packet,
      d = p?.data
    check(
      list?.includes(s.device) &&
        d?.author === s.device &&
        d.kind === 'workspace' &&
        d.network === h.key &&
        d.room === u &&
        Number.isSafeInteger(r.time) &&
        Math.abs(Date.now() - r.time) < 120000 &&
        Object.keys(d.boxes).every((k) => list.includes(k)) &&
        bytes(p).length < 450000 &&
        verify(s.device, d, p.sig),
      'Invalid workspace packet',
    )
    h.db.set(box(s.device), { packet: p, time: r.time })
    for (const peer of h.clients)
      if (peer.user === u && d.boxes[peer.device])
        h.send(peer, { workspaceAvailable: true })
    return
  }
  if (r.action === 'send') {
    const p = r.packet,
      d = p?.data
    check(
      list?.includes(s.device) &&
        list.includes(r.target) &&
        d?.author === s.device &&
        d.kind === 'devices' &&
        d.network === h.key &&
        d.room === u &&
        d.boxes?.[r.target] &&
        bytes(p).length < 500000 &&
        verify(s.device, d, p.sig),
      'Invalid sync packet',
    )
    h.db.set('sync:' + h.key + ':' + u + ':' + r.target, p)
    for (const peer of h.clients)
      if (peer.user === u && peer.device === r.target)
        h.send(peer, { syncAvailable: true })
    return
  }
  if (r.action === 'get') {
    check(list?.includes(s.device), 'Approve devices first')
    return { packet: h.db.get('sync:' + h.key + ':' + u + ':' + s.device) }
  }
  check(
    r.action === 'update' &&
      Array.isArray(r.ids) &&
      r.ids.length <= 8 &&
      r.ids.every(isKey) &&
      (!r.ids.length || r.ids.includes(s.device)),
    'Keep this device on the list',
  )
  check(
    JSON.stringify(list || []) === JSON.stringify(r.previous),
    'Reopen the device list',
  )
  m.locks ??= {}
  if (r.ids.length) m.locks[u] = [...new Set(r.ids)]
  else delete m.locks[u]
  for (const device of list || [])
    if (
      !r.ids.includes(device) ||
      Object.keys(h.db.get(box(device))?.packet?.data?.boxes || {}).some(
        (k) => !r.ids.includes(k),
      )
    )
      h.db.del(box(device))
  for (const device of list || [])
    if (
      !r.ids.includes(device) ||
      !r.ids.includes(
        h.db.get('sync:' + h.key + ':' + u + ':' + device)?.data?.author,
      )
    )
      h.db.del('sync:' + h.key + ':' + u + ':' + device)
  for (const c of h.clients)
    if (c.user === u && m.locks[u] && !r.ids.includes(c.device)) c.destroy()
  h.rotate()
  h.save()
  h.broadcast()
}
function voiceRule(m, user, room) {
  if (!room || room.startsWith('dm:')) return {}
  const x = m.studio || {},
    stage = x.stage?.[room],
    v = x.voice?.[user] || {}
  const audience = !!stage && !admin(m, user) && !stage.speakers.includes(user)
  return {
    ...v,
    audience,
    muted: !!(audience || v.muted || v.deaf || x.afk === room),
  }
}
function canSpeak(m, user, room) {
  return !voiceRule(m, user, room).muted
}
function live(h, s, r) {
  const m = h.m,
    u = s.user,
    room = r.room
  check(
    !h.delegated &&
      typeof room === 'string' &&
      s.voice === room &&
      h.allowed(u, room),
    'Join this call first',
  )
  if (r.action === 'watch') {
    const rec = {
      type: 'watch',
      from: u,
      room,
      ...require('./watch.cjs')(r.command, r.time),
    }
    for (const c of h.clients)
      if (c.voice === room && c.user && h.allowed(c.user, room))
        send(c, { activity: rec })
    return
  }
  throw Error('Unknown activity')
}
function handle(h, s, r) {
  const m = h.m,
    u = s.user,
    x = settings(m),
    a = r.action,
    staff = admin(m, u),
    owner = u === m.owner
  const target = r.user,
    person = m.members[target]
  const voiceRoom = (k) =>
    m.channels.some((c) => c.id === k && c.type === 'voice' && visible(m, c, u))
  const requireTarget = () =>
    check(isKey(target) && person, 'Member unavailable')
  const canManage = () => {
    requireTarget()
    check(
      staff &&
        target !== u &&
        target !== m.owner &&
        (owner || !admin(m, target)),
      'Cannot moderate this member',
    )
  }
  const log = (op, t = '') => h.log(u, op, t)
  if (a === 'nickname') {
    requireTarget()
    if (u !== target) canManage()
    person.nickname = field(r.name, 32)
    log('Nickname', target)
  } else if (a === 'rsvp') {
    const e = x.events?.find((e) => e.id === r.event)
    check(e && (!e.room || h.allowed(u, e.room)), 'Event unavailable')
    e.going = e.going.filter((v) => v !== u)
    if (r.going) e.going.push(u)
  } else if (a === 'hand') {
    const stage = x.stage?.[s.voice]
    check(stage, 'Join a stage first')
    stage.hands = stage.hands.filter((id) => id !== u)
    if (r.raise) stage.hands.push(u)
  } else {
    check(staff, 'Administrator permission required')
    if (a === 'event') {
      check(
        Number.isSafeInteger(r.at) &&
          r.at > now() &&
          r.at < now() + 2 * 366 * 86400000,
        'Choose a future date within two years',
      )
      check(!r.room || voiceRoom(r.room), 'Choose a voice channel')
      const title = field(r.title, 80, true)
      const events = (x.events || []).filter((e) => e.at > now() - 86400000)
      check(events.length < 40, 'Remove an older event first')
      x.events = [
        ...events,
        { title, id: token(), at: r.at, room: r.room || '', going: [u] },
      ].sort((a, b) => a.at - b.at)
    } else if (a === 'cancelEvent')
      x.events = (x.events || []).filter((e) => e.id !== r.event)
    else if (a === 'appearance') {
      const banner = field(r.banner || '', 125000)
      check(
        !banner ||
          /^data:image\/(webp|jpeg|png);base64,[a-zA-Z0-9+/=]+$/.test(banner),
        'Invalid banner',
      )
      check(/^#[0-9a-f]{6}$/i.test(r.accent), 'Invalid color')
      const description = field(r.description || '', 260)
      Object.assign(x, { banner, accent: r.accent, description })
    } else if (a === 'raid') {
      check(
        [0, 3, 5, 10, 20].includes(r.limit) &&
          [0, 10, 60, 1440].includes(r.minutes),
        'Choose join limits',
      )
      x.raid = r.limit
      x.lockedUntil = r.minutes ? now() + r.minutes * 60000 : 0
      h.arrivals = []
    } else if (a === 'hierarchy') {
      check(
        owner &&
          Array.isArray(r.order) &&
          r.order.length === Object.keys(m.roles).length &&
          new Set(r.order).size === r.order.length &&
          r.order.every((k) => Object.hasOwn(m.roles, k)),
        'Roles changed. Reopen settings.',
      )
      const icons = r.order.map((k) => field(r.icons?.[k] || '', 8))
      m.roles = Object.fromEntries(
        r.order.map((id, i) => [
          id,
          { ...m.roles[id], rank: i + 1, icon: icons[i] },
        ]),
      )
    } else if (a === 'bot') {
      check(owner, 'Owner permission required')
      canManage()
      check(
        Array.isArray(r.rooms) &&
          r.rooms.length <= 100 &&
          r.rooms.every((k) =>
            m.channels.some((c) => c.id === k && c.type !== 'voice'),
          ),
        'Invalid bot channels',
      )
      const commands = field(r.commands || '', 400)
        .split(/[ ,\n]+/)
        .filter(Boolean)
      check(
        commands.every((c) => /^[a-z][a-z0-9_-]{0,30}$/.test(c)),
        'Use command names without slashes',
      )
      if (r.remove) delete person.bot
      else
        person.bot = {
          posts: person.bot?.posts || 0,
          lastPost: person.bot?.lastPost || 0,
          rooms: [...new Set(r.rooms)],
          commands,
          paused: !!r.paused,
        }
    } else if (a === 'afk') {
      check(!r.room || voiceRoom(r.room), 'Choose a voice channel')
      check([5, 10, 15, 30, 60].includes(r.minutes), 'Invalid idle period')
      x.afk = r.room || ''
      x.idle = r.minutes
    } else if (a === 'stage') {
      check(voiceRoom(r.room), 'Choose a voice channel')
      x.stage ??= {}
      if (r.on) x.stage[r.room] ??= { hands: [], speakers: [] }
      else delete x.stage[r.room]
    } else if (a === 'speaker') {
      requireTarget()
      const stage = x.stage?.[r.room]
      check(
        stage && voiceRoom(r.room) && h.allowed(target, r.room),
        'Select a stage member',
      )
      stage.speakers = stage.speakers.filter((id) => id !== target)
      stage.hands = stage.hands.filter((id) => id !== target)
      if (r.on) stage.speakers.push(target)
    } else if (a === 'voiceControl') {
      canManage()
      const peers = [...h.clients].filter(
        (c) =>
          c.user === target &&
          c.voice &&
          !c.voice.startsWith('dm:') &&
          voiceRoom(c.voice),
      )
      check(peers.length, 'Member is not in a voice channel')
      if (r.control === 'move' || r.control === 'disconnect') {
        if (r.control === 'move')
          check(
            voiceRoom(r.room) &&
              h.allowed(target, r.room) &&
              permission(m, target, 'voice') &&
              [...h.clients].filter((c) => c.voice === r.room).length <
                m.channels.find((c) => c.id === r.room).limit,
            'Destination unavailable',
          )
        for (const c of peers) {
          const room = r.control === 'move' ? r.room : null
          c.voice = null
          send(c, {
            activity: { type: 'move', room, from: u, reason: 'moderation' },
          })
        }
      } else {
        check(['muted', 'deaf'].includes(r.control), 'Choose a voice action')
        x.voice ??= {}
        x.voice[target] = { ...x.voice[target], [r.control]: !!r.on }
      }
    } else throw Error('Unknown Network action')
    log(a, typeof target === 'string' ? target : '')
  }
  h.rotate()
  h.save()
  h.broadcast()
}
function auditData(m, r) {
  const channel = m.channels.find((c) => c.id === r.id)
  const role = m.roles[r.id],
    p = m.members[r.user]
  if (['updateRole', 'dropRole', 'customRole'].includes(r.op)) return role
  if (['channel', 'remove', 'moveChannel'].includes(r.op)) return channel
  if (['role', 'timeout', 'kick', 'ban'].includes(r.op) && p)
    return { role: p.role, extraRoles: p.extraRoles, until: p.until }
  if (r.op === 'rename' || r.op === 'networkPhoto')
    return { name: m.name, welcomeRoom: m.welcomeRoom }
  if (r.op === 'automod') return m.community?.filter
  if (r.op === 'studio') {
    const x = m.studio || {}
    switch (r.action) {
      case 'raid':
        return { limit: x.raid, lockedUntil: x.lockedUntil }
      case 'voiceControl':
        return x.voice?.[r.user]
      case 'nickname':
        return p?.nickname
      case 'appearance':
        return {
          description: x.description,
          accent: x.accent,
          hasBanner: !!x.banner,
        }
      case 'bot':
        return p?.bot
      case 'hierarchy':
        return Object.values(m.roles).map((k) => k.name)
      case 'afk':
        return { room: x.afk, minutes: x.idle }
    }
  }
}
function record(h, s, r) {
  const before = JSON.stringify(auditData(h.m, r))?.slice(0, 900)
  const top = h.m.audit?.[0]
  const result = h.handle(s, r)
  if (h.m.audit?.[0] && top !== h.m.audit[0]) {
    const after = JSON.stringify(
      auditData(h.m, { ...r, id: r.id || result }),
    )?.slice(0, 900)
    if (before !== after) {
      Object.assign(h.m.audit[0], { before, after })
      h.save()
      h.broadcast()
    }
  }
  return result
}
module.exports = {
  handle,
  devices,
  challenge,
  authorize,
  record,
  view,
  voiceRule,
  canSpeak,
  live,
  admit,
  locked,
}
