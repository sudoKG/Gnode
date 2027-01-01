// Signed, Network-scoped acknowledgements. A cursor can jump over a record
// skipped for storage limits, so never count a high-water mark as a copy.
const { check, sign, verify, isKey } = require('./crypto.cjs')
const { publicChat } = require('./recent.cjs')
const { digest } = require('./mesh-host.cjs')
const valid = (uid) => typeof uid === 'string' && /^[\w-]{24}$/.test(uid)
const domain = (network, grant, records) => ({
  type: 'gnode-mesh-copies-v1',
  network,
  grant,
  records,
})
function queue(mesh, uid) {
  const ids = (mesh.confirm ??= new Set())
  if (valid(uid) && ids.size < 256) ids.add(uid)
}
// Read back the actual stored object, including when another volunteer
// delivered it first. Never sign a digest supplied in the request.
function report(mesh, grant) {
  const p = mesh.pool,
    records = []
  for (const uid of [...(mesh.confirm || [])].slice(0, 16)) {
    mesh.confirm.delete(uid)
    const event = p.db.event(p.copy, uid)?.event
    if (
      event &&
      event.data.uid === uid &&
      publicChat(mesh.c.meta, event.data.room)
    )
      records.push([uid, digest(event)])
  }
  if (records.length)
    return {
      records,
      sig: sign(p.options.seed, domain(mesh.c.key, grant, records)),
    }
}
function accept(h, s, r) {
  const batch = r.offer.copies
  if (!batch || r.grant !== h.m.sharing.version) return
  const { records, sig } = batch
  check(
    Array.isArray(records) &&
      records.length <= 16 &&
      records.every(
        (pair) =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          valid(pair[0]) &&
          isKey(pair[1]),
      ) &&
      verify(s.offer.key, domain(h.key, r.grant, records), sig),
    'Invalid Mesh acknowledgment',
  )
  const seen = (s.confirmed ??= new Map())
  for (const [uid, hash] of records) {
    seen.delete(uid)
    seen.set(uid, { hash, at: Date.now(), key: s.offer.key, grant: r.grant })
    if (seen.size > 512) seen.delete(seen.keys().next().value)
  }
}
function summary(h, s, r, peers, latest) {
  const now = Date.now(),
    confirmed = [],
    verifyIds = []
  const request = (peer, uid, hash) => {
    const copy = peer.confirmed?.get(uid)
    if (
      copy &&
      copy.grant === h.m.sharing.version &&
      copy.hash === hash &&
      copy.key === peer.offer.key &&
      copy.at > now - 60000
    )
      return true
    const todo = (peer.toConfirm ??= new Set())
    if (todo.size < 256) todo.add(uid)
    return false
  }
  if (latest && h.latestCopy?.seq !== latest) {
    const row = h.db.rows(h.scope, latest - 1).next().value
    h.latestCopy =
      row?.seq === latest
        ? { seq: latest, uid: row.event.data.uid, hash: digest(row.event) }
        : { seq: latest }
  }
  const stored = new Set()
  if (h.latestCopy?.uid)
    for (const [key, peer] of peers)
      if (request(peer, h.latestCopy.uid, h.latestCopy.hash)) stored.add(key)
  if (r.waiting?.length) {
    check(
      Array.isArray(r.waiting) &&
        r.waiting.length <= 16 &&
        r.waiting.every(valid),
    )
    for (const uid of r.waiting) {
      const event = h.db.event(h.scope, uid)?.event
      if (event?.data.author !== s.user || !publicChat(h.m, event.data.room))
        continue
      const hash = digest(event)
      let count = 1
      for (const peer of peers.values()) if (request(peer, uid, hash)) count++
      if (count >= h.m.sharing.mesh.copies) confirmed.push([uid, hash])
    }
  }
  if (s.mirror && s.toConfirm)
    for (const uid of [...s.toConfirm].slice(0, 16)) {
      s.toConfirm.delete(uid)
      verifyIds.push(uid)
    }
  if (s.mirror) s.requestedCopies = new Set(verifyIds)
  return { confirmed, verifyIds, stored }
}
module.exports = { queue, report, accept, summary }
