const { test } = require('node:test')
const assert = require('node:assert/strict')
const { search, muted } = require('../core/chat-tools.cjs')
const { collect } = require('../core/activity.cjs')
test('gateways accept explicit HTTPS endpoints without embedded credentials', () => {
  const Gateway = require('../core/web-access.cjs')
  assert.equal(Gateway.gateway(''), 'https://gnode.chat/app/connect.php')
  assert.equal(
    Gateway.gateway('https://example.org/app/connect.php'),
    'https://example.org/app/connect.php',
  )
  for (const value of [
    'http://example.org/app/connect.php',
    'https://user:secret@example.org/connect.php',
    'https://example.org/other.php',
  ])
    assert.throws(() => Gateway.gateway(value))
})
test('local search combines operators and timestamps', () => {
  const meta = {
    members: { k: { nickname: 'Pilot' } },
    channels: [{ id: 'r', name: 'general' }],
  }
  const m = {
    room: 'r',
    author: 'k',
    text: 'An example',
    time: new Date('2026-05-10T12:00:00').getTime(),
    files: [{ name: 'x.png', type: 'image' }],
  }
  assert.ok(
    search(
      m,
      'from:Pilot in:general has:image after:2026-05-09 before:2026-05-11 "An example"',
      meta,
    ),
  )
  for (const q of ['from:none', 'before:2026-05-09', 'has:video', 'in:test'])
    assert.equal(search(m, q, meta), false)
  assert.ok(muted({ mutedUntil: { r: Date.now() + 5000 } }, 'k', 'r'))
})
test('activity merges calls, requests and replies without exposing blocked callers', () => {
  const c = {
    key: 'k',
    me: 'a',
    status: 'Connected',
    reads: { pending: new Map([['r', { author: 'b', room: 'g' }]]) },
    messages: new Map([
      ['r', { reply: 'first', time: 42 }],
      ['first', { author: 'a' }],
    ]),
    meta: {
      members: { a: {}, b: { name: 'Bob', voice: 'dm:a,b' } },
      social: [{ from: 'b', to: 'a' }],
    },
  }
  assert.deepEqual(
    collect([c]).map((r) => r.kind),
    ['Friend request', 'Incoming call', 'Reply'],
  )
  assert.deepEqual(collect([c], { blocked: ['b'] }), [])
})
