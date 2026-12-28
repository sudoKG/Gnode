const {
  seal,
  open,
  sign,
  verify,
  isKey,
  newSeed,
  check,
  bytes,
} = require('./crypto.cjs')
const roomFor = (a, b) => 'dm:' + [a, b].sort().join(',')
function acceptance(offer) {
  return ['gnode-friend-v1', offer.data.network, offer.data.uid, offer.sig]
}
function validOffer(offer, network, a, b) {
  const d = offer?.data
  return (
    d?.kind === 'friendOffer' &&
    d.network === network &&
    d.author === a &&
    d.room === roomFor(a, b) &&
    d.boxes?.[a] &&
    d.boxes[b] &&
    Object.keys(d.boxes).length === 2 &&
    /^[\w-]{24}$/.test(d.uid) &&
    bytes(offer).length < 1600 &&
    verify(a, d, offer.sig)
  )
}
function unlock(c, f) {
  const other = f.from === c.me ? f.to : f.from
  const a = f.offer?.data?.author,
    b = a === c.me ? other : c.me
  check(
    isKey(other) &&
      other !== c.me &&
      (f.from === c.me || f.to === c.me) &&
      (a === c.me || a === other) &&
      validOffer(f.offer, c.key, a, b),
  )
  const { secret } = open(c.seed, c.key, f.offer)
  check(isKey(secret))
  if (f.answer) check(verify(b, acceptance(f.offer), f.answer))
  return { secret, user: other, tag: f.offer.data.uid, network: c.key }
}
function prepare(c, args) {
  const user = args.user
  check(isKey(user) && user !== c.me && c.meta?.members[user], 'Unknown friend')
  const item = c.meta.social?.find((f) => f.to === user || f.from === user)
  if (args.action === 'remove') return args
  if (
    args.action === 'accept' ||
    (args.action === 'link' &&
      item?.offer &&
      !item.answer &&
      item.offer.data.author === user)
  ) {
    if (!item?.offer) return args
    check(item.offer.data.author === user)
    unlock(c, item)
    return { ...args, answer: sign(c.seed, acceptance(item.offer)) }
  }
  const offer = seal(
    c.seed,
    c.key,
    roomFor(c.me, user),
    'friendOffer',
    '',
    [c.me, user],
    { secret: newSeed() },
  )
  return { ...args, offer }
}
function attach(network, item, u, v, r) {
  if (r.offer) {
    check(validOffer(r.offer, network, u, v), 'Invalid connection request')
    item.offer = r.offer
    delete item.answer
  } else if (r.answer) {
    check(
      validOffer(item.offer, network, v, u) &&
        verify(u, acceptance(item.offer), r.answer),
      'Invalid confirmation',
    )
    item.answer = r.answer
  }
}
module.exports = { attach, prepare, unlock, roomFor }
