// Local operator tool only. No remote operation, join links or default enrollment.
const { check, id, newSeed } = require('./crypto.cjs')
const { parked } = require('./capacity.cjs')
const first =
  'Amber Arctic Aspen Azure Basil Blue Breezy Bronze Cedar Cherry Cobalt Coral Cosmic Crimson Crystal Dawn Echo Ember Fern Frost Golden Indigo Jade Lunar Maple Misty Neon Nova Olive Opal Orbit Pearl Pine Pixel Purple Quiet Rain River Sage Silver Sky Solar Sunny Terra Violet Wild Winter'.split(
    ' ',
  )
const second =
  'Badger Beacon Birch Bloom Brook Canyon Cedar Cloud Comet Cove Crater Cricket Crow Dawn Delta Dune Eagle Elm Falcon Finch Firefly Fox Frost Grove Harbor Hawk Hazel Lake Leaf Lynx Meadow Meteor Moon Moss Oak Otter Owl Panda Peak Pine Pond Raven Reef Ridge Robin Sparrow Stone Summit Tide Tiger Trail Vale Wave Willow Wolf Wren'.split(
    ' ',
  )

function enroll(h, owner, count = 1000) {
  check(
    !h.delegated &&
      !h.opts.secondary &&
      h.m.owner === owner &&
      id(h.opts.seed) === h.key &&
      h.m.members[owner],
    'Local primary owner required',
  )
  check(count === 1000, 'Unexpected cohort size')
  const key = 'loadAccounts:' + h.key
  let records = h.db.get(key)
  if (!records) {
    const used = new Set(
      Object.values(h.m.members)
        .flatMap((p) => [p.name, p.nickname])
        .filter(Boolean)
        .map((n) => n.toLowerCase()),
    )
    records = []
    for (const a of first)
      for (const b of second) {
        if (records.length === count) break
        const name = a + b
        if (used.has(name.toLowerCase())) continue
        used.add(name.toLowerCase())
        records.push({ name, seed: newSeed() })
      }
    check(records.length === count)
    // Only the encrypted local database receives the private identity seeds.
    h.db.set(key, records)
  }
  check(
    records.length === count &&
      new Set(records.map((r) => id(r.seed))).size === count,
  )
  const additions = {}
  for (const { seed, name } of records) {
    const key = id(seed)
    const existing = h.m.members[key]
    if (existing) {
      check(parked(existing) && existing.name === name, 'Conflicting account')
      continue
    }
    check(!h.m.bans[key] && !h.m.departed?.[key])
    additions[key] = {
      name,
      role: 'reader',
      presence: 'offline',
      bot: { loadTest: true, paused: true, rooms: [], commands: [] },
    }
  }
  if (Object.keys(additions).length) {
    Object.assign(h.m.members, additions)
    h.log(owner, 'added test accounts', String(count))
    h.rotate()
    h.save()
    h.broadcast()
  }
  return Object.keys(additions).length
}
module.exports = { enroll }
