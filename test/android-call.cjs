// Interactive test. Only use a disposable emulator with a test identity.
const { _electron: electron } = require('playwright')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { parse, invite } = require('../core/transport.cjs')
const adb = (...args) =>
  execFileSync('adb', ['-s', 'emulator-5574', 'shell', ...args], {
    encoding: 'utf8',
  })
let app
async function main() {
  assert.equal(adb('getprop', 'ro.kernel.qemu').trim(), '1')
  fs.mkdirSync('test-output', { recursive: true })
  const dir = fs.mkdtempSync(path.resolve('test-output/mobile-call-'))
  app = await electron.launch({
    executablePath: path.resolve('release/0.4.2/win-unpacked/gnode.exe'),
    args: [
      '--user-data-dir=' + dir,
      '--use-fake-device-for-media-stream',
      '--mute-audio',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const p = await app.firstWindow()
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.error(e.message))
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).last().click()
  await p.getByLabel('Display name').fill('Desktop')
  await click('Create identity')
  await click('Create Network')
  await p.getByLabel('Network name').fill('Call test')
  await click('Create Network')
  await click('Invite people')
  await click('Generate invite')
  const route = parse(
    await p.getByLabel('Invite link', { exact: true }).inputValue(),
  )
  route.hosts = [{ host: '10.0.2.2', port: route.hosts[0].port }]
  await click('Close')
  const hostOnly = process.argv.includes('--host-only')
  await require('./media-path.cjs')(p, hostOnly)
  await click('Lounge')
  await p
    .locator('.callbar')
    .getByText('Voice connected', { exact: false })
    .waitFor()
  await click('Camera')
  adb(
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    invite(route, route.code),
    'org.gnode.mobile',
  )
  console.log('Accept the invite on the emulator and join Lounge with video.')
  async function wait(check, timeout) {
    for (let end = Date.now() + timeout; Date.now() < end;) {
      if ((await p.evaluate(check)) === true) return
      await p.waitForTimeout(600)
    }
    throw Error('Timed out waiting for ' + check)
  }
  await wait(() => window.testPCs.length > 0, 300000)
  console.log('PASS mobile joined Lounge')
  if (hostOnly) {
    await wait(() => window.testPCs.at(-1).route === 'Via host', 35000)
    console.log('PASS media via Network host')
  }
  await wait(async () => {
    const pc = window.testPCs.at(-1)
    const stats = [...(await pc.getStats()).values()]
    return (
      pc.connectionState === 'connected' &&
      [...document.querySelectorAll('video')].some(
        (v) => !v.muted && v.videoWidth > 0,
      ) &&
      ['audio', 'video'].every(
        (kind) =>
          stats.some(
            (s) =>
              s.kind === kind &&
              s.type === 'inbound-rtp' &&
              s.packetsReceived > 5 &&
              (kind === 'audio' || s.framesDecoded > 1),
          ) &&
          stats.some(
            (s) =>
              s.kind === kind &&
              s.type === 'remote-inbound-rtp' &&
              s.roundTripTimeMeasurements > 0,
          ),
      )
    )
  }, 180000)
  console.log(
    await p.evaluate(async () =>
      [...(await window.testPCs.at(-1).getStats()).values()]
        .filter((s) => ['inbound-rtp', 'remote-inbound-rtp'].includes(s.type))
        .map((s) => [
          s.type,
          s.kind,
          s.packetsReceived,
          s.framesDecoded,
          s.roundTripTimeMeasurements,
        ]),
    ),
  )
  console.log(
    'PASS inbound audio, decoded video and remote RTCP reports for both outgoing tracks',
  )
  await p.screenshot({ path: 'test-output/android-call.png' })
  console.log('Disconnect on Android.')
  await wait(() => window.testPCs.at(-1).connectionState === 'closed', 180000)
  console.log('PASS remote disconnect')
}
main()
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await app?.close()
  })
