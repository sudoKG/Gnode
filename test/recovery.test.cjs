const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Store = require('../core/store.cjs')
const Mobile = require('../android/store.cjs')
const {
  id,
  newSeed,
  decode,
  seal,
  open,
  restore,
} = require('../core/crypto.cjs')
const {
  Recovery,
  words,
  fromWords,
  validate,
  snapshot,
  install,
} = require('../core/recovery.cjs')
const Host = require('../core/host.cjs')
const accounts = require('../core/accounts.cjs')
const desktop = () => new Store(':memory:', decode(newSeed()))
function mobile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnode-restore-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return new Mobile(dir, decode(newSeed()))
}
function create(db) {
  const seed = newSeed()
  db.set('identity', { seed, profile: { name: 'Test' }, revision: 90 })
  return id(seed)
}
const password = 'example-passphrase'
const auth = { password, confirm: password }
function session(db, files) {
  const service = new Recovery(
    db,
    db instanceof Mobile,
    files,
    (key) => accounts.select(db, key),
    () => false,
  )
  return (action, args = {}) => {
    const seed = accounts.active(db).get('identity')?.seed
    return service.run({ action, account: seed && id(seed), ...args })
  }
}
test('existing account phrase recovers the same ID without copying Networks or replacing accounts', async (t) => {
  const db = desktop(),
    me = create(db),
    run = session(db)
  const phrase = (await run('show', auth)).words
  assert.equal(phrase.split(' ').length, 24)
  await assert.rejects(run('show', { password: 'wrong password' }), /Incorrect/)
  const answers = phrase.split(' ')
  await assert.rejects(run('confirm', { answers: [] }))
  assert((await run('confirm', { answers })).confirmed)
  const phone = mobile(t),
    other = create(phone),
    op = session(phone)
  const preview = await op('phrase', {
    words: phrase.toUpperCase(),
    name: 'New',
  })
  assert.equal(preview.key, me)
  assert.equal(accounts.list(phone).length, 1)
  await op('cancel')
  await assert.rejects(op('apply', preview))
  await op('apply', await op('phrase', { words: phrase, name: 'New' }))
  await op('cancel', { account: other })
  assert.equal(id(accounts.active(phone).get('identity').seed), me)
  assert.deepEqual(
    accounts.list(phone).map((x) => x.key),
    [other, me],
  )
  assert.deepEqual(accounts.active(phone).get('routes'), [])
  assert.throws(() => fromWords('missing', 'Test'))
  assert.throws(() => fromWords('abandon '.repeat(24), 'Test'))
  assert.equal(
    words(accounts.active(phone).get('identity').seed) === phrase,
    true,
  )
})
test('encrypted account file round trip between SQLite and Android with opt-in hosting and signed history', async (t) => {
  const db = desktop(),
    me = create(db),
    seed = db.get('identity').seed
  const options = {
    name: 'Test',
    owner: me,
    seed: newSeed(),
    port: 4312,
    internet: true,
  }
  const host = new Host(db, options),
    key = host.key
  host.m.members[me] = { role: 'owner', name: 'Test' }
  host.save()
  db.set('client:' + key, { ...host.m, key })
  db.set('networks', [{ options, route: { key } }])
  db.set('prefs', { theme: 'light', turnPass: 'secret', alerts: false })
  const event = seal(seed, key, host.m.channels[0].id, 'message', '', [me], {
    text: 'hello',
  })
  const item = { event, time: Date.now(), seq: 124 }
  db.append('host:' + key, event.data.uid, { event, time: item.time }, 124)
  db.append('client:' + key, event.data.uid, { item })
  const lean = snapshot(db, false, {})
  assert.equal(validate(lean).hosts, 0)
  assert.equal(validate(lean).count, 0)
  let bytes,
    uploads = 0
  const files = {
    read: async () => bytes,
    folder: async () => 'folder',
    write: async (b) => {
      bytes = b
      uploads++
      return true
    },
  }
  const run = session(db, files),
    phone = mobile(t),
    op = session(phone, files)
  const status = await run('schedule', {
    ...auth,
    history: true,
    hosting: true,
  })
  assert(status.auto && status.last)
  await run('tick')
  assert.equal(uploads, 1)
  db.set('recovery', { ...db.get('recovery'), lastAuto: 1 })
  await run('tick')
  assert.equal(uploads, 2)
  assert.equal((await run('stop')).auto, false)
  assert(!restore(bytes, password).prefs.turnPass)
  await assert.rejects(
    op('read', { password: 'wrong password' }),
    /Check your password/,
  )
  bytes[bytes.length - 1] ^= 1
  await assert.rejects(op('read', auth))
  bytes[bytes.length - 1] ^= 1
  const preview = await op('read', auth)
  assert.equal(preview.hosts, 1)
  assert.equal(preview.count, 1)
  assert(!phone.get('identity'))
  await op('apply', { ticket: preview.ticket, hosting: true })
  assert.equal(phone.get('routes')[0].local.internet, false)
  assert.equal(phone.get('mobilePrefs').theme, 'light')
  assert.equal(phone.get('mobilePrefs').alerts, false)
  assert(!phone.get('recovery'))
  assert.equal(phone.event('host:' + key, event.data.uid).seq, 124)
  const back = desktop()
  const data = snapshot(phone, true, { hosting: true, history: true })
  assert.equal(install(back, false, data, { hosting: true }), me)
  assert.equal(back.event('host:' + key, event.data.uid).seq, 124)
  assert.equal(
    open(
      back.get('identity').seed,
      key,
      back.event('client:' + key, event.data.uid).item.event,
    ).text,
    'hello',
  )
  assert.throws(() => install(back, false, data), /already exists/)
  const client = desktop()
  install(client, false, data)
  assert(!client.get('networks')[0].options)
  assert(!client.get('host:' + key))
})
test('notification defaults and independent Network, DM, channel and global mutes', () => {
  const { shouldAlert } = require('../core/notifications.cjs')
  assert(!shouldAlert({}, 'a', 'general', false))
  assert(shouldAlert({}, 'a', 'general', true))
  assert(shouldAlert({}, 'a', 'dm:1', false))
  const p = {
    channelAlerts: 'all',
    networkAlerts: { a: 'off', b: 'mentions' },
    muted: ['secret', 'dm:2'],
  }
  assert(!shouldAlert(p, 'a', 'general', true))
  assert(shouldAlert(p, 'a', 'dm:1', false))
  assert(!shouldAlert(p, 'b', 'general', false))
  assert(shouldAlert(p, 'b', 'general', true))
  assert(shouldAlert(p, 'c', 'general', false))
  assert(!shouldAlert(p, 'c', 'secret', true))
  assert(!shouldAlert(p, 'c', 'dm:2', true))
  assert(!shouldAlert({ dmAlerts: false }, 'c', 'dm:1', true))
  assert(!shouldAlert({ ...p, alerts: false }, 'c', 'dm:1', true))
  assert(!shouldAlert({ ...p, alerts: false }, 'c', 'general', true))
})

