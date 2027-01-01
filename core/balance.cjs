// Only the coarse load band travels. Never advertise battery, disk, or budget values.
function pressure(pool, feeds) {
  const b = pool.budget,
    { daily, storage } = b.config
  let usage = Math.max(
    daily ? b.used / (daily * 1048576) : 0,
    storage ? b.storage / (storage * 1048576) : 0,
  )
  for (const s of feeds)
    usage = Math.max(
      usage,
      (s.writableLength || s._writableState?.buffered || 0) / 1048576,
    )
  return b.held || usage >= 0.98
    ? 4
    : usage >= 0.9
      ? 3
      : usage >= 0.8 || pool.c.powerMode === 'save'
        ? 2
        : usage >= 0.65
          ? 1
          : 0
}
function cost(row, extra = 0) {
  return (
    (row.load + extra) / Math.max(row.slots, 1) + (row.pressure || 0) * 0.23
  )
}
function available(row) {
  return row.load < row.slots && !(row.pressure >= 4)
}
function score(row, me, latency = 0) {
  let n = 2166136261
  for (const ch of me + row.key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619)
  return (
    cost(row) + ((n >>> 0) / 4294967296) * 0.18 + Math.min(latency, 1500) / 5000
  )
}
module.exports = { score, pressure, cost, available }
