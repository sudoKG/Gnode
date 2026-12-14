// Only for the isolated 1080 x 2400 API 36 test emulator with an existing
// disposable phone identity. The desktop fixture uses the shipping core.
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const Host = require('../core/host.cjs')
const Client = require('../core/client.cjs')
const Store = require('../core/store.cjs')
const { newSeed, decode, id } = require('../core/crypto.cjs')
const { invite, parse } = require('../core/transport.cjs')
const adb = (...args) =>
  execFileSync('adb', ['-s', 'emulator-5574', 'shell', ...args], {
    encoding: 'utf8',
  })
const db = () => new Store(':memory:', decode(newSeed()))
const seed = newSeed(),
  home = db(),
  opts = {
    name: 'Two devices',
    seed: newSeed(),
    owner: id(seed),
    bind: '127.0.0.1',
    hosting: 'community',
  }
const delay = (n) => new Promise((r) => setTimeout(r, n))
async function wait(fn, ms = 30000) {
  for (let t = Date.now() + ms; Date.now() < t;) {
    if (fn()) return
    await delay(150)
  }
  throw Error('Mobile test timed out at ' + fn)
}
function screen() {
  adb('uiautomator', 'dump', '/sdcard/gnode-view.xml')
  const xml = adb('cat', '/sdcard/gnode-view.xml')
  assert(xml.includes('package="org.gnode.mobile"'))
  return xml
}
async function tap(label, x, y) {
  await delay(700)
  assert(screen().includes(label), 'Missing ' + label)
  adb('input', 'tap', String(x), String(y))
}
let host, desktop
async function test() {
  assert.equal(adb('getprop', 'ro.kernel.qemu').trim(), '1')
  assert(adb('wm', 'size').includes('1080x2400'))
  host = await new Host(home, opts).start()
  desktop = new Client(
    db(),
    seed,
    { name: 'Computer' },
    { key: host.key, hosts: [{ host: '127.0.0.1', port: opts.port }] },
  ).start()
  await wait(() => desktop.status === 'Connected')
  const token = parse(host.makeInvite(1, 1)).code
  const link = invite(
    { key: host.key, hosts: [{ host: '10.0.2.2', port: opts.port }] },
    token,
  )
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
  await tap('Join Network', 530, 2012)
  await wait(() => Object.keys(desktop.meta.members).length === 2)
  const first = desktop.post(host.m.channels[0].id, {
    text: 'Desktop connected',
  })
  await wait(() => desktop.messages.has(first))
  await tap('Desktop connected', 920, 279)
  await tap('Host on this phone', 520, 2090)
  await tap('Enable hosting', 531, 2014)
  await wait(() => desktop.meta.sharing.ready.length === 1)
  console.log('PASS Android reported ready')
  await desktop.stop()
  await host.stop()
  await delay(3000)
  await tap('Hosting here', 420, 386)
  await tap('Hosting here', 355, 2224)
  adb('input', 'text', 'Only%sthe%sphone%sis%sonline')
  adb('input', 'keyevent', '66')
  await delay(450)
  adb('input', 'keyevent', '4')
  await delay(1000)
  const shot = screen()
  assert(shot.includes('Only the phone is online') && !shot.includes('Queued'))
  console.log('PASS a lone phone hosted and accepted the message')
  host = await new Host(home, opts).start()
  desktop.start()
  await wait(
    () =>
      [...desktop.messages.values()].some(
        (m) => m.text === 'Only the phone is online',
      ),
    90000,
  )
  assert.equal([...home.rows(host.scope)].length, 2)
  console.log('PASS desktop recovered the phone message once')
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    await desktop?.stop()
    await host?.stop()
  })
