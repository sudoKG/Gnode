// The event signature covers both components. Equal clocks from disconnected
// writers converge on the same order without exchanging local SQLite cursors.
const { check } = require('./crypto.cjs')
function valid(clock) {
  return (
    Array.isArray(clock) &&
    clock.length === 2 &&
    Number.isSafeInteger(clock[0]) &&
    clock[0] > 0 &&
    clock[0] <= 8640000000000000 &&
    Number.isSafeInteger(clock[1]) &&
    clock[1] >= 0 &&
    clock[1] < 1e9
  )
}
function validate(d) {
  if (d.clock !== undefined)
    check(
      valid(d.clock) && d.clock[0] <= Date.now() + 120000,
      'Invalid Mesh timestamp',
    )
}
function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)
}
function stamp(d, time) {
  return [...(valid(d.clock) ? d.clock : [time, 0]), d.uid]
}
function observe(c, d) {
  if (!valid(d.clock) || d.clock[0] > Date.now() + 120000) return
  const prior = c.meshClock
  if (!prior || compare([...d.clock, ''], [...prior, '']) > 0)
    c.meshClock = d.clock
}
function next(c) {
  const now = Date.now()
  const [wall, n] = c.meshClock || [0, 0]
  return (c.meshClock =
    wall < now || wall > now + 120000
      ? [now, 0]
      : n >= 999999999
        ? [wall + 1, 0]
        : [wall, n + 1])
}
const changes = new WeakMap()
function wins(msg, d, item, value) {
  if (!d.clock && !changes.has(msg)) return true
  const key = JSON.stringify([
    d.kind,
    ...(d.kind === 'reaction'
      ? [d.author, value]
      : d.kind === 'vote'
        ? [d.author]
        : []),
  ])
  const map = changes.get(msg) || new Map(),
    current = stamp(d, item.time)
  if (map.has(key) && compare(current, map.get(key)) <= 0) return false
  map.set(key, current)
  changes.set(msg, map)
  return true
}
function sort(messages) {
  if (messages.some((m) => m.meshOrder))
    messages.sort((a, b) =>
      compare(
        a.meshOrder || [a.time, 0, a.id],
        b.meshOrder || [b.time, 0, b.id],
      ),
    )
  return messages
}
module.exports = { valid, next, observe, validate, wins, stamp, sort, compare }
