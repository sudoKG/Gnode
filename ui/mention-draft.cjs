const { visible, builtIn, mentionGrants } = require('../core/roles.cjs')

function permitted(context) {
  return context?.groupMentions &&
    context.channel &&
    !context.room.startsWith('dm:')
    ? mentionGrants(context, context.me)
    : []
}

function groupOptions(context, query) {
  const rights = permitted(context)
  if (!rights.length) return []
  const groups = []
  for (const kind of ['here', 'everyone']) {
    if (rights.includes(kind) && kind.startsWith(query))
      groups.push({ kind, name: kind, id: kind })
  }
  if (rights.includes('role')) {
    const roles = Object.entries(context.roles || {}).map(([id, r]) => ({
      id,
      name: r.name,
      color: r.color,
    }))
    roles.push(...Object.entries(builtIn).map(([id, name]) => ({ id, name })))
    for (const role of roles) {
      if (role.name.toLowerCase().includes(query))
        groups.push({ ...role, kind: 'role' })
    }
  }
  return groups
}

function suggestions(context, query, trigger) {
  if (trigger && trigger !== '@') {
    if (!context.channel || context.room?.startsWith('dm:')) return []
    const channels = trigger === '#'
    return (channels ? context.channels || [] : context.community?.assets || [])
      .filter(
        (x) =>
          (channels ? x.type !== 'voice' : x.kind !== 'sound') &&
          x.name.toLowerCase().includes(query),
      )
      .map((x) => ({ ...x, kind: channels ? 'channel' : x.kind }))
  }
  const { members, owner, room, channel, me, blocked } = context
  const dm = room?.startsWith('dm:') ? room.slice(3).split(',') : null
  const people = Object.entries(members)
    .filter(
      ([id, p]) =>
        p.name &&
        !blocked?.includes(id) &&
        (dm
          ? dm.includes(id)
          : channel && visible({ owner, members }, channel, id)) &&
        p.name.toLowerCase().includes(query),
    )
    .map(([id, p]) => ({ ...p, id }))
    .sort((a, b) => {
      const rank = (p) =>
        (p.id === me ? 4 : 0) +
        (p.name.toLowerCase().startsWith(query) ? 0 : 2) +
        (p.presence === 'offline' ? 1 : 0)
      return (
        rank(a) - rank(b) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      )
    })
  const groups = groupOptions(context, query)
  // A partial name should not preselect a broadcast over a matching person.
  const first = groups.some((group) => group.name.toLowerCase() === query)
    ? people.filter((p) => p.name.toLowerCase() === query).length
    : 1
  people.splice(first, 0, ...groups)
  return people
}

// Offsets use the same UTF-16 indices as input.selectionStart. Keep the
// display text readable even in clients that don't understand mentions.
function updateDraft(draft, text, caret) {
  const old = draft.text
  if (old === text) return draft
  if (!draft.mentions?.length) return { text }
  // Match from the caret so inserting/deleting repeated words doesn't
  // accidentally transfer an identity to a different occurrence.
  let suffix = 0
  while (
    suffix < text.length - caret &&
    suffix < old.length &&
    old[old.length - suffix - 1] === text[text.length - suffix - 1]
  )
    suffix++
  let start = 0
  while (
    start < old.length - suffix &&
    start < text.length - suffix &&
    old[start] === text[start]
  )
    start++
  return replaceRange(
    draft,
    start,
    old.length - suffix,
    text.slice(start, text.length - suffix),
  )
}

function replaceRange({ text, mentions = [] }, start, end, insert, tag) {
  const delta = insert.length - (end - start)
  const before = mentions.filter((m) => m.end <= start)
  const after = mentions
    .filter((m) => m.start >= end)
    .map((m) => ({ ...m, start: m.start + delta, end: m.end + delta }))
  return {
    text: text.slice(0, start) + insert + text.slice(end),
    mentions: [...before, ...(tag ? [tag] : []), ...after],
  }
}

function messageBody({ text, mentions }, context) {
  const offset = text.length - text.trimStart().length
  const result = { text: text.trim() }
  const tags = (mentions || []).map(({ id, kind, start, end }) => ({
    id,
    ...(kind && { kind }),
    start: start - offset,
    end: end - offset,
  }))
  // A complete @here or @everyone also works when sent with the send button.
  // Personal and role names require an explicit choice to resolve duplicates.
  const rights = permitted(context)
  if (rights.length) {
    for (const match of result.text.matchAll(
      /@(everyone|here)(?=$|[\s.,!?;:)\]}])/gi,
    )) {
      const kind = match[1].toLowerCase(),
        start = match.index,
        end = start + match[0].length
      if (tags.length >= 96) break
      if (
        rights.includes(kind) &&
        mentionQuery(result, end)?.start === start &&
        !tags.some((tag) => tag.start < end && tag.end > start)
      ) {
        tags.push({ kind, id: kind, start, end })
      }
    }
  }
  if (tags.length) result.mentions = tags.sort((a, b) => a.start - b.start)
  return result
}

function mentionQuery({ text, mentions }, caret) {
  if (caret == null) return
  const prefix = text.slice(0, caret)
  const match = prefix.match(
    /(?:^|[\s([{>,!?:;"'*~])([@#:])([^@#:\r\n]{0,40})$/u,
  )
  if (
    !match ||
    match[2].startsWith(' ') ||
    (match[1] === '@' && match[2].length > 32)
  )
    return
  const start = caret - match[2].length - 1
  if (mentions?.some((m) => m.start <= start && start < m.end)) return
  if ((prefix.match(/\x60/g)?.length || 0) % 2) return
  return {
    start,
    query: match[2].toLowerCase(),
    ...(match[1] !== '@' && { trigger: match[1] }),
  }
}

function insertTag(draft, start, caret, member, limit = 8000) {
  const asset = ['emoji', 'sticker'].includes(member.kind)
  const label = asset
    ? ':' + member.name + ':'
    : (member.kind === 'channel' ? '#' : '@') +
      member.name.replace(/[\r\n]/g, ' ')
  const end = start + label.length
  const space =
    draft.text.length - caret + end < limit &&
    !/^[\s.,!?;:)\]}]/.test(draft.text.slice(caret))
  const insert = label + (space ? ' ' : '')
  const next = replaceRange(draft, start, caret, insert, {
    id: member.id,
    ...(member.kind && { kind: member.kind }),
    start,
    end,
  })
  return { draft: next, caret: start + insert.length }
}

module.exports = {
  suggestions,
  updateDraft,
  messageBody,
  mentionQuery,
  insertTag,
}
