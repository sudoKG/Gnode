const { mentioned } = require('./roles.cjs')
// Compute the inbox from local unread cursors. Never index message bodies twice.
function collect(chats, prefs = {}) {
  const rows = [],
    seen = new Set()
  for (const c of chats.values()) {
    const m = c.meta
    if (!m || !c.reads) continue
    const add = (kind, user, room, time, id, detail) => {
      if (prefs.blocked?.includes(user) || seen.has(id)) return
      seen.add(id)
      rows.push({
        kind,
        user,
        name: m.members[user]?.nickname || m.members[user]?.name || 'Member',
        network: m.name,
        key: c.key,
        room,
        time,
        id,
        detail,
      })
    }
    for (const [id, { author, room }] of c.reads.pending) {
      const msg = c.messages.get(id)
      if (!msg) continue
      const kind = mentioned(msg, c.me)
        ? 'Mention'
        : msg.reply && c.messages.get(msg.reply)?.author === c.me
          ? 'Reply'
          : room.startsWith('dm:')
            ? 'Message'
            : null
      if (kind) add(kind, author, room, msg.time, id)
    }
    for (const a of m.social || [])
      if (a.to === c.me && !a.accepted)
        add('Friend request', a.from, null, 0, c.key + ':' + a.from)
    if (c.status !== 'Connected') continue
    for (const [user, p] of Object.entries(m.members))
      if (
        user !== c.me &&
        p.voice?.startsWith('dm:') &&
        p.voice.slice(3).split(',').includes(c.me) &&
        !m.members[c.me]?.voice
      )
        add('Incoming call', user, p.voice, 0, 'call:' + p.voice)
    for (const e of m.studio?.events || [])
      if (e.going.includes(c.me) && e.at > Date.now() - 3600000)
        add('Event', m.owner, e.room, e.at, e.id, e.title)
  }
  const pinned = rows.filter((r) => !r.time || r.kind === 'Event')
  return [
    ...pinned,
    ...rows
      .filter((r) => r.time && r.kind !== 'Event')
      .sort((a, b) => b.time - a.time)
      .slice(0, 80),
  ]
}
module.exports = { collect }
