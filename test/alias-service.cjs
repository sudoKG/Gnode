// Run with a disposable local registry and ../gnodeSite/n/index.php as the PHP router.
const assert = require('node:assert/strict')
const { id, newSeed } = require('../core/crypto.cjs')
const { manage, authorize } = require('../core/page-alias.cjs')
const pages = require('../core/public-page.cjs')
const origin = process.argv[2]
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
function owner() {
  const seed = newSeed(),
    key = id(seed),
    me = id(newSeed())
  const meta = { owner: me, listed: true, name: 'Test <Network>' }
  const h = { opts: { seed, internet: true }, m: meta, key }
  return {
    me,
    key,
    meta,
    prefs: {},
    status: 'Connected',
    request: async (op, r) => {
      assert.equal(op, 'pageProof')
      return authorize(h, { user: me }, r)
    },
  }
}
const endpoint = origin + '/n/index.php'
const post = (_, opts) => fetch(endpoint, opts)
const submit = (body) =>
  post(null, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
async function main() {
  const a = owner(),
    b = owner(),
    slug = 'local-test'
  const url = origin + '/n/' + slug
  const data = (c, description) =>
    pages.fragment({ v: 1, key: c.key, name: c.meta.name, description })
  const send = (c, action, description) =>
    manage(c, { action, slug, fragment: data(c, description) }, post)
  assert.equal((await send(a, 'check')).state, 'available')
  assert.equal((await fetch(url)).status, 404)
  const first = await a.request('pageProof', {
    action: 'publish',
    slug,
    fragment: data(a, 'First'),
  })
  assert.equal(
    (
      await submit({
        ...first,
        data: first.data.map((x) => (x === slug ? 'another-name' : x)),
      })
    ).status,
    403,
  )
  assert.equal((await submit(first)).status, 200)
  const alternate = { slug: 'another-name', fragment: data(a, 'Second') }
  assert.deepEqual(await manage(a, { ...alternate, action: 'check' }, post), {
    slug,
    state: 'published',
  })
  await assert.rejects(
    manage(a, { ...alternate, action: 'publish' }, post),
    /reserved/,
  )
  assert.equal((await send(b, 'check')).state, 'taken')
  await assert.rejects(send(b, 'publish', 'collision'), /reserved/)
  await assert.rejects(send(b, 'unpublish'), /reserved/)
  assert.equal(
    (await send(a, 'publish', 'New introduction')).state,
    'published',
  )
  const html = await (await fetch(url)).text()
  assert(html.includes('data-network="' + data(a, 'New introduction') + '"'))
  assert.match(html, /src="\/app\/app-[^"]+.js"/)
  assert.match(html, /href="\/app\/app-[^"]+.css"/)
  assert(!html.includes('Test <Network>'))
  assert.equal((await send(a, 'unpublish')).state, 'reserved')
  assert.deepEqual(await manage(a, { ...alternate, action: 'check' }, post), {
    slug,
    state: 'reserved',
  })
  assert.equal((await fetch(url)).status, 404)
  assert.equal((await submit(first)).status, 409)
  assert.equal((await send(b, 'check')).state, 'taken')
  assert.equal((await send(a, 'publish', 'Restored')).state, 'published')
  assert.equal(
    (await manage(b, { action: 'check', slug: 'gnode-community' }, post)).state,
    'taken',
  )
  console.log(
    'PASS signed page registration, duplicate prevention, updates, HTML handoff, unpublish, stale update rejection and restoration',
  )
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
