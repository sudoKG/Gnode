// Network-owned preferences travel in the same signed state as channels.
const { check, token } = require('./crypto.cjs')
const { admin, field } = require('./rules.cjs')
const { interestRole, setRoles } = require('./roles.cjs')
function settings(m, r, u) {
  const before = m.community || {}
  const rules = field(r.rules || '', 1200),
    intro = field(r.intro || '', 350)
  const burst = Number(r.burst || 0)
  check([0, 3, 5, 10].includes(burst), 'Choose a supported message limit')
  const start = r.start || ''
  check(
    !start ||
      m.channels.some(
        (c) => c.id === start && !c.private && !c.allow && c.type !== 'voice',
      ),
    'Choose a public text channel',
  )
  const interests = r.interests ?? before.interests ?? []
  const same =
    JSON.stringify(interests) === JSON.stringify(before.interests || [])
  check(same || u === m.owner, 'Only the owner can choose interest roles')
  check(
    Array.isArray(interests) &&
      interests.length <= 12 &&
      new Set(interests).size === interests.length &&
      interests.every((id) => typeof id === 'string' && interestRole(m, id)),
    'Choose up to 12 roles with ordinary member access only',
  )
  const revision =
    same &&
    before.rules === rules &&
    before.intro === intro &&
    before.start === start
      ? before.revision
      : token()
  m.community = { ...before, intro, rules, revision, start, burst, interests }
}
function media(kind, src) {
  check(
    ['emoji', 'sticker', 'sound'].includes(kind) &&
      typeof src === 'string' &&
      src.length <= 88000 &&
      (kind === 'sound'
        ? /^data:audio\/(?:mpeg|wav|ogg|webm);base64,[a-zA-Z0-9+/]+=*$/
        : /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+=*$/
      ).test(src),
    'Choose a supported file up to 64 KiB',
  )
}
// Verify attachment sources on receipt too. A signed host can still supply
// hostile URLs. A Network library must never trigger a third-party fetch.
function validate(cfg) {
  if (cfg == null) return
  check(typeof cfg === 'object')
  const assets = cfg.assets || []
  check(Array.isArray(assets) && assets.length <= 32)
  let size = 0
  for (const a of assets) {
    check(
      typeof a.id === 'string' &&
        /^[\w-]{24}$/.test(a.id) &&
        typeof a.name === 'string' &&
        /^[a-z0-9_-]{1,24}$/.test(a.name),
    )
    media(a.kind, a.src)
    size += a.src.length
  }
  check(size <= 262144)
}
function expression(m, r) {
  const cfg = m.community || {},
    assets = cfg.assets || []
  if (r.remove) {
    check(
      assets.some((x) => x.id === r.remove),
      'Media item already removed',
    )
    m.community = { ...cfg, assets: assets.filter((x) => x.id !== r.remove) }
    return
  }
  if (r.kind === 'editSound') {
    const previous = assets.find((a) => a.id === r.id && a.kind === 'sound')
    check(previous, 'Sound already removed')
    media('sound', r.src)
    const updated = assets.map((a) =>
      a === previous ? { ...a, src: r.src } : a,
    )
    check(
      updated.reduce((n, a) => n + a.src.length, 0) <= 262144,
      'Library full. Shorten your sound.',
    )
    m.community = { ...cfg, assets: updated }
    return
  }
  const { kind, src } = r,
    name = field(r.name, 24, true).toLowerCase()
  check(
    /^[a-z0-9_-]+$/.test(name) &&
      !assets.some((x) => x.id !== r.rename && x.name === name),
    'Choose a unique name with letters, numbers, underscores or dashes',
  )
  if (r.rename) {
    check(
      assets.some((x) => x.id === r.rename),
      'Media item already removed',
    )
    m.community = {
      ...cfg,
      assets: assets.map((x) => (x.id === r.rename ? { ...x, name } : x)),
    }
    return
  }
  media(kind, src)
  check(
    assets.length < 32 &&
      assets.reduce((n, x) => n + x.src.length, src.length) <= 262144,
    'Network media library full. Remove an item first.',
  )
  m.community = {
    ...cfg,
    assets: [...assets, { id: token(), kind, name, src }],
  }
}
function accept(m, u, r) {
  check(
    m.community?.revision && r.revision === m.community.revision,
    'The welcome guide changed. Review it again.',
  )
  const ids = r.interests || []
  check(Array.isArray(ids))
  if (ids.length) {
    const person = m.members[u]
    check(
      person.role === 'member' &&
        u !== m.owner &&
        !person.extraRoles?.length &&
        person.acceptedGuide !== r.revision &&
        ids.length <= 12 &&
        new Set(ids).size === ids.length &&
        ids.every(
          (id) => m.community.interests?.includes(id) && interestRole(m, id),
        ),
      'Interest roles changed. Ask an administrator for help.',
    )
    setRoles(person, ids)
  }
  m.members[u].acceptedGuide = r.revision
}
function requireRules(m, u, room) {
  if (room && !room.startsWith('dm:') && m.community?.rules && !admin(m, u))
    check(
      m.members[u].acceptedGuide === m.community.revision,
      'Accept this Network’s rules first',
    )
}
function rate(h, u, room) {
  const n = h.m.community?.burst
  if (!n || admin(h.m, u) || room.startsWith('dm:')) return
  h.bursts ??= new Map()
  const now = Date.now(),
    times = (h.bursts.get(u) || []).filter((x) => x > now - 10000)
  check(times.length < n, 'Posting too quickly. Wait a few seconds and retry.')
  h.bursts.set(u, [...times, now])
}
function flair(m, u, r) {
  check(
    ['', 'tide', 'ember', 'lilac', 'leaf', 'sky'].includes(r.theme),
    'Unknown profile color',
  )
  const accent = r.accent || '',
    avatar = r.avatar || ''
  check(!accent || /^#[0-9a-f]{6}$/i.test(accent), 'Invalid color')
  check(
    !avatar ||
      (/^data:image\/(gif|png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(
        avatar,
      ) &&
        avatar.length <= 24000),
    'Choose a smaller Network avatar',
  )
  const extra = {}
  const interests = r.interests || []
  check(
    Array.isArray(interests) && interests.length <= 6,
    'Choose up to six interests',
  )
  if (interests.length)
    extra.interests = [...new Set(interests.map((tag) => field(tag, 24, true)))]
  const website = field(r.website || '', 180)
  if (website) {
    let url
    try {
      url = new URL(website)
    } catch {}
    check(
      url?.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        /^https:\/\/[^\s\\]+$/i.test(website),
      'Use an HTTPS website without sign-in details',
    )
    extra.website = website
  }
  for (const [name, value] of Object.entries({
    accent,
    avatar,
    pronouns: field(r.pronouns || '', 32),
    bio: field(r.bio || '', 300),
  }))
    if (value) extra[name] = value
  m.members[u].flair = {
    theme: r.theme,
    motto: field(r.motto || '', 48),
    ...extra,
  }
}
module.exports = {
  validate,
  settings,
  expression,
  accept,
  requireRules,
  rate,
  flair,
}
