// Local to this account. A DM may arrive over several different Networks.
function name(key, room) {
  return room?.startsWith('dm:') ? room : key + ':' + room
}
function save(db, key, room, point) {
  if (!key || !room || typeof room !== 'string' || room.length > 512) return
  const scope = name(key, room)
  const positions = new Map(db.get('reading') || [])
  if (!positions.delete(scope) && !point) return
  if (
    point &&
    typeof point.id === 'string' &&
    point.id.length <= 128 &&
    Number.isFinite(point.y) &&
    Math.abs(point.y) < 1e6
  )
    positions.set(scope, { id: point.id, y: point.y })
  db.set('reading', [...positions].slice(-150))
}
function page(db, key, room, rows, limit) {
  const anchor = new Map(db.get('reading') || []).get(name(key, room))
  const i = anchor ? rows.findIndex((x) => x.id === anchor.id) : -1
  // Keep some preceding context for an anchor near the edge of a page.
  const count = Math.max(limit, i < 0 ? 0 : Math.min(500, rows.length - i + 8))
  return { anchor: i >= rows.length - count && i !== -1 ? anchor : null, count }
}
module.exports = { save, page }
