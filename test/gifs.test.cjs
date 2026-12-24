const test = require('node:test')
const assert = require('node:assert/strict')
const GifSearch = require('../core/gifs.cjs')

test('GIF names stay safe on Android without Unicode property escapes', async () => {
  const mobile = {}
  // Only the embedded engine lacks these tables. Keep the test runner intact.
  require('node:vm').runInNewContext(
    require('node:fs').readFileSync(
      require.resolve('../core/gifs.cjs'),
      'utf8',
    ),
    {
      module: mobile,
      RegExp: class extends RegExp {
        constructor(pattern, flags) {
          if (pattern.includes('\\p{'))
            throw new SyntaxError('Invalid property')
          super(pattern, flags)
        }
      },
    },
  )
  for (const [Search, expected] of [
    [GifSearch, '猫 42.gif'],
    [mobile.exports, '42.gif'],
  ]) {
    const gifs = new Search(async () => Buffer.from('GIF89a'))
    const select = (title) => {
      gifs.results.set('test', {
        title,
        url: 'https://media.gifsnap.com/gifs/cat.gif',
      })
      return gifs.run({ action: 'select', uid: 'test' })
    }
    assert.equal((await select('../猫 42?!')).name, expected)
    assert.equal((await select('../🐈')).name, 'GIF.gif')
  }
})

test('GIF search encodes keywords, restricts media destinations and rejects non-images', async () => {
  const calls = []
  const url = 'https://media.gifsnap.com/gifs/cat.gif'
  let data = Buffer.from('<html>')
  const gifs = new GifSearch(async (path) => {
    calls.push(path)
    if (path === url) return data
    return Buffer.from(
      JSON.stringify({
        data: [
          {
            id: 'cat',
            title: 'Cat',
            url,
            preview_url: 'https://example.com/tracker',
          },
          { id: 'ugc_1', url },
          { id: 'bad', url: 'https://example.com/cat.gif' },
          { id: 'other', url: 'https://media.gifsnap.com.evil/gifs/test.gif' },
        ],
        pagination: { has_next: true },
      }),
    )
  })
  const result = await gifs.run({
    action: 'search',
    text: 'cats & dogs',
    index: 2,
  })
  assert.deepEqual(result, { items: [{ id: 'cat', title: 'Cat' }], more: true })
  assert.equal(
    calls[0],
    'https://gifsnap.com/api/v1/gifs/search?q=cats+%26+dogs&page=2&limit=12',
  )
  assert.equal(await gifs.run({ action: 'preview', uid: 'cat' }), null)
  assert.equal(calls[1], url)
  await assert.rejects(gifs.run({ action: 'select', uid: 'cat' }))
  await assert.rejects(
    gifs.run({ action: 'select', uid: 'https://example.com/file' }),
  )
  assert.equal(calls.length, 3)
  data = Buffer.from('RIFF0000WEBP')
  assert.equal(
    (await gifs.run({ action: 'select', uid: 'cat' })).name,
    'Cat.webp',
  )
})
