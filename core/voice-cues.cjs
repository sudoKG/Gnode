// One instance per active call. Use confirmed membership, not peer connections:
// video renegotiation, screen sharing and ICE restarts aren't new participants.
class VoiceCues {
  constructor(play) {
    this.play = play
    this.roster = null
    this.returning = new Set()
  }
  sync(net, me, room, prefs, deaf) {
    this.output = prefs.output
    this.enabled = !deaf && prefs.voiceSounds !== false
    if (net?.status !== 'Connected') {
      if (this.roster) this.reconnecting = true
      return
    }
    const people = net.meta?.members
    if (people?.[me]?.voice !== room) return
    const peers = Object.keys(people).filter(
      (id) => id !== me && people[id].voice === room,
    )
    const previous = this.roster
    this.roster = new Set(peers)
    if (!previous) {
      if (this.enabled) this.play('join', this.output, true)
      return
    }
    // The primary and standby may restore peers in different orders.
    if (this.reconnecting) {
      this.reconnecting = false
      this.returning = new Set(
        [...previous].filter((id) => !this.roster.has(id)),
      )
      this.until = Date.now() + 5000
      return
    }
    if (Date.now() >= this.until) this.returning.clear()
    const audible = (id) => !prefs.blocked?.includes(id)
    const joined = peers.filter(
      (id) => !previous.has(id) && !this.returning.delete(id),
    )
    if (!this.enabled) return
    if ([...previous].some((id) => !this.roster.has(id) && audible(id)))
      this.play('leave', this.output, false)
    if (joined.some(audible)) this.play('join', this.output, false)
  }
  finish() {
    if (this.roster && this.enabled) this.play('leave', this.output, true)
    this.roster = null
  }
}
module.exports = VoiceCues
