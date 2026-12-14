const test = require('node:test')
const assert = require('node:assert/strict')
const { Media, forward } = require('../core/media.cjs')
const { newSeed, lock, unlock } = require('../core/crypto.cjs')

test('media forwarding stays within one live, authorized room and skips congested clients', () => {
  const room = 'Lounge',
    frames = []
  const sender = { user: newSeed(), voice: room }
  const target = {
    user: newSeed(),
    voice: room,
    write: (b) => frames.push(JSON.parse(b)),
  }
  const bystander = {
    ...target,
    user: newSeed(),
    write: () => assert.fail('Broadcast media'),
  }
  const clients = [sender, target, bystander]
  const members = Object.fromEntries(
    clients.map((c) => [c.user, { role: 'member' }]),
  )
  const host = { m: { members }, clients, allowed: () => true }
  const send = () =>
    forward(
      host,
      sender,
      { media: 'opaque', to: target.user, from: bystander.user },
      120,
    )
  send()
  assert.deepEqual(frames.splice(0), [{ media: 'opaque', from: sender.user }])
  target.voice = 'Elsewhere'
  send()
  target.voice = room
  members[sender.user].role = 'reader'
  send()
  members[sender.user].role = 'member'
  members[target.user].until = Date.now() + 60000
  send()
  delete members[target.user].until
  target._writableState = { buffered: 300000 }
  send()
  target._writableState.buffered = 0
  host.delegated = true
  host.proof = { data: { expires: Date.now() - 1 } }
  send()
  assert.equal(frames.length, 0)
  host.proof.data.expires = Date.now() + 60000
  send()
  assert.equal(frames.length, 1)
  for (let i = 0; i < 1000; i++) send()
  assert(frames.length < 1000)
})

test('fallback requires Standard mode, support from the host, and two active participants', () => {
  const me = newSeed(),
    user = newSeed(),
    room = 'voice'
  const members = { [me]: { voice: room }, [user]: { voice: room } }
  const client = {
    me,
    meta: { members },
    prefs: {},
    s: {},
    status: 'Connected',
  }
  const media = new Media(client)
  assert(!media.eligible(room, user))
  client.s.mediaReady = true
  for (const mode of ['relay', 'tor']) {
    client.prefs.mode = mode
    assert(!media.eligible(room, user))
  }
  client.prefs.mode = 'standard'
  assert(media.eligible(room, user))
  assert(!media.eligible('other', user))
  const other = new Media({ ...client, me: user })
  const desc = (type) => ({
    sdp: { type, sdp: 'v=0\r\na=ice-ufrag:abcd1234\r\n' },
  })
  const offer = media.describe(room, user, desc('offer'), true)
  assert.deepEqual(other.describe(room, me, offer, false), desc('offer'))
  const answer = other.describe(room, me, desc('answer'), true)
  assert.deepEqual(media.describe(room, user, answer, false), desc('answer'))
  const path = media.paths.get(user),
    reverse = other.paths.get(me)
  assert.notDeepEqual(path.tx, path.rx)
  const msg = Buffer.from('test')
  const sealed = lock(path.tx, msg)
  assert.deepEqual(unlock(reverse.rx, sealed), msg)
  assert.throws(() => unlock(reverse.tx, sealed))
  const oldKey = Buffer.from(path.tx)
  media.describe(room, user, desc('offer'), true)
  assert.notDeepEqual(oldKey, media.paths.get(user).tx)
  assert(path.tx.every((x) => x === 0))
  members[user].voice = null
  media.prune()
  assert.equal(media.paths.size, 0)
})
