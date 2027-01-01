const { check, token, verify } = require('./crypto.cjs')
const { size, publicChat } = require('./recent.cjs')

// Rebuildable metadata only. No message bodies, attachments or private rooms.
function record(index, item) {
  const d = item.event.data
  if (d.kind === 'message' && item.shareText && d.shareText) {
    if (!index.has(d.room)) index.set(d.room, { ids: [], byId: new Map() })
    const rows = index.get(d.room)
    rows.ids.push(d.uid)
    rows.byId.set(d.uid, {
      id: d.uid,
      revision: d.uid,
      ...(d.clock && {
        order: require('./mesh-order.cjs').stamp(d, item.time),
      }),
      author: d.author,
      time: item.time,
    })
  } else if (d.kind === 'edit' || d.kind === 'delete') {
    const rows = index.get(d.room)?.byId
    const row = rows?.get(d.ref)
    if (!row) return
    if (d.kind === 'delete' || !item.shareText || !d.shareText)
      rows.delete(d.ref)
    else {
      const order = require('./mesh-order.cjs'),
        stamp = order.stamp(d, item.time)
      if (!row.editOrder || order.compare(stamp, row.editOrder) > 0)
        rows.set(d.ref, { ...row, revision: d.uid, editOrder: stamp })
    }
  }
}
function index(h) {
  if (!h.historyIndex) {
    const rooms = new Map()
    for (const item of h.db.rows(h.scope)) record(rooms, item)
    h.historyIndex = rooms
  }
  return h.historyIndex
}
function allowed(h, user, room, entry) {
  return (
    entry &&
    entry.time < h.m.members[user]?.historyBefore &&
    publicChat(h.m, room) &&
    h.allowed(user, room)
  )
}
const deferred = Symbol('history pending')
function request(h, s, r) {
  const { room, before, rid } = r
  const cutoff = h.m.members[s.user].historyBefore
  check(
    !h.delegated &&
      s.history &&
      cutoff &&
      publicChat(h.m, room) &&
      h.allowed(s.user, room),
  )
  check(before === undefined || (Number.isSafeInteger(before) && before > 0))
  const jobs = (s.historyJobs ??= new Map())
  for (const [nonce, job] of jobs)
    if (job.expires < Date.now()) jobs.delete(nonce)
  check(jobs.size < 4, 'Too many simultaneous history requests')
  const rows = index(h).get(room)
  if (!rows) return { entries: [] }
  // Stable offsets into an append-only ID list. Deletions remove the
  // metadata, leaving a gap. New arrivals never shift a previous cursor.
  const entries = []
  let cursor = Math.min(before ?? rows.ids.length, rows.ids.length)
  while (cursor > 0) {
    const row = rows.byId.get(rows.ids[cursor - 1])
    if (row && row.time < cutoff) {
      if (entries.length === size) break
      entries.push(row)
    }
    cursor--
  }
  entries.reverse()
  if (!entries.length) return { entries: [] }
  const candidates = [...h.clients].filter(
    (c) =>
      c.user &&
      c.user !== s.user &&
      c.history &&
      h.m.members[c.user] &&
      !c.destroyed &&
      h.allowed(c.user, room),
  )
  // A Mesh host can supply excerpts only if it received the whole page
  // as a member. Never give a mirror access to additional message keys.
  const volunteer = (c) =>
    h.m.sharing?.mesh &&
    c.mirror &&
    c.meshReport?.until > Date.now() &&
    h.m.sharing.hosts.some(
      (x) => x.mesh === 1 && x.key === c.offer?.key && x.user === c.user,
    ) &&
    (h.m.members[c.user].historyBefore || 0) < entries[0].time
      ? 1
      : 0
  const age = (c) =>
    c.user === h.m.owner ? 0 : h.m.members[c.user].historyBefore || 1
  const source = candidates.sort(
    (a, b) => volunteer(b) - volunteer(a) || age(a) - age(b),
  )[0]
  check(source, 'Waiting for another member to share earlier messages')
  const nonce = token()
  jobs.set(nonce, {
    rid,
    cursor,
    source,
    room,
    entries,
    expires: Date.now() + 14000,
  })
  h.send(source, {
    shareHistory: { user: s.user, room, nonce, ids: entries.map((x) => x.id) },
  })
  return deferred
}
function reply(h, s, { user, event }) {
  const d = event.data
  const target = [...h.clients].find(
    (c) => c.user === user && c.historyJobs?.has(d.ref),
  )
  const job = target?.historyJobs.get(d.ref)
  check(
    job &&
      job.source === s &&
      job.expires >= Date.now() &&
      d.room === job.room &&
      d.kind === 'history' &&
      d.network === h.key &&
      d.author === s.user &&
      Object.keys(d.boxes).length === 1 &&
      d.boxes[user] &&
      d.body.length < 2000000 &&
      verify(s.user, d, event.sig),
  )
  target.historyJobs.delete(d.ref)
  const { rid, room, entries, cursor } = job
  // Recheck permissions and revisions after the round trip. Drop the entire
  // encrypted page if even one message changed while it was being shared.
  if (
    !entries.every(
      (row) =>
        allowed(h, user, room, row) &&
        index(h).get(room)?.byId.get(row.id) === row,
    )
  )
    return h.send(target, { rid, error: 'Channel history changed. Try again.' })
  h.send(target, {
    rid,
    result: { event, entries, more: cursor > 0, before: cursor },
  })
}
module.exports = { record, index, allowed, request, reply, deferred }
