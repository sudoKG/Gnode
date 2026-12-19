const { check } = require('./crypto.cjs')
function group(c) {
  return c.category || (c.type === 'voice' ? 'Voice channels' : 'Text channels')
}
// Use stable keys instead of offsets so a stale gesture cannot move a different item.
function reorder(list, id, target, after, key = (x) => x.key) {
  const entry = list.find((x) => key(x) === id)
  const next = list.filter((x) => key(x) !== id)
  const index = next.findIndex((x) => key(x) === target)
  check(
    entry && index !== -1 && typeof after === 'boolean',
    'List changed. Try again.',
  )
  next.splice(index + Number(after), 0, entry)
  return next
}
function moveChannel(channels, { id, target, after }) {
  const groups = new Map()
  for (const c of channels) {
    const name = group(c)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(c)
  }
  const next = reorder(
    [...groups.values()].flat(),
    id,
    target,
    after,
    (c) => c.id,
  )
  const name = group(next.find((x) => x.id === target))
  const channel = next.find((x) => x.id === id)
  channel.category = group({ type: channel.type }) === name ? '' : name
  return next
}
module.exports = { moveChannel, reorder }