test('interrupted Android imports roll back only the new account records', (t) => {
  const phone = mobile(t)
  const me = create(phone)
  phone.set('routes', [{ key: 'original' }])
  phone.append('client:live', 'original', { greeting: 'hello' })
  const incoming = desktop(),
    other = create(incoming)
  const data = snapshot(incoming, false, {})
  const write = phone.set.bind(phone)
  phone.set = (k, v) => {
    if (k === 'otherAccounts' && v?.includes(other)) throw Error('No space')
    write(k, v)
  }
  assert.throws(() => install(phone, true, data), /No space/)
  assert.deepEqual(
    accounts.list(phone).map((x) => x.key),
    [me],
  )
  assert.equal(phone.event('client:live', 'original').greeting, 'hello')
  assert(!phone.get('account:' + other + ':identity'))
  assert(!phone.get('importJournal'))
  phone.set = write
  assert.equal(install(phone, true, data), other)
})

test('backup cancellation, expired preview and call guard leave active storage alone', async (t) => {
  const db = desktop(),
    me = create(db),
    target = mobile(t)
  const run = session(db, {
    folder: async () => null,
    write: async () => false,
  })
  assert.equal(await run('schedule', auth), null)
  assert.equal(await run('save', auth), null)
  assert.equal((await run('status')).last, 0)
  assert(!db.get('recovery'))
  const args = {
    action: 'phrase',
    words: words(db.get('identity').seed),
    name: 'Restore',
  }
  let busy = true
  const service = new Recovery(
    target,
    true,
    {},
    () => {
      throw Error('Unexpected switch')
    },
    () => busy,
  )
  await assert.rejects(service.run(args), /call first/)
  busy = false
  const { ticket } = await service.run(args)
  service.clear()
  await assert.rejects(service.run({ action: 'apply', ticket }), /expired/)
  assert(!target.get('identity'))
  assert.equal(id(db.get('identity').seed), me)
})
