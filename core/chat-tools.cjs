function search(m, q, meta) {
  const person = meta?.members?.[m.author] || {}
  const names = [person.name, person.nickname, m.author]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  const channel = meta?.channels?.find((c) => c.id === m.room)?.name || ''
  const files = [m.file, ...(m.files || [])].filter(Boolean)
  const plain = [m.text, ...files.map((f) => f.name), names]
    .join(' ')
    .toLowerCase()
  return (q.toLowerCase().match(/(?:[^\s"]+|"[^"]*")+/g) || []).every(
    (term) => {
      term = term.replaceAll('"', '')
      const i = term.indexOf(':'),
        v = term.slice(i + 1)
      if (i > 0 && v)
        switch (term.slice(0, i)) {
          case 'from':
            return names.includes(v.replace(/^@/, ''))
          case 'in':
            return channel.toLowerCase().includes(v.replace(/^#/, ''))
          case 'has':
            return v === 'link'
              ? /https?:\/\//i.test(m.text)
              : v === 'file'
                ? !!files.length
                : v === 'poll'
                  ? !!m.poll
                  : files.some(
                      (f) =>
                        f.url?.startsWith('data:' + v + '/') || f.type === v,
                    )
          case 'before':
            return m.time < new Date(v + 'T00:00:00').getTime()
          case 'after':
            return m.time >= new Date(v + 'T00:00:00').getTime()
          case 'is':
            return v === 'pinned' ? !!m.pin : v === 'reply' ? !!m.reply : false
        }
      return plain.includes(term)
    },
  )
}
function muted(prefs, key, room) {
  return [room, key].some((id) => prefs.mutedUntil?.[id] > Date.now())
}
function attachments(body) {
  return (Array.isArray(body.files) ? body.files : [])
    .slice(0, 10)
    .flatMap((f) => {
      if (require('./parts.cjs').valid(f))
        return [
          {
            id: f.id,
            name: f.name,
            count: f.count,
            hash: f.hash,
            size: f.size,
            type: ['image', 'video', 'audio'].includes(f.type)
              ? f.type
              : 'file',
          },
        ]
      if (
        typeof f?.name === 'string' &&
        typeof f.url === 'string' &&
        /^data:[\w.+/-]*;base64,[a-zA-Z0-9+/=]+$/.test(f.url)
      )
        return [{ name: f.name.slice(0, 160), url: f.url }]
      return []
    })
}
function expire(c) {
  clearTimeout(c.expiryTimer)
  if (c.closed) return
  let next = Infinity,
    changed = false
  const keep = c.pending.filter(({ event }) => {
    const t = event.data.expires
    if (!t) return true
    if (t <= Date.now()) return false
    next = Math.min(next, t)
    return true
  })
  if (keep.length !== c.pending.length) {
    c.pending = keep
    c.savePending()
    changed = true
  }
  for (const [uid, m] of c.messages) {
    if (!m.expires) continue
    if (m.expires > Date.now()) {
      next = Math.min(next, m.expires)
      continue
    }
    c.db.remove(c.scope, uid)
    for (const related of c.expiringEdits?.get(uid) || [])
      c.db.remove(c.scope, related)
    c.expiringEdits?.delete(uid)
    c.messages.delete(uid)
    c.reads.pending.delete(uid)
    const t = c.directRooms.get(m.room)
    if (t) {
      t.messages.delete(uid)
      if (!t.messages.size) c.directRooms.delete(m.room)
      else if (t.latest === m) t.latest = [...t.messages.values()].at(-1)
    }
    changed = true
  }
  if (next < Infinity) {
    c.expiryTimer = setTimeout(
      () => expire(c),
      Math.max(1, Math.min(604800000, next - Date.now())),
    )
    c.expiryTimer.unref?.()
  }
  if (changed) c.emit('change')
}
function results(c, q, prefs) {
  if (!c?.meta || typeof q !== 'string' || q.length > 240) return []
  const rows = [],
    rooms = new Map(
      c.meta.channels
        .filter((ch) => ch.type !== 'voice')
        .map((ch) => [ch.id, ch.name]),
    )
  for (const m of c.messages.values()) {
    if (
      !rooms.has(m.room) ||
      prefs.blocked?.includes(m.author) ||
      !search(m, q, c.meta)
    )
      continue
    const person = c.meta.members[m.author]
    rows.push({
      id: m.id,
      name: person?.nickname || person?.name || 'Former member',
      channel: rooms.get(m.room),
      time: m.time,
      text: m.text?.slice(0, 500) || m.file?.name || m.files?.[0]?.name,
    })
  }
  return rows.sort((a, b) => b.time - a.time).slice(0, 100)
}
module.exports = { results, search, muted, attachments, expire }
