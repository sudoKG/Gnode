// Explicit live integration test. Uses ephemeral keys, public discovery,
// and a temporary Android emulator with a disposable identity.
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const { id, decode, newSeed } = require('../core/crypto.cjs')
const { parse, invite } = require('../core/transport.cjs')
const adb = (...args) =>
  execFileSync('adb', ['-s', 'emulator-5574', 'shell', ...args], {
    encoding: 'utf8',
  })
const delay = (n) => new Promise((r) => setTimeout(r, n))
async function wait(fn, timeout = 115000) {
  for (let end = Date.now() + timeout; Date.now() < end;) {
    if (fn()) return
    await delay(200)
  }
  throw Error('Timed out: ' + fn)
}
const db = () => new Store(':memory:', decode(newSeed()))
const owner = newSeed(),
  opts = {
    name: 'Remote trial',
    hosting: 'community',
    bind: '127.0.0.1',
    seed: newSeed(),
    owner: id(owner),
    internet: true,
  }
const home = db()
let h, a, relay
async function main() {
  assert.equal(adb('getprop', 'ro.kernel.qemu').trim(), '1')
  const fallback = process.argv.includes('--relay')
  if (fallback) {
    relay = require('../core/rendezvous.cjs').relay()
    await new Promise((r) => relay.listen(0, '127.0.0.1', r))
    opts.bridge = '127.0.0.1:' + relay.address().port
    opts.bootstrap = '127.0.0.1:1'
  }
  h = await new Host(home, opts).start()
  a = new Client(
    db(),
    owner,
    { name: 'Desktop' },
    { key: h.key, hosts: [{ host: '127.0.0.1', port: opts.port }] },
  ).start()
  await wait(
    () => a.status === 'Connected' && (fallback ? h.relayReady : h.announced),
  )
  const route = parse(h.makeInvite(1, 1))
  route.hosts = []
  if (fallback) route.bridge = '10.0.2.2:' + relay.address().port
  const link = invite(route, route.code)
  adb(
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    link,
    'org.gnode.mobile',
  )
  console.log('Confirm the test invitation')
  await wait(() => Object.keys(a.meta.members).length === 2)
  const phone = Object.keys(a.meta.members).find((x) => x !== a.me)
  const socket = [...h.clients].find((x) => x.user === phone)
  assert.equal(!!socket.viaBridge, fallback)
  const msg = a.post(h.m.channels[0].id, {
    text: fallback
      ? 'Joined through the relay.'
      : 'Joined through public discovery.',
  })
  await wait(() => a.messages.has(msg))
  console.log(
    'PASS phone joined via ' +
      (fallback ? 'relay' : 'HyperDHT') +
      '. Send a message from the phone.',
  )
  await wait(() => [...a.messages.values()].some((x) => x.author === phone))
  console.log('PASS phone reply')
  if (fallback) return
  console.log('Enable hosting on phone')
  await wait(() => a.meta.sharing.ready.includes(phone))
  assert(a.pool.proof.data.hosts[0].publicDht)
  await delay(10000)
  await a.stop()
  await h.stop()
  console.log('Primary off. Send a new message from phone.')
  await delay(35000)
  h = await new Host(home, opts).start()
  a.start()
  await wait(
    () =>
      [...a.messages.values()].filter((x) => x.author === phone).length >= 2,
  )
  console.log('PASS outage message reached restarted primary')
}
main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    await a?.stop()
    await h?.stop()
    relay?.shutdown()
  })
