// The primary indexes event IDs and coordinates pages. Only a member who
// received the post can supply its text. Each excerpt remains author-signed.
const { check, isKey, verify, seal, open, excerpt } = require('./crypto.cjs')
const size = 25
function publicChat(meta, room) {
  return meta?.channels.some(
    (c) =>
      c.id === room &&
      !c.private &&
      !c.allow &&
      ['text', 'announcement', 'forum'].includes(c.type),
  )
}
const proofs = new WeakMap()
function remember(message, item, body) {
  const d = item.event.data
  if (d.kind === 'edit' && !proofs.has(message)) return
  proofs.delete(message)
  if (item.shareText && d.shareText && body.excerpt && message.text)
    proofs.set(message, { revision: d.uid, sig: body.excerpt })
}
function share(c, { room, user, ids, nonce }) {
  check(
    publicChat(c.meta, room) &&
      isKey(user) &&
      c.meta.members[user] &&
      Array.isArray(ids) &&
      ids.length <= size &&
      typeof nonce === 'string' &&
      nonce.length === 24,
  )
  const rows = []
  for (const id of ids) {
    const msg = c.messages.get(id)
    const proof = proofs.get(msg)
    if (msg?.room === room && proof) rows.push({ id, text: msg.text, ...proof })
  }
  const event = seal(c.seed, c.key, room, 'history', nonce, [user], rows)
  c.request('historyReply', { user, event }).catch(() => {})
}
function receive(c, room, { event, entries, before, more }) {
  check(
    publicChat(c.meta, room) &&
      Array.isArray(entries) &&
      entries.length <= size,
  )
  if (!entries.length) return { more: false }
  check(
    event.data.room === room &&
      event.data.kind === 'history' &&
      Number.isSafeInteger(before) &&
      before >= 0,
  )
  const rows = open(c.seed, c.key, event)
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= size)
  const verified = new Map()
  for (const entry of entries) {
    const { id, revision, time, author } = entry
    if (entry.order !== undefined) {
      const o = entry.order
      check(
        Array.isArray(o) &&
          o.length === 3 &&
          o[2] === id &&
          require('./mesh-order.cjs').valid(o.slice(0, 2)),
        'Invalid history order',
      )
    }
    const row = rows.find((x) => x.id === id && x.revision === revision)
    if (!row) continue
    const { text, sig } = row
    check(
      /^[\w-]{24}$/.test(id) &&
        /^[\w-]{24}$/.test(revision) &&
        Number.isSafeInteger(time) &&
        typeof text === 'string' &&
        text.length <= 8000 &&
        verify(author, excerpt(c.key, room, id, revision, text), sig),
      'Invalid channel excerpt',
    )
    if (c.messages.has(id)) continue
    const msg = {
      id,
      room,
      author,
      time: entry.order?.[0] ?? time,
      ...(entry.order && { meshOrder: entry.order }),
      text,
      edited: revision !== id,
      reactions: {},
      votes: {},
      earlier: true,
    }
    proofs.set(msg, { revision, sig })
    verified.set(id, msg)
  }
  // Keep the order expected by search, replies and the scroll anchor. Never
  // advance an event cursor or emit a new-message notification for an excerpt.
  if (verified.size)
    c.messages = new (require('./message-index.cjs'))([
      ...verified,
      ...c.messages,
    ])
  return { before, more: !!more }
}
function page(c, room, older = false) {
  if (
    !c.meta?.history ||
    !publicChat(c.meta, room) ||
    c.status !== 'Connected' ||
    c.delegate
  )
    return
  let state = c.pages.get(room)
  if (!state || (older && !state.loading && state.more)) {
    const before = state?.before
    state = { before, loading: true, more: true }
    c.pages.set(room, state)
    c.request('history', { room, before })
      .then((result) => {
        if (c.pages.get(room) !== state) return
        c.pages.set(room, receive(c, room, result))
      })
      .catch(() => {
        if (c.pages.get(room) === state)
          c.pages.set(room, { before, more: true, retry: true })
      })
      .finally(() => c.emit('change'))
  }
  return state
}
module.exports = { size, publicChat, remember, share, page }
