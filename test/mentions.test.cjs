const test = require('node:test')
const assert = require('node:assert/strict')
const {
  suggestions,
  updateDraft,
  messageBody,
  mentionQuery,
  insertTag,
} = require('../ui/mention-draft.cjs')

test('mention suggestions follow private access, secondary roles, blocks and DM participants', () => {
  const context = {
    owner: 'a',
    me: 'a',
    members: {
      a: { name: 'River' },
      b: { name: 'Sky', role: 'artist', extraRoles: ['writer'] },
      c: { name: 'Sky', role: 'member' },
      d: { name: 'Fern', role: 'admin' },
      e: { name: 'Bill', role: 'admin' },
    },
    channel: { private: true, allow: 'writer' },
    blocked: ['e'],
    room: 'writers',
  }
  const ids = (query) => suggestions(context, query).map((x) => x.id)
  assert.deepEqual(ids(''), ['d', 'b', 'a'])
  assert.deepEqual(ids('sk'), ['b'])
  context.room = 'dm:a,b,c'
  assert.deepEqual(ids(''), ['b', 'c', 'a'])
  assert.deepEqual(ids('sk'), ['b', 'c'])
  context.room = 'dm:a,c'
  assert.deepEqual(ids('sk'), ['c'])
})

test('group picker and typed channel mentions respect independent rights and avoid code and DMs', () => {
  const ctx = {
    groupMentions: true,
    owner: 'a',
    me: 'b',
    room: 'general',
    channel: {},
    members: {
      a: { name: 'Sam' },
      b: { name: 'Fern', role: 'r' },
    },
    roles: {
      r: { name: 'Team', mentionHere: true },
      s: { name: 'Editors', mentionRoles: true },
    },
  }
  const groups = () =>
    suggestions(ctx, '')
      .filter((p) => p.kind)
      .map((p) => p.id)
  assert.deepEqual(groups(), ['here'])
  const draft = { text: '  @here @everyone name@here `@here` @hereafter' }
  assert.deepEqual(messageBody(draft, ctx).mentions, [
    { kind: 'here', id: 'here', start: 0, end: 5 },
  ])
  ctx.members.b.extraRoles = ['s']
  assert(groups().includes('r') && !groups().includes('everyone'))
  ctx.roles.r.mentionEveryone = true
  assert.equal(messageBody(draft, ctx).mentions.length, 2)
  ctx.room = 'dm:a,b'
  assert.deepEqual(groups(), [])
  assert.equal(messageBody(draft, ctx).mentions, undefined)
})
test('mention ranges follow edits at the caret, whitespace, Unicode and repeated names', () => {
  const person = { id: 'one', name: 'Sky Blue' }
  const draft = { text: '  Hi @sk, welcome!' }
  assert.deepEqual(mentionQuery(draft, 8), { start: 5, query: 'sk' })
  const first = insertTag(draft, 5, 8, person).draft
  assert.equal(first.text, '  Hi @Sky Blue, welcome!')
  const body = messageBody(first)
  assert.deepEqual(body.mentions, [{ id: 'one', start: 3, end: 12 }])
  assert.equal(mentionQuery(body, 9), undefined)
  const two = insertTag(body, 3, 3, { ...person, id: 'two' }).draft
  assert.equal(two.text, 'Hi @Sky Blue @Sky Blue, welcome!')
  assert.deepEqual(
    two.mentions.map((m) => m.id),
    ['two', 'one'],
  )
  const again = updateDraft(two, body.text, 3)
  assert.deepEqual(again, body)
  const emoji = updateDraft(again, '🌟' + again.text, 2)
  assert.deepEqual(emoji.mentions, [{ id: 'one', start: 5, end: 14 }])
  const edited = updateDraft(emoji, emoji.text.replace('Sky', 'Ski'), 9)
  assert.deepEqual(edited.mentions, [])
  for (const text of [
    'name@example.org',
    'https://example.org/@sky',
    '`@sky',
    '@ x',
  ])
    assert.equal(mentionQuery({ text }, text.length), undefined)
})
