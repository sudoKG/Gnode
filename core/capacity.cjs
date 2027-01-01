// Admission limits apply equally to primary, volunteer and directory paths.
// Parked load-test identities have no channel access. They must never
// crowd out members, inflate public counts or receive chat keys.
const parked = (person) => person?.bot?.loadTest === true
function count(members) {
  return Object.values(members).reduce((n, p) => n + (!parked(p) ? 1 : 0), 0)
}
module.exports = { members: 2048, sessions: 128, logical: 256, parked, count }
