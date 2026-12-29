const { check, open, seal, verify, bytes } = require('./crypto.cjs')
const { admin, field } = require('./rules.cjs')
function configure(m, r) {
  const words = [
    ...new Set(
      field(r.words || '', 1200)
        .split(/[\n,]/)
        .map((w) => w.trim().normalize('NFKC').toLowerCase())
        .filter(Boolean),
    ),
  ]
  check(
    words.length <= 40 && words.every((w) => w.length <= 48),
    'Choose up to 40 phrases of 48 characters each',
  )
  check(
    [0, 3, 5, 10].includes(r.mentions) && [0, 3, 5, 10].includes(r.burst),
    'Invalid limits',
  )
  m.community = {
    ...m.community,
    burst: r.burst,
    filter: { words, invites: !!r.invites, mentions: r.mentions },
  }
}
function reason(m, author, room, body) {
  const f = m?.community?.filter
  if (!f || room.startsWith('dm:') || admin(m, author)) return ''
  const text = String(body.text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, '')
  if (
    Array.isArray(f.words) &&
    f.words.some((w) => typeof w === 'string' && w && text.includes(w))
  )
    return 'Blocked phrase'
  if (
    f.invites &&
    /(gnode:(?:\/\/)?|#(?:join|s)\/|discord(?:\.gg\/|\.com\/invite\/))/i.test(
      text,
    )
  )
    return 'Invite link'
  if (
    f.mentions &&
    Math.max(
      Array.isArray(body.mentions)
        ? body.mentions.filter((t) => t?.kind !== 'channel').length
        : 0,
      (text.match(/@\S/g) || []).length,
    ) > f.mentions
  )
    return 'Too many mentions'
  return ''
}
function staff(m) {
  return Object.keys(m.members).filter((u) => admin(m, u))
}
function report(c, { id, note }) {
  const msg = c.messages.get(id)
  check(
    msg && msg.author !== c.me && !msg.room.startsWith('dm:'),
    'Choose a channel post from another member',
  )
  return {
    packet: seal(c.seed, c.key, msg.room, 'report', id, staff(c.meta), {
      author: msg.author,
      excerpt: String(msg.text || msg.file?.name || '').slice(0, 800),
      note: field(note, 500, true),
    }),
  }
}
function list(c, rows) {
  const out = []
  for (const { packet, time } of rows) {
    try {
      const { author, excerpt, note } = open(c.seed, c.key, packet)
      if (packet.data.kind !== 'report') continue
      out.push({
        author,
        excerpt: field(excerpt, 800),
        note: field(note, 500, true),
        time,
        room: packet.data.room,
        id: packet.data.uid,
        by: packet.data.author,
        post: packet.data.ref,
      })
    } catch {
      out.push({ time, id: packet.data.uid, locked: true })
    }
  }
  return out
}
function handle(h, u, r) {
  const m = h.m,
    slot = 'reports:' + h.key,
    rows = h.db.get(slot) || []
  if (r.op === 'report') {
    const p = r.packet,
      d = p?.data,
      ids = staff(m)
    check(
      d &&
        d.author === u &&
        d.network === h.key &&
        d.kind === 'report' &&
        /^[\w-]{24}$/.test(d.uid) &&
        /^[\w-]{24}$/.test(d.ref) &&
        !d.room.startsWith('dm:') &&
        h.allowed(u, d.room) &&
        bytes(p).length <= 24000 &&
        verify(u, d, p.sig),
      'Invalid report',
    )
    const original = h.db.event(h.scope, d.ref)?.event?.data
    check(
      original &&
        original.kind === 'message' &&
        original.room === d.room &&
        original.author !== u &&
        original.boxes[u],
      'Report a post you received',
    )
    check(
      Object.keys(d.boxes).length === ids.length &&
        ids.every((id) => d.boxes[id]),
      'Moderator list changed. Reopen the message.',
    )
    check(
      rows.length < 100 &&
        !rows.some(
          (x) => x.packet.data.author === u && x.packet.data.ref === d.ref,
        ),
      'Report already sent or queue full',
    )
    check(
      rows.filter(
        (x) => x.packet.data.author === u && x.time > Date.now() - 60000,
      ).length < 4,
      'Wait before reporting again',
    )
    rows.unshift({ packet: p, time: Date.now() })
    h.db.set(slot, rows)
    h.broadcast()
    return
  }
  check(admin(m, u), 'Administrator permission required')
  if (r.op === 'reports') return rows
  check(
    r.op === 'resolveReport' && rows.some((x) => x.packet.data.uid === r.id),
    'Report unavailable',
  )
  h.db.set(
    slot,
    rows.filter((x) => x.packet.data.uid !== r.id),
  )
  h.log(u, 'resolveReport', r.id)
  h.save()
  h.broadcast()
}
module.exports = { configure, reason, report, list, handle }
