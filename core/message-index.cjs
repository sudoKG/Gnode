// Preserve global iteration order for search and backups while making the
// common channel view proportional to that channel alone.
module.exports = class MessageIndex extends Map {
  constructor(entries) {
    super()
    this.rooms = new Map()
    if (entries) for (const [id, value] of entries) this.set(id, value)
  }
  set(id, value) {
    if (this.has(id) && this.get(id).room !== value.room) this.delete(id)
    if (!this.rooms.has(value.room)) this.rooms.set(value.room, new Map())
    this.rooms.get(value.room).set(id, value)
    return super.set(id, value)
  }
  delete(id) {
    if (!this.has(id)) return false
    const room = this.get(id).room,
      rows = this.rooms.get(room)
    rows.delete(id)
    if (!rows.size) this.rooms.delete(room)
    return super.delete(id)
  }
  clear() {
    this.rooms.clear()
    super.clear()
  }
  inRoom(room) {
    return Array.from(this.rooms.get(room)?.values() || [])
  }
}
