// Run after building Android. Use the bundled UI and a fresh encrypted vault.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const Peer = require('../android/peer.cjs')
const Store = require('../android/store.cjs')
const { decode, newSeed } = require('../core/crypto.cjs')
async function test() {
  fs.mkdirSync('test-output', { recursive: true })
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const send = (data) => page.evaluate((d) => window.receive(d), data)
  const peer = new Peer(
    new Store(fs.mkdtempSync('test-output/mobile-ui-'), decode(newSeed())),
    send,
  )
  try {
    await page.exposeFunction('postMessageToGnode', async (json) => {
      const req = JSON.parse(json)
      try {
        await peer.run(req)
        await send({ ok: req.rid })
      } catch (e) {
        errors.push(e.message)
        await send({ failed: req.rid, notice: e.message })
      }
    })
    await page.addInitScript(
      () =>
        (window.Phone = {
          send: window.postMessageToGnode,
          copy() {},
          hosting() {},
          notifications() {},
        }),
    )
    await page.goto(pathToFileURL('.cache/mobile/assets/index.html').href)
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).last().click()
    const photo = async () => {
      await page.locator('.photoPicker input').setInputFiles('dist/icon.png')
      await page.locator('.photoPicker img').waitFor()
    }
    await page.getByLabel('Display name').fill('Phone')
    await click('Create identity')
    await click('Settings')
    await click('Profile')
    await photo()
    await page.getByLabel('Display name').fill('River')
    await page.getByLabel('Custom status').fill('At home')
    await click('Show identity QR')
    await page.locator('.identityQR').waitFor()
    await click('Save changes')
    await click('Appearance')
    await page.getByLabel('Theme').selectOption('light')
    await click('Save changes')
    await page.locator('html[data-theme=light]').waitFor()
    await click('Voice & video')
    await page.getByLabel('Default camera').selectOption('environment')
    await click('Save changes')
    await click('Connections')
    await click('Back')
    await click('Storage')
    await page.getByText(/event records/).waitFor()
    await click('Close settings')
    await click('Create a Network')
    await photo()
    await page.getByLabel('Network name').fill('Mobile chat')
    await click('Create and host')
    await page.locator('.headerPhoto img').waitFor()
    await click('Members')
    await page.locator('.right .memberRow img').waitFor()
    await click('Close')
    await click('Networks')
    await page.locator('.left .drawerFoot img').waitFor()
    await click('Network photo')
    await click('Remove')
    await click('Save changes')
    await page.locator('.headerPhoto').waitFor({ state: 'detached' })
    console.log(
      'PASS profile, settings, Network photo creation/removal and both drawers',
    )
    const post = async (text) => {
      await page.getByLabel('Message', { exact: true }).fill(text)
      await click('Send')
      await page
        .locator('article')
        .filter({ hasText: text })
        .locator('.messageOptions')
        .waitFor()
    }
    await post('Hello')
    await click('Message actions')
    await click('👍')
    await page.locator('.reaction[aria-pressed=true]').waitFor()
    await click('Message actions')
    await click('Reply')
    await post('World')
    await page
      .getByText('Hello', { exact: true })
      .and(page.locator('.quoted'))
      .waitFor()
    await click('Message actions')
    await click('Edit message')
    await page.locator('textarea').fill('Revised')
    await click('Save changes')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor()
    await click('Message actions')
    await click('Delete message')
    await click('Delete message')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor({ state: 'detached' })
    const c = [...peer.clients.values()][0]
    c.post(c.meta.channels[0].id, { text: 'Dinner', poll: ['Tacos', 'Sushi'] })
    await page.locator('.pollOption').first().click()
    await page.locator('.pollOption[aria-pressed=true]').waitFor()
    await page.setViewportSize({ width: 320, height: 640 })
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    assert.equal(peer.prefs.facing, 'environment')
    assert.deepEqual(errors, [])
    console.log(
      'PASS messages, reactions, replies, editing, deletion and voting',
    )
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    throw e
  } finally {
    for (const c of peer.clients.values()) await c.stop()
    for (const h of peer.hosts.values()) await h.stop()
    clearTimeout(peer.timer)
    await browser.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
