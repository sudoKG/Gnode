// Pass only a disposable local PHP service. Never use a production key.
const assert = require('node:assert/strict')
const { fragment } = require('../core/public-page.cjs')
const { id, newSeed } = require('../core/crypto.cjs')
const url = process.argv[2]
assert(/^http:\/\/127\.0\.0\.1:\d+\/servers\/api.php$/.test(url))
const token = 'test-only-'.repeat(5)
async function call(input, status = 200) {
  const res = await fetch(
    url,
    input
      ? {
          method: 'POST',
          body: JSON.stringify(input),
          headers: { 'Content-Type': 'application/json' },
        }
      : {},
  )
  const body = await res.json()
  assert.equal(res.status, status, JSON.stringify(body))
  return body
}
async function test() {
  const p = {
    v: 1,
    key: id(newSeed()),
    name: 'Gnode <friends>',
    description: 'Meet here',
  }
  const req = { action: 'submit', fragment: fragment(p), topic: 'Social' }
  assert.equal((await call()).total, 0)
  await call({ ...req, fragment: '#join/private' }, 400)
  await call(req, 201)
  await call(req, 409)
  assert.equal((await call()).total, 0)
  await call({ action: 'review', token: 'bad' }, 403)
  const { key, revision } = (await call({ action: 'review', token })).rows[0]
  assert.equal(key, p.key)
  await call({ action: 'approve', key, revision }, 403)
  await call({ action: 'approve', key, revision, token })
  const listing = await call({ action: 'list', q: 'friends' })
  assert.equal(listing.rows[0].fragment, req.fragment)
  assert.equal((await call({ action: 'list', topic: 'Other' })).total, 0)
  await call({ action: 'remove', key, revision, token }, 409)
  await call({
    action: 'block',
    key,
    revision: listing.rows[0].revision,
    token,
  })
  await call(req, 409)
  assert.equal((await call()).total, 0)
  const blocked = (await call({ action: 'review', state: 'blocked', token }))
    .rows[0]
  assert(!blocked.fragment)
  await call({ action: 'remove', key, revision: blocked.revision, token })
  await call(req, 201)
  console.log(
    'PASS directory review, search, private invite rejection, stale moderation, block and resubmission',
  )
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
