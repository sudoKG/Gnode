const test = require('node:test')
const assert = require('node:assert/strict')
const pages = require('../core/public-page.cjs')
const media = require('../core/call-media.cjs')
const key = Buffer.alloc(32, 23).toString('base64url')
const p = {
  v: 1,
  key,
  name: 'Hiking 🌍',
  accent: '#12ABEF',
  description: 'Trail maps',
  rules: 'Be kind',
  members: ['private'],
  code: 'sensitive',
  events: [
    { title: 'Weekend', at: 1900000000000, room: 'private', going: ['secret'] },
  ],
}
test('Public page copies only selected fields and never exports an invite credential', () => {
  const hash = pages.fragment(p)
  const result = pages.read(hash)
  assert.deepEqual(result.events, [{ title: 'Weekend', at: 1900000000000 }])
  assert.equal(result.name, p.name)
  assert(!/sensitive|secret|private/.test(JSON.stringify(result)))
  const data = JSON.parse(Buffer.from(pages.link(p).slice(13), 'base64url'))
  assert.equal(data.code, undefined)
  assert.deepEqual(
    pages.publicRoute(data, (k) => k === key),
    { key, hosts: [], publicDht: true, publicJoin: 'join' },
  )
  for (const bad of [
    { hosts: [{ host: '127.0.0.1' }] },
    { code: 'bad' },
    { fallback: {} },
    { bridge: 'abc' },
    { key: 'invalid' },
  ]) {
    assert.throws(() =>
      pages.publicRoute({ ...data, ...bad }, (k) => k === key),
    )
  }
})
test('Invalid page data is rejected or sanitized and colors cannot inject CSS', () => {
  for (const bad of [
    '#network/',
    'junk',
    '#network/{}',
    '#network/' + 'A'.repeat(9000),
  ])
    assert.equal(pages.read(bad), undefined)
  assert.throws(() => pages.snapshot({ ...p, key: '123' }))
  assert.equal(
    pages.snapshot({
      ...p,
      accent: 'url(https://example.org)',
      name: 'Hi\u202e!',
    }).accent,
    '#59dbff',
  )
})
test('Screen limits apply to the screen sender alone, retaining orientation and respecting small sources', async () => {
  const screen = { getSettings: () => ({ width: 1440, height: 2560 }) }
  let calls = 0
  const sender = {
    track: screen,
    getParameters: () => ({ encodings: [{ rid: 'one' }] }),
    setParameters(params) {
      calls++
      assert.deepEqual(params.encodings, [
        {
          rid: 'one',
          scaleResolutionDownBy: 2,
          maxBitrate: 1500000,
          maxFramerate: 15,
        },
      ])
    },
  }
  const q = media.quality({ width: 1280, fps: 15, kbps: 1500 })
  await media.limitScreen(sender, {}, q)
  assert.equal(calls, 0)
  await media.limitScreen(sender, screen, q)
  assert.equal(calls, 1)
  assert.deepEqual(media.quality({ width: 4096, fps: 0, kbps: -10 }, true), {
    width: 960,
    fps: 8,
    kbps: 1500,
  })
  assert.equal(media.movieVolume(0), 0)
  assert.equal(media.movieVolume(36), 36)
  for (const value of [undefined, null, '45', -5, 101, NaN])
    assert.equal(media.movieVolume(value), 100)
  assert.deepEqual(media.volumes({ bad: 1, [key]: 0 }), { [key]: 0 })
  assert.deepEqual(media.volumes({ [key]: 1 }), {})
})

test('custom address requires the public primary owner and a matching snapshot', async () => {
  const { authorize, manage } = require('../core/page-alias.cjs')
  const { newSeed, id } = require('../core/crypto.cjs')
  const seed = newSeed(),
    key = id(seed),
    owner = id(newSeed())
  const h = {
    opts: { seed, internet: true },
    key,
    m: { owner, listed: true, name: p.name },
  }
  const r = {
    action: 'publish',
    slug: 'my-club',
    fragment: pages.fragment({ ...p, key }),
  }
  const s = { user: owner }
  assert.equal(pages.suggest('My Club!'), 'my-club')
  for (const bad of [
    'ab',
    'a/b',
    'x--y',
    'ABC',
    'abc-',
    '-name',
    'test?url',
    'q'.repeat(37),
  ])
    assert(!pages.slug(bad))
  assert.throws(() => authorize(h, { user: 'member' }, r))
  assert.throws(() => authorize({ ...h, delegated: true }, s, r))
  assert.throws(() => authorize(h, s, { ...r, fragment: pages.fragment(p) }))
  const c = {
    prefs: {},
    key,
    me: owner,
    meta: h.m,
    status: 'Connected',
    request: async (op, args) => {
      assert.equal(op, 'pageProof')
      return authorize(h, s, args)
    },
  }
  const codeRequest = {
    action: 'directoryCode',
    directory: 'https://gnode.chat/servers',
  }
  const { code } = await manage(c, codeRequest)
  const [issued, nonce, sig] = code.split('.')
  assert(
    require('../core/crypto.cjs').verify(
      key,
      [
        'gnode/directory-edit/v1',
        key,
        'https://gnode.chat/servers/',
        Number(issued),
        nonce,
      ],
      sig,
    ),
  )
  assert.throws(() => authorize(h, { user: 'member' }, codeRequest))
  assert.throws(() => authorize({ ...h, delegated: true }, s, codeRequest))
  assert.throws(() =>
    authorize({ ...h, opts: { ...h.opts, internet: false } }, s, codeRequest),
  )
  await assert.rejects(
    manage(c, { ...codeRequest, directory: 'http://plain.example/' }),
  )
  await assert.rejects(manage({ ...c, me: 'member' }, codeRequest))
  const post = async (url, opts) => {
    assert.equal(url, 'https://gnode.chat/n/index.php')
    assert.equal(JSON.parse(opts.body).data[5], r.fragment)
    return { ok: true, json: () => ({ slug: r.slug, state: 'published' }) }
  }
  assert.equal((await manage(c, r, post)).state, 'published')
  h.m.listed = false
  assert.throws(() => authorize(h, s, r))
  assert.equal(authorize(h, s, { ...r, action: 'unpublish' }).data[5], '')
})
