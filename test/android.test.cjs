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
  let state, url, service
  const alerts = []
  const make = () =>
    new Peer(new MobileStore(db.root, db.key), (d) => {
      if (d.state) state = d.state
      if (d.invite) url = d.invite
      if (d.service) service = d.service
      if (d.alert) alerts.push(d.alert)
    })
  let phone = make()
  t.after(async () => {
    for (const c of phone.clients.values()) await c.stop()
    for (const h of phone.hosts.values()) await h.stop()
  })
  await phone.start()
  await phone.run({ op: 'identity', name: 'Test phone' })
  assert.deepEqual(service, { serving: false, messaging: false })
  await phone.run({ op: 'settings', settings: { keepConnected: true } })
  assert.deepEqual(service, { serving: false, messaging: true })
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
  assert.deepEqual(service, { serving: true, messaging: true })
  await phone.run({ op: 'background', on: true })
  const c = phone.clients.get(key)
  const stream = c.s
  await phone.run({ op: 'networkChanged' })
  await wait(() => !c.waking)
  assert.equal(c.s, stream)
  // Simulate a long sleep with the ordinary retry timer suspended.
  c.s.destroy()
  await wait(() => c.status === 'Offline')
  clearTimeout(c.timer)
  await phone.run({ op: 'networkChanged' })
  await wait(() => c.status === 'Connected')
  assert.notEqual(c.s, stream)
  const incoming = laptop.post(dm, { text: 'While the screen is locked' })
  await wait(() => c.messages.has(incoming))
  assert.deepEqual(alerts, ['direct'])
  await phone.run({
    op: 'markRead',
    key,
    room: dm,
    account: me,
    last: { [key]: incoming },
  })
  assert(c.reads.pending.has(incoming))
  const ordinary = laptop.post(room, { text: 'No alert for a plain post' })
  await wait(() => c.messages.has(ordinary))
  assert.deepEqual(alerts, ['direct'])
  await phone.run({ op: 'background', on: false })
  assert(state.messages.some((m) => m.text === 'While the screen is locked'))
  await phone.run({ op: 'primary', key, on: false })
  assert(!state.serving)
  await wait(() => laptop.status !== 'Connected')
  const post = laptop.post(room, { text: 'While you were away' })
  phone = make()
  await phone.start()
  assert.equal(state.me, me)
  assert(state.paused)
  assert.deepEqual(service, { serving: false, messaging: true })
  assert.equal(state.messages[0].text, 'Private hello')
  await phone.run({ op: 'primary', key, on: true })
  await wait(
    () =>
      laptop.messages.has(post) && phone.clients.get(key).messages.has(post),
  )
  assert(state.serving)
  await phone.run({ op: 'stopMessaging' })
  assert.deepEqual(service, { serving: true, messaging: false })
  assert.equal(phone.db.get('mobilePrefs').keepConnected, false)
})

test('mobile settings stay local and call membership survives switching Networks', async (t) => {
  const db = storage()
  let s
  const phone = new Peer(db, (d) => {
    if (d.state) s = d.state
  })
  t.after(async () => {
    for (const c of phone.clients.values()) await c.stop()
    for (const h of phone.hosts.values()) await h.stop()
  })
  const run = (op, args = {}) => phone.run({ op, ...args })
  await run('identity', { name: 'Phone' })
  await run('create', { name: 'One' })
  await wait(() => s.status === 'Connected')
  const key = s.key,
    room = s.voiceChannels[0].id
  await run('profile', {
    account: {
      name: 'New name',
      status: 'Hello',
      pronouns: 'they',
      presence: 'idle',
    },
  })
  await wait(() => s.people[0].status === 'Hello')
  await run('settings', {
    settings: {
      theme: 'light',
      compact: true,
      turnPass: 'test-secret',
      size: '17',
    },
  })
  await assert.rejects(run('settings', { settings: { ice: 'invalid' } }))
  const disk = new MobileStore(db.root, db.key)
  assert.equal(disk.get('identity').profile.name, 'New name')
  assert.equal(disk.get('mobilePrefs').theme, 'light')
  assert(!fs.readFileSync(db.slot('mobilePrefs')).includes('test-secret'))
  assert(!JSON.stringify(phone.hosts.get(key).m).includes('test-secret'))
  await run('voice', { key, room })
  await wait(() => s.people[0].voice === room)
  await run('create', { name: 'Two' })
  await wait(() => s.network === 'Two' && s.status === 'Connected')
  assert.equal(s.otherCall.key, key)
  assert.equal(s.otherCall.meta.members[s.me].voice, room)
  await run('voice', { key })
  await wait(
    () => !s.otherCall && !phone.clients.get(key).meta.members[s.me].voice,
  )
})

test('Android and desktop join voice and DM calls and exchange ephemeral signals', async (t) => {
  let state, url, received
  const phone = new Peer(storage(), (d) => {
    if (d.state) state = d.state
    if (d.invite) url = d.invite
    if (d.signal) received = d.signal
  })
  t.after(async () => {
    for (const c of phone.clients.values()) await c.stop()
    for (const h of phone.hosts.values()) await h.stop()
  })
  await phone.start()
  await phone.run({ op: 'identity', name: 'Phone' })
  await phone.run({ op: 'create', name: 'Voice test' })
  await wait(() => state.status === 'Connected')
  const { key, me, room: text, voiceChannels } = state
  const lounge = voiceChannels.find((x) => x.name === 'Lounge').id
  assert(!state.channels.some((x) => x.id === lounge))
  await assert.rejects(phone.run({ op: 'voice', key, room: text }))
  await phone.run({ op: 'invite', key })
  const route = parse(url)
  route.hosts = route.hosts.slice(-1)
  const desktop = new Client(
    new Store(':memory:', decode(newSeed())),
    newSeed(),
    { name: 'Desktop' },
    route,
  ).start()
  t.after(() => desktop.stop())
  await wait(() => desktop.status === 'Connected')
  for (const room of [lounge, 'dm:' + [desktop.me, me].sort().join(',')]) {
    await desktop.request('voice', { room })
    await phone.run({ op: 'voice', key, room })
    await wait(() => state.people.filter((x) => x.voice === room).length === 2)
    assert.equal(state.room, text)
    const value = { state: { camera: true, screen: false } }
    const reply = require('node:events').once(desktop, 'signal')
    await phone.run({ op: 'signal', key, room, to: desktop.me, value })
    assert.deepEqual((await reply)[0], { from: me, room, value })
    await desktop.signal(room, me, value)
    await wait(() => received?.data.room === room)
    assert.deepEqual(received, { key, data: { from: desktop.me, room, value } })
    await phone.run({ op: 'voice', key })
    await wait(() => !desktop.meta.members[me].voice)
    await assert.rejects(
      phone.run({ op: 'signal', key, room, to: desktop.me, value }),
    )
    // Signaling stays ephemeral. Both calls leave only the original join notice.
    assert.equal(state.messages.length, 1)
    assert.equal(state.messages[0].join, true)
    assert.equal(state.messages[0].id, desktop.meta.welcomes[0].id)
    assert.equal(state.messages[0].author, desktop.me)
    assert.equal(phone.clients.get(key).messages.size, 0)
  }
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
