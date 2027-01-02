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
  const seed = newSeed()
  const p = {
    v: 1,
    key: id(seed),
    name: 'Gnode <friends>',
    description: 'Meet here',
  }
  const bytes = await require('sharp')({
    create: { width: 6, height: 4, channels: 3, background: '#407cab' },
  })
    .jpeg()
    .toBuffer()
  const photo = 'data:image/jpeg;base64,' + bytes.toString('base64')
  const req = {
    action: 'submit',
    fragment: fragment(p),
    topic: 'Social',
    about: 'Explore together',
    tags: ['Co-op', 'Simulators'],
    language: 'French',
    images: { icon: photo, photo0: photo },
  }
  const detail = url + '?network=' + p.key
  const image = detail + '&image=photo0'
  await call({ ...req, images: { icon: 'https://example.org/a.jpg' } }, 400)
  await call({ ...req, images: { cover: 'data:image/jpeg;base64,WA==' } }, 400)
  await call({ ...req, tags: Array(7).fill('hello') }, 400)
  assert.equal((await call()).total, 0)
  await call({ ...req, fragment: '#join/private' }, 400)
  await call(req, 201)
  await call(req, 409)
  assert.equal((await call()).total, 0)
  await call({ action: 'review', token: 'bad' }, 403)
  const { key, revision } = (await call({ action: 'review', token })).rows[0]
  assert.equal(key, p.key)
  assert.equal((await fetch(detail)).status, 404)
  assert.equal((await fetch(image)).status, 404)
  await call({ action: 'inspect', key, revision }, 403)
  assert.equal(
    (await call({ action: 'inspect', key, revision, token })).row.images.photo0,
    photo,
  )
  await call({ action: 'approve', key, revision }, 403)
  await call({ action: 'approve', key, revision, token })
  const listing = await call({ action: 'list', q: 'friends' })
  assert.equal(listing.rows[0].fragment, req.fragment)
  assert.equal((await call({ action: 'list', topic: 'Other' })).total, 0)
  assert.equal((await call({ action: 'list', q: 'SIMULATORS' })).total, 1)
  const published = await (await fetch(detail)).json()
  assert.equal(published.row.about, req.about)
  assert(!published.row.images)
  const cover = await fetch(image)
  assert.equal(cover.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await cover.arrayBuffer()), bytes)
  const edit = {
    ...req,
    action: 'edit',
    revision: published.row.revision,
    key,
    about: 'Edited',
    images: { cover: photo },
  }
  await call(edit, 403)
  await call({ ...edit, token })
  await call({ ...edit, token }, 409)
  assert.equal((await fetch(image)).status, 404)
  const edited = (await (await fetch(detail)).json()).row
  assert.equal(edited.about, 'Edited')
  assert.equal(edited.fragment, req.fragment)
  await call({ action: 'remove', key, revision, token }, 409)
  const { manage, authorize } = require('../core/page-alias.cjs')
  async function ownerCode(directory = 'https://gnode.chat/servers/') {
    const h = {
      key,
      opts: { internet: true, seed },
      m: { owner: 'owner', listed: true },
    }
    const c = {
      key,
      status: 'Connected',
      me: 'owner',
      meta: h.m,
      request: (op, args) => authorize(h, { user: 'owner' }, args),
    }
    return (await manage(c, { action: 'directoryCode', directory })).code
  }
  const open = async () =>
    call({ action: 'ownerOpen', key, code: await ownerCode() })
  await call(
    {
      action: 'ownerOpen',
      key,
      code: await ownerCode('https://elsewhere.example/servers/'),
    },
    403,
  )
  const code = await ownerCode()
  await call(
    {
      action: 'ownerOpen',
      key,
      code: code.replace(/^\d+/, String(Date.now() - 360000)),
    },
    403,
  )
  const first = await call({ action: 'ownerOpen', key, code })
  await call({ action: 'ownerOpen', key, code }, 403)
  const proposed = {
    action: 'ownerSubmit',
    key,
    session: first.session,
    revision: first.row.revision,
    about: 'Private proposal',
    topic: 'Other',
    images: { photo0: photo },
    tags: ['PrivateTag'],
  }
  await call({ ...proposed, session: 'invalid' }, 403)
  await call(
    { ...proposed, fragment: fragment({ ...p, key: id(newSeed()) }) },
    400,
  )
  await call(proposed, 201)
  await call(proposed, 403)
  assert.deepEqual((await (await fetch(detail)).json()).row, edited)
  assert.equal((await call({ action: 'list', q: 'PrivateTag' })).total, 0)
  assert.equal((await fetch(image)).status, 404)
  const queue = async () => (await call({ action: 'review', token })).rows
  const draft = (await queue())[0]
  assert.equal(draft.state, 'change')
  const review = { action: 'approveChange', key, revision: draft.revision }
  await call(review, 403)
  await call({ ...review, action: 'inspectChange' }, 403)
  const comparison = await call({ ...review, action: 'inspectChange', token })
  assert.equal(comparison.row.images.photo0, photo)
  assert.equal(comparison.live.about, 'Edited')
  const second = await open()
  assert.equal(second.row.about, proposed.about)
  await call(
    { ...proposed, revision: second.row.revision, session: second.session },
    201,
  )
  await call({ ...review, token }, 409)
  await call({
    ...review,
    token,
    revision: (await queue())[0].revision,
    action: 'rejectChange',
  })
  assert.deepEqual((await (await fetch(detail)).json()).row, edited)
  assert.equal((await queue()).length, 0)
  const third = await open()
  await call(
    {
      ...proposed,
      session: third.session,
      fragment: fragment({ ...p, name: 'Updated name' }),
    },
    201,
  )
  await call({ ...review, token, revision: (await queue())[0].revision })
  const approved = (await (await fetch(detail)).json()).row
  assert.equal(approved.about, proposed.about)
  assert.equal(approved.name, 'Updated name')
  assert.equal((await fetch(image)).status, 200)
  assert.equal((await fetch(detail + '&image=cover')).status, 404)
  const fourth = await open()
  await call(
    { ...proposed, revision: approved.revision, session: fourth.session },
    201,
  )
  console.log(
    'PASS signed one-use owner codes, private proposals, stale review, approval and rejection',
  )
  await call({
    action: 'block',
    key,
    revision: approved.revision,
    token,
  })
  await call(req, 409)
  assert.equal((await queue()).length, 0)
  assert.equal((await call()).total, 0)
  assert.equal((await fetch(detail)).status, 404)
  assert.equal((await fetch(detail + '&image=cover')).status, 404)
  console.log(
    'PASS moderated photos, public profiles, tags, editing and private media access',
  )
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
