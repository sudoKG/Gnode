// Exercise only disposable identities. Does not contact any Gnode Network.
const assert = require('node:assert/strict')
const { newSeed, id, token, seal, open, sign } = require('../core/crypto.cjs')
const WebAccess = require('../desktop/web-access.cjs')
async function run() {
  const endpoint = process.argv[2]
  assert(endpoint && /^https?:/.test(endpoint))
  const seed = newSeed(),
    key = id(seed),
    userSecret = newSeed(),
    user = id(userSecret)
  const once = newSeed(),
    reply = id(once),
    sid = token(),
    expires = Date.now() + 65000
  const offer = 'example',
    proofOfIdentity = sign(userSecret, {
      kind: 'web-login',
      key,
      sid,
      reply,
      offer,
      expires,
    })
  const packet = seal(once, key, sid, 'web-offer', '', [key], {
    offer,
    expires,
    user,
    proofOfIdentity,
  })
  const host = { opts: { seed }, m: { bans: {} } }
  const access = new WebAccess(
    new Map([[key, host]]),
    () => {},
    () => true,
    endpoint,
  )
  try {
    const send = (data) => access.exchange({ key, ...data })
    assert.deepEqual(await send({ action: 'poll' }), { ok: true, offers: [] })
    assert((await send({ action: 'offer', sid, packet })).ok)
    assert(!JSON.stringify(await send({ action: 'poll' })).includes(user))
    assert.deepEqual(await access.poll(key), [{ sid, offer }])
    assert.deepEqual(await access.poll(key), [])
    await access.run({ action: 'answer', sid, value: 'example reply' })
    assert.deepEqual(await send({ action: 'poll' }), { ok: true, offers: [] })
    const result = await send({ action: 'read', sid })
    assert(!JSON.stringify(result).includes(user))
    assert.deepEqual(open(once, key, result.packet), {
      offer: packet.data.uid,
      user,
      answer: 'example reply',
    })
    console.log(
      'PASS sealed browser introductions through PHP with one-time identifiers',
    )
  } finally {
    access.clear()
  }
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
