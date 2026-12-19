// Run with a packaged desktop and built Android web bundle. Both profiles are disposable.
const { _electron: electron, chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const Peer = require('../android/peer.cjs')
const MobileStore = require('../android/store.cjs')
const { newSeed, decode, id } = require('../core/crypto.cjs')
const folder = fs.mkdtempSync(path.resolve('test-output/pair-'))
const appPath = path.resolve(
  'release',
  require('../package.json').version,
  'win-unpacked/gnode.exe',
)
async function run() {
  let browser, peer, desktop, a, b
  const errors = []
  try {
    desktop = await electron.launch({
      executablePath: appPath,
      args: ['--user-data-dir=' + path.join(folder, 'desktop'), '--mute-audio'],
    })
    a = await desktop.firstWindow()
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    b = await browser.newPage({
      viewport: { width: 360, height: 720 },
      hasTouch: true,
      isMobile: true,
    })
    for (const page of [a, b]) {
      page.setDefaultTimeout(9000)
      page.on('pageerror', (e) => errors.push(e.message))
    }
    const toPhone = (d) => b.evaluate((d) => window.receive(d), d)
    peer = new Peer(
      new MobileStore(path.join(folder, 'phone'), decode(newSeed())),
      toPhone,
    )
    await b.exposeFunction('postMessageToGnode', async (json) => {
      const req = JSON.parse(json)
      try {
        const result = await peer.run(req)
        await toPhone({
          ok: req.rid,
          result: req.op === 'directory' ? result : undefined,
        })
      } catch (e) {
        errors.push(e.message)
        await toPhone({ failed: req.rid, notice: e.message })
      }
    })
    await b.addInitScript(() => {
      window.Phone = {
        send: window.postMessageToGnode,
        hosting() {},
        notifications() {},
      }
    })
    await b.goto(pathToFileURL('.cache/mobile/assets/index.html').href)
    const click = (p, name) =>
      p.getByRole('button', { name, exact: true }).last().click()
    const send = async (p, text) => {
      await p.getByLabel('Message', { exact: true }).fill(text)
      await click(p, 'Send')
    }
    const openPhone = async () => {
      if (await b.getByLabel('Networks', { exact: true }).count())
        await click(b, 'Networks')
      await click(b, 'Settings')
      await click(b, 'Linked devices')
    }
    const link = async (from, to) => {
      await click(from, 'Link another device')
      await click(from, 'Create device link')
      const input = from.getByLabel('Device link', { exact: true })
      await input.waitFor()
      await from.locator('img.deviceQr').waitFor()
      await click(to, 'Use an existing account')
      if (to === b) {
        // Supply the actual desktop QR image as frames to the Android UI scanner.
        await b.evaluate(
          async (src) => {
            const image = new Image()
            image.src = src
            await image.decode()
            navigator.mediaDevices.getUserMedia = async () => {
              const canvas = document.createElement('canvas')
              canvas.width = canvas.height = image.width
              const stream = canvas.captureStream(10)
              const paint = setInterval(() => {
                if (!stream.active) return clearInterval(paint)
                canvas.getContext('2d').drawImage(image, 0, 0)
              }, 80)
              return stream
            }
          },
          await from.locator('img.deviceQr').getAttribute('src'),
        )
        await click(to, 'Scan device QR')
      } else {
        await to
          .getByLabel('Device link', { exact: true })
          .fill(await input.inputValue())
        await click(to, 'Connect devices')
      }
      await to.locator('output.deviceDigits').waitFor()
      await from
        .getByLabel('Confirmation code')
        .fill(await to.locator('output.deviceDigits').innerText())
      await click(from, 'Approve device')
      await click(from, 'Done')
      await to.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
      await to.screenshot({
        path:
          'test-output/device-review-' +
          (to === b ? 'mobile' : 'desktop') +
          '.png',
      })
      await click(to, 'Sign in')
    }
    for (const [page, name] of [
      [a, 'Desk'],
      [b, 'Phone'],
    ]) {
      await page.getByLabel('Display name').fill(name)
      await click(page, 'Create identity')
    }
    const phoneKey = id(peer.identity.seed)
    await click(a, 'Create Network')
    await a.getByLabel('Network name').fill('Device test')
    await click(a, 'Create Network')
    await send(a, 'Before linking')
    await a.getByText('Before linking').waitFor()
    await click(a, 'Settings')
    await click(a, 'Linked devices')
    await openPhone()
    await link(a, b)
    await b.getByText('Before linking').waitFor()
    const me = await a.evaluate(
      async () => (await window.gnode.call('state')).me,
    )
    assert.equal(id(peer.identity.seed), me)
    assert.equal(peer.hosts.size, 0)
    assert.equal(
      Object.keys([...peer.clients.values()][0].meta.members).length,
      1,
    )
    await send(b, 'From phone')
    await a.getByText('From phone').waitFor()
    await send(a, 'From computer')
    await b.getByText('From computer').waitFor()
    await click(b, 'Networks')
    await click(b, 'Settings')
    await click(b, 'Profile')
    await b.getByLabel('Display name').fill('Updated')
    await click(b, 'Save changes')
    await a.waitForFunction(
      async () => (await window.gnode.call('state')).profile.name === 'Updated',
    )
    await click(b, 'Linked devices')
    await b.getByRole('button', { name: /Phone/ }).click()
    await click(b, 'Switch account')
    await b.getByRole('button', { name: 'Create a Network' }).waitFor()
    assert.equal(id(peer.identity.seed), phoneKey)
    assert.equal(peer.clients.size, 0)
    await openPhone()
    await b.getByRole('button', { name: /Updated/ }).click()
    await click(b, 'Switch account')
    await b.getByText('From computer').waitFor()
    assert.equal(id(peer.identity.seed), me)
    console.log(
      'PASS Windows to existing Android identity, simultaneous chat, signed profile updates, old account and switch back',
    )
    await openPhone()
    await click(a, 'Settings')
    await click(a, 'Linked devices')
    await link(b, a)
    await a.getByText('From computer').waitFor()
    await a.waitForFunction(
      async () =>
        (await window.gnode.call('state')).networks[0]?.status === 'Connected',
    )
    assert.equal(
      await a.evaluate(
        async () => (await window.gnode.call('state')).networks[0].local,
      ),
      true,
    )
    assert.deepEqual(errors, [])
    console.log(
      'PASS Android to desktop relink without replacing primary hosting',
    )
  } catch (e) {
    console.error(errors)
    for (const [page, name] of [
      [a, 'desktop'],
      [b, 'mobile'],
    ])
      if (page)
        await page
          .screenshot({
            path: 'test-output/link-fail-' + name + '.png',
            timeout: 2000,
          })
          .catch(() => {})
    throw e
  } finally {
    if (peer) {
      peer.linking.cancel()
      for (const c of [...peer.clients.values(), ...peer.hosts.values()])
        await c.stop()
      clearTimeout(peer.timer)
    }
    await browser?.close()
    await desktop?.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
