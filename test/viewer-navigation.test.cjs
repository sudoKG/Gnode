const test = require('node:test')
const assert = require('node:assert/strict')
const { browserImage } = require('../core/image-view.cjs')
const { resolveChannel } = require('../core/last-channel.cjs')

test('browser handoff only serves a single local image at the unguessable address', async () => {
  await assert.rejects(browserImage('data:text/html;base64,QQ=='))
  await assert.rejects(browserImage('https://example.org/test.png'))
  const bytes = require('node:fs').readFileSync('assets/community.webp')
  const url = await browserImage(
    'data:image/webp;base64,' + bytes.toString('base64'),
  )
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}\.webp$/)
  assert.equal((await fetch(url + 'other')).status, 404)
  const result = await fetch(url)
  assert.equal(result.headers.get('content-type'), 'image/webp')
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff')
  assert.ok(Buffer.from(await result.arrayBuffer()).equals(bytes))
  await assert.rejects(fetch(url))
})
test('channel restoration honors visible non-voice channels, falls back on removal and allows explicit voice selection', () => {
  const voice = { id: 'v', type: 'voice' },
    first = { id: 'a', type: 'text' },
    second = { id: 'b', type: 'text' }
  const channels = [voice, first, second]
  assert.equal(resolveChannel(channels, undefined, 'b'), second)
  assert.equal(resolveChannel(channels, 'a', 'b'), first)
  assert.equal(resolveChannel(channels, undefined, 'removed'), first)
  assert.equal(resolveChannel(channels, undefined, 'v'), first)
  assert.equal(resolveChannel(channels, 'v', 'b'), voice)
  assert.equal(resolveChannel([], undefined, 'b'), undefined)
})
