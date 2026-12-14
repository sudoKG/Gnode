const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Peer = require('../android/peer.cjs')
const MobileStore = require('../android/store.cjs')
const { newSeed, decode } = require('../core/crypto.cjs')
const { parse, invite } = require('../core/transport.cjs')
const Client = require('../core/client.cjs')
const Store = require('../core/store.cjs')

const wait = async (fn) => {
  for (let end = Date.now() + 15000; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 40))
  }
  throw Error('Timed out waiting for ' + fn)
}
function storage() {
  fs.mkdirSync('test-output', { recursive: true })
  return new MobileStore(
    fs.mkdtempSync('test-output/phone-'),
    decode(newSeed()),
  )
}
test('Android storage authenticates state and replays ordered events after reopen', () => {
  const db = storage()
  db.set('identity', { name: 'An encrypted test name' })
  assert(
    !fs.readFileSync(db.slot('identity')).includes('An encrypted test name'),
  )
  assert.throws(() =>
    new MobileStore(db.root, decode(newSeed())).get('identity'),
  )
  assert(db.append('room', 'one', { body: 'hello' }))
  assert(!db.append('room', 'one', { body: 'replay' }))
  db.append('room', 'two', { body: 'second' })
  const again = new MobileStore(db.root, db.key)
  assert.equal(again.get('identity').name, 'An encrypted test name')
  assert.deepEqual([...again.rows('room', 1)], [{ seq: 2, body: 'second' }])
  again.remove('room', 'one')
  assert.equal(again.event('room', 'one'), undefined)
  again.clear('room')
  assert.equal([...again.rows('room')].length, 0)
})

test('phone primary pauses and resumes, queued messages return, private replies survive restart', async (t) => {
  const db = storage()
  let state, url
  const make = () =>
    new Peer(new MobileStore(db.root, db.key), (d) => {
      if (d.state) state = d.state
      if (d.invite) url = d.invite
    })
  let phone = make()
  t.after(async () => {
    for (const c of phone.clients.values()) await c.stop()
    for (const h of phone.hosts.values()) await h.stop()
  })
  await phone.start()
  await phone.run({ op: 'identity', name: 'Test phone' })
  await phone.run({ op: 'create', name: 'Phone primary' })
  await wait(() => state.status === 'Connected')
  const { me, key, room } = state
  assert.equal(state.mode, 'community')
  await phone.run({ op: 'invite', key })
  const route = parse(url)
  route.hosts = route.hosts.slice(-1)
  const laptop = new Client(
    new Store(':memory:', decode(newSeed())),
    newSeed(),
    { name: 'Guest' },
    route,
  ).start()
  t.after(() => laptop.stop())
  await wait(() => laptop.status === 'Connected')
  const dm = 'dm:' + [me, laptop.me].sort().join(',')
  await phone.run({ op: 'select', key, room: dm })
  await phone.run({ op: 'post', key, room: dm, text: 'Private hello' })
  await wait(() =>
    [...laptop.messages.values()].some(
      (x) => x.room === dm && x.text === 'Private hello',
    ),
  )
  await phone.run({ op: 'primary', key, on: false })
  assert(!state.serving)
  await wait(() => laptop.status !== 'Connected')
  const post = laptop.post(room, { text: 'While you were away' })
  phone = make()
  await phone.start()
  assert.equal(state.me, me)
  assert(state.paused)
  assert.equal(state.messages[0].text, 'Private hello')
  await phone.run({ op: 'primary', key, on: true })
  await wait(
    () =>
      laptop.messages.has(post) && phone.clients.get(key).messages.has(post),
  )
  assert(state.serving)
})

test(
  'mobile QR decoder accepts the desktop invite format',
  {
    skip: fs.existsSync('android/node_modules/jsqr')
      ? false
      : 'Run npm ci --prefix android for QR tests',
  },
  async () => {
    const sharp = require('sharp')
    const QR = require('qrcode')
    const jsQR = require('../android/node_modules/jsqr')
    const link = invite(
      {
        key: newSeed(),
        hosts: [
          { host: '192.168.1.18', port: 21444 },
          { host: '127.0.0.1', port: 21444 },
        ],
        publicDht: false,
      },
      require('../core/crypto.cjs').token(),
    )
    const png = await QR.toBuffer(link, { margin: 2, width: 240 })
    const pixels = await sharp(png).ensureAlpha().raw().toBuffer()
    const result = jsQR(new Uint8ClampedArray(pixels), 240, 240)
    assert.equal(result.data, link)
  },
)
