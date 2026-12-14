const { _electron: electron } = require('playwright')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const observe = require('./media-path.cjs')
const apps = []
const hostOnly = !process.argv.includes('--direct')
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).last().click()
async function launch(name) {
  const dir = fs.mkdtempSync(path.resolve('test-output/rtc-'))
  const app = await electron.launch({
    args: [
      '.',
      '--use-fake-device-for-media-stream',
      '--mute-audio',
      '--disable-backgrounding-occluded-windows',
    ],
    env: { ...process.env, GNODE_TEST_DIR: dir },
  })
  apps.push(app)
  const p = await app.firstWindow()
  p.setDefaultTimeout(14000)
  p.on('pageerror', (e) => console.log(e.message))
  await p.getByLabel('Display name').fill(name)
  await click(p, 'Create identity')
  await observe(p, hostOnly)
  return p
}
async function main() {
  fs.mkdirSync('test-output', { recursive: true })
  const a = await launch('Laptop')
  await click(a, 'Create Network')
  await a.getByLabel('Network name').fill('Media test')
  await click(a, 'Create Network')
  await click(a, 'Invite people')
  await click(a, 'Generate invite')
  const url = await a.getByLabel('Invite link', { exact: true }).inputValue()
  await click(a, 'Close')
  const b = await launch('Phone')
  await click(b, 'Join with an invite')
  await b.getByLabel('Invite link').fill(url)
  await click(b, 'Join Network')
  await b.getByText('Welcome to #general').waitFor()
  for (const p of [a, b]) {
    await click(p, 'Lounge')
    await click(p, 'Camera')
  }
  for (let n = 0; n < 24; n++) {
    await a.waitForTimeout(1000)
    const stats = await Promise.all(
      [a, b].map((p) =>
        p.evaluate(async () => {
          const pc = window.testPCs.at(-1)
          if (!pc) return {}
          const values = [...(await pc.getStats()).values()]
          const inbound = values.filter((x) => x.type === 'inbound-rtp')
          return {
            status: pc.connectionState,
            hosts: pc.hostPorts.size,
            route: pc.route,
            audio:
              inbound.find((x) => x.kind === 'audio')?.packetsReceived || 0,
            video: inbound.find((x) => x.framesDecoded)?.framesDecoded || 0,
          }
        }),
      ),
    )
    if (n % 4 === 0) console.log(JSON.stringify(stats))
    if (stats.every((x) => x.audio > 30 && x.video > 10)) {
      assert(stats.every((x) => (hostOnly ? x.route === 'Via host' : !x.hosts)))
      console.log('PASS bidirectional media', JSON.stringify(stats))
      await click(a, 'Disconnect')
      await b.locator('.tile').nth(1).waitFor({ state: 'detached' })
      await click(b, 'Disconnect')
      return
    }
  }
  throw Error('No media in time')
}
main()
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
  .finally(async () => {
    for (const app of apps.reverse()) await app.close()
  })
