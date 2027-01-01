const { check, isKey, token } = require('./crypto.cjs')
const { visible, grants } = require('./roles.cjs')
function field(s, n, required = false) {
  check(
    typeof s === 'string' && s.length <= n && (!required || s.trim()),
    'Invalid or missing text',
  )
  return s.trim()
}
function profile(p) {
  const avatar = p.avatar || ''
  check(
    !avatar ||
      (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(
        avatar,
      ) &&
        avatar.length < 36000),
    'Invalid avatar',
  )
  return {
    name: field(p.name, 32, true),
    bio: field(p.bio || '', 300),
    pronouns: field(p.pronouns || '', 32),
    status: field(p.status || '', 64),
    ...(p.status?.trim() &&
      Number.isSafeInteger(p.statusUntil) &&
      p.statusUntil > 0 &&
      p.statusUntil < 8640000000000000 && { statusUntil: p.statusUntil }),
    avatar,
    presence: ['idle', 'busy', 'invisible'].includes(p.presence)
      ? p.presence
      : 'online',
  }
}
function channel(p) {
  check(
    ['text', 'voice', 'announcement', 'forum'].includes(p.type),
    'Invalid channel type',
  )
  return {
    name: field(p.name, 40, true),
    type: p.type,
    topic: field(p.topic || '', 150),
    ...(p.welcome !== undefined ? { welcome: field(p.welcome, 1500) } : {}),
    category: field(p.category || '', 32),
    private: !!p.private || !!p.allow,
    allow: p.allow || '',
    limit: Math.min(16, Math.max(1, Math.floor(Number(p.limit) || 8))),
    slow: Math.min(3600, Math.max(0, Math.floor(Number(p.slow) || 0))),
  }
}
// Clients crop and re-encode locally. Only accept a small, static square WebP.
function networkPhoto(value) {
  if (value === '') return value
  const error = 'Choose a valid Network photo'
  check(
    typeof value === 'string' &&
      value.length <= 32000 &&
      /^data:image\/webp;base64,[a-zA-Z0-9+/]+={0,2}$/.test(value),
    error,
  )
  const b = Buffer.from(value.slice(23), 'base64')
  check(
    b.length >= 30 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.readUInt32LE(4) === b.length - 8 &&
      b.toString('ascii', 8, 12) === 'WEBP',
    error,
  )
  let image = false
  for (let i = 12; i < b.length;) {
    check(i + 8 <= b.length, error)
    const type = b.toString('ascii', i, i + 4),
      n = b.readUInt32LE(i + 4)
    i += 8
    check(i + n + (n % 2) <= b.length && !image, error)
    if (type === 'VP8X') {
      check(
        i === 20 &&
          n === 10 &&
          !(b[i] & 2) &&
          b.readUIntLE(i + 4, 3) === 159 &&
          b.readUIntLE(i + 7, 3) === 159,
        error,
      )
    } else if (type === 'ICCP') {
      // Chromium includes an sRGB profile immediately after VP8X.
      check(i === 38 && n <= 4096 && n >= 128 && b.readUInt32BE(i) === n, error)
    } else if (type === 'VP8 ') {
      check(
        n > 10 &&
          b.readUIntBE(i + 3, 3) === 0x9d012a &&
          b.readUInt16LE(i + 6) === 160 &&
          b.readUInt16LE(i + 8) === 160,
        error,
      )
      image = true
    } else if (type === 'VP8L') {
      check(
        n > 5 &&
          b[i] === 0x2f &&
          (b.readUInt32LE(i + 1) & 0xfffffff) === 159 + (159 << 14),
        error,
      )
      image = true
    } else check(type === 'ALPH', error)
    i += n + (n % 2)
  }
  check(image, error)
  return value
}
function initial(name, owner, template, photo = '') {
  const list = [
    ['general', 'text'],
    ['Lounge', 'voice'],
  ]
  if (template === 'gaming')
    list.push(['looking-for-group', 'text'], ['Squad', 'voice'])
  if (template === 'community')
    list.unshift(['announcements', 'announcement'], ['ideas', 'forum'])
  return {
    name: field(name, 48, true),
    photo: networkPhoto(photo),
    owner,
    members: {},
    bans: {},
    invites: {},
    audit: [],
    channels: list.map(([name, type]) => ({
      ...channel({ name, type }),
      id: token(),
    })),
  }
}
const admin = (meta, user) =>
  meta.owner === user || meta.members[user]?.role === 'admin'
function permission(meta, user, key) {
  return meta.owner === user || grants(meta.roles, meta.members[user], key)
}
function audience(meta, room, me) {
  check(typeof room === 'string' && room.length <= 800)
  if (room.startsWith('dm:')) {
    const users = room.slice(3).split(',')
    check(
      users.length >= 2 &&
        users.length <= 16 &&
        users.every(
          (u) => isKey(u) && meta.members[u] && !meta.members[u].bot,
        ) &&
        users.includes(me) &&
        [...new Set(users)].sort().join(',') === room.slice(3),
      'Private conversation unavailable',
    )
    return users
  }
  const c = meta.channels.find((x) => x.id === room)
  check(c && visible(meta, c, me), 'Channel unavailable')
  return Object.keys(meta.members).filter((u) => visible(meta, c, u))
}
module.exports = {
  networkPhoto,
  visible,
  permission,
  admin,
  initial,
  channel,
  profile,
  field,
  audience,
}
