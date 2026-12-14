// Interactive fixture for an isolated emulator. Only ephemeral identities and
// loopback sockets. No interaction with the operator's desktop vault or chats.
const { execFileSync } = require('node:child_process')
const Host = require('../core/host.cjs')
const Client = require('../core/client.cjs')
const Store = require('../core/store.cjs')
const { newSeed, id, decode } = require('../core/crypto.cjs')
const { parse, invite } = require('../core/transport.cjs')
const assert = require('node:assert/strict')
const adb = (...args) =>
  execFileSync('adb', ['-s', 'emulator-5574', ...args], { encoding: 'utf8' })
const wait = async (fn, timeout = 300000) => {
  for (let end = Date.now() + timeout; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw Error('Timeout waiting for ' + fn)
}
const db = () => new Store(':memory:', decode(newSeed()))
const primary = db(),
  owner = newSeed()
const opts = {
  seed: newSeed(),
  name: 'Orbit Club',
  owner: id(owner),
  bind: '127.0.0.1',
  hosting: 'community',
}
let h,
  a,
  b,
  port,
  forwarded = false
async function main() {
  h = await new Host(primary, opts).start()
  const route = { key: h.key, hosts: [{ host: '127.0.0.1', port: opts.port }] }
  const room = h.m.channels[0].id
  a = new Client(db(), owner, { name: 'Desktop' }, route).start()
  b = new Client(
    db(),
    newSeed(),
    { name: 'River' },
    { ...route, code: parse(h.makeInvite(1, 1)).code },
  ).start()
  await wait(() => a.status === 'Connected' && b.status === 'Connected')
  const url = invite(
    { key: h.key, hosts: [{ host: '10.0.2.2', port: opts.port }] },
    parse(h.makeInvite(1, 1)).code,
  )
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    url,
    'org.gnode.mobile',
  )
  console.log('Confirm Join Network on the emulator')
  await wait(() => Object.keys(a.meta.members).length === 3)
  const mobile = Object.keys(a.meta.members).find(
    (x) => x !== a.me && x !== b.me,
  )
  const first = a.post(room, {
    text: 'Welcome aboard! Is this showing up on your phone?',
  })
  await wait(() => b.messages.has(first))
  console.log('Phone connected. Reply from phone, then enable hosting.')
  await wait(() => [...a.messages.values()].some((x) => x.author === mobile))
  console.log('PASS Android to desktop chat')
  await wait(() => b.pool.proof?.data.hosts[0]?.user === mobile)
  port = b.pool.proof.data.hosts[0].hosts[0].port
  // The emulator sits behind NAT. Forward just its advertised listener for
  // this third client, then remove the mapping during cleanup.
  adb('forward', '--no-rebind', 'tcp:' + port, 'tcp:' + port)
  forwarded = true
  console.log('Host ready. Simulating desktop shutdown.')
  await a.stop()
  await h.stop()
  await wait(() => b.status === 'Connected' && b.meta.standby === mobile, 40000)
  const outage = b.post(room, {
    text: 'Desktop is offline. Your phone is hosting this chat.',
  })
  await wait(() => b.messages.has(outage))
  console.log(
    'PASS independent desktop client connected to phone. Send another phone message.',
  )
  const reply = () =>
    [...b.messages.values()].find(
      (x) => x.author === mobile && x.time >= b.messages.get(outage).time,
    )
  await wait(reply)
  const id = reply().id
  h = await new Host(primary, opts).start()
  a.start()
  await wait(
    () =>
      a.messages.has(id) &&
      a.messages.has(outage) &&
      b.status === 'Connected' &&
      !b.meta.standby,
    90000,
  )
  assert.equal(
    [...primary.rows(h.scope)].filter((x) => x.event.data.uid === id).length,
    1,
  )
  console.log(
    'PASS Android takeover, two-way outage chat, failback, deduplication',
  )
  a.post(room, { text: 'Back online. Both messages made it home.' })
  console.log('Restart the Android app, then send a final message.')
  const n = a.messages.size
  await wait(() => a.messages.size >= n + 2)
  assert.equal(Object.keys(a.meta.members).length, 3)
  console.log('PASS persisted phone identity and reconnect')
}
main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    if (forwarded)
      try {
        adb('forward', '--remove', 'tcp:' + port)
      } catch {}
    await a?.stop()
    await b?.stop()
    await h?.stop()
  })
