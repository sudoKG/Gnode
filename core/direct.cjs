// Only local, decrypted client state belongs in this index. A host or a
// volunteer's replica must never be queried for the user's other Networks.
const { permission } = require('./rules.cjs')
const { isKey } = require('./crypto.cjs')

const { roleColor } = require('./roles.cjs')

function participants(room, me) {
  if (!room?.startsWith('dm:') || room.length > 800) return
  const ids = room.slice(3).split(',')
  if (
    ids.length >= 2 &&
    ids.length <= 16 &&
    ids.includes(me) &&
    ids.every(isKey) &&
    [...new Set(ids)].sort().join(',') === room.slice(3)
  )
    return ids
}

function inbox(clients, blocked = []) {
  const contacts = {},
    paths = [],
    peers = [],
    latest = new Map()
  for (const c of clients.values()) {
    const m = c.meta
    if (m?.members[c.me] && c.status !== 'Denied') {
      const online = c.status === 'Connected'
      if (c.route?.independent) {
        if (c.ids?.some((u) => blocked.includes(u)) || blocked.includes(c.user))
          continue
        peers.push({
          key: c.key,
          meta: m,
          status: c.status,
          error: c.error,
          trusted: c.trusted === true,
          user: c.user,
          room: c.room,
        })
        if (!latest.has(c.room))
          latest.set(c.room, {
            room: c.room,
            key: c.key,
            time: 0,
            author: c.user || c.ids.find((u) => u !== c.me),
          })
      }
      paths.push({
        ...(c.route?.independent && {
          independent: true,
          room: c.room,
          trusted: c.trusted === true,
          group: !!c.group,
          callReady: !!m.callReady,
        }),
        key: c.key,
        name: m.name,
        online,
        writable:
          (!c.route?.independent || c.trusted === true) &&
          permission(m, c.me, 'post'),
      })
      for (const [id, p] of Object.entries(m.members)) {
        if (id === c.me || blocked.includes(id)) continue
        const contact = (contacts[id] ??= { keys: [] })
        contact.keys.push(c.key)
        if (!contact.name || online) {
          contact.name = p.name
          contact.avatar = p.avatar
        }
      }
    }
    const add = (room, time, author) => {
      if (!room.startsWith('dm:') || latest.get(room)?.time >= time) return
      const ids = participants(room, c.me)
      if (!ids?.includes(author) || ids.some((id) => blocked.includes(id)))
        return
      latest.set(room, { room, key: c.key, time, author })
    }
    for (const { latest } of c.directRooms.values())
      add(latest.room, latest.time, latest.author)
    for (const {
      event: { data },
    } of c.pending)
      if (data.kind === 'message') add(data.room, Number.MAX_SAFE_INTEGER, c.me)
  }
  return {
    contacts,
    paths,
    peers,
    threads: [...latest.values()].sort((a, b) => b.time - a.time),
  }
}

function history(clients, room) {
  const rows = []
  for (const c of clients.values()) {
    const ids = participants(room, c.me)
    if (!ids) continue
    const append = (msg) => {
      if (msg.room === room && ids.includes(msg.author)) {
        rows.push({
          ...msg,
          ...(c.route?.independent &&
            c.pending.some((p) => p.event.data.uid === msg.id) && {
              pending: true,
            }),
          source: c.key,
          sourceName: msg.archived ? msg.sourceName : c.meta?.name,
          roleColor: roleColor(c.meta?.roles, c.meta?.members[msg.author]),
        })
      }
    }
    if (c.room === room && c.archived)
      for (const msg of c.archived(clients)) append(msg)
    for (const msg of c.directRooms.get(room)?.messages.values() || [])
      append(msg)
    if (c.pending.some((p) => p.event.data.room === room))
      for (const msg of c.outbox())
        if (msg.kind === 'message' && !c.messages.has(msg.id)) append(msg)
  }
  return rows.sort(
    (a, b) => Number(!!a.pending) - Number(!!b.pending) || a.time - b.time,
  )
}
module.exports = { inbox, history, participants }
