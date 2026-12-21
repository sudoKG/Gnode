// Run after building Android. Use the bundled UI and a fresh encrypted vault.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const Peer = require('../android/peer.cjs')
const Store = require('../android/store.cjs')
const { decode, newSeed } = require('../core/crypto.cjs')
const Client = require('../core/client.cjs')
const { parse } = require('../core/transport.cjs')
const DesktopStore = require('../core/store.cjs')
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
  const guests = []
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
        const result = await peer.run(req)
        await send({
          ok: req.rid,
          result: req.op === 'directory' ? result : undefined,
        })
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
          copyMessage(text) {
            window.copied = text
            return true
          },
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
    await click('Discover public Networks')
    await page.locator('.disCard').getByText('Gnode Community').waitFor()
    await page.screenshot({ path: 'test-output/mobile-directory.png' })
    await click('Close')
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
    await click('Network settings')
    await click('Audit log')
    await page.screenshot({ path: 'test-output/mobile-audit.png' })
    await click('Close')
    await click('Networks')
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
    await click('Members')
    await page.locator('.memberRow .row').first().click()
    await click('Create role')
    await page.getByLabel('Role name').fill('Violet')
    await page.getByLabel('Color', { exact: true }).fill('#9955cc')
    await click('Create role')
    await click('Edit roles')
    await click('Violet')
    await click('Save roles')
    await page.waitForFunction(
      () =>
        document.querySelector('article b')?.style.color ===
        'rgb(153, 85, 204)',
    )
    await click('Close')
    await click('Networks')
    await click('Network settings')
    await click('Roles')
    await require('./role-editor.cjs')(page, 'android')
    await click('Close')
    await page.waitForFunction(
      () =>
        document.querySelector('article b')?.style.color ===
        'rgb(67, 217, 170)',
    )
    console.log('PASS Android role creation, self-assignment and live edits')
    await click('Message actions')
    await click('👍')
    await page.locator('.reaction[aria-pressed=true]').waitFor()
    await click('Message actions')
    await click('Reply')
    await post('World')
    assert.equal(
      await page
        .locator('article b')
        .last()
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(67, 217, 170)',
    )
    await page
      .getByText('Hello', { exact: true })
      .and(page.locator('.quoted'))
      .waitFor()
    await click('Message actions')
    await click('Edit message')
    const revised = 'Revised 🙂\nSecond line'
    await page.locator('textarea').fill(revised)
    await click('Save changes')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor()
    await page.locator('article .copy').last().dispatchEvent('contextmenu')
    await click('Copy text')
    assert.equal(await page.evaluate(() => window.copied), revised)
    await page.getByText('Copied to clipboard').waitFor()
    await click('Message actions')
    await click('Delete message')
    await click('Delete message')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor({ state: 'detached' })
    const c = [...peer.clients.values()][0]
    await c.request('channel', {
      id: c.meta.channels[0].id,
      channel: { ...c.meta.channels[0], welcome: 'Welcome to Gnode!' },
    })
    await page
      .locator('.channelWelcome')
      .getByText('Welcome to Gnode!')
      .waitFor()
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
    const guest = newSeed()
    const addGuest = async (host) => {
      const route = parse(host.makeInvite(1, 1))
      route.hosts = route.hosts.slice(-1)
      const client = new Client(
        new DesktopStore(':memory:', decode(newSeed())),
        guest,
        { name: 'Sky' },
        route,
      ).start()
      guests.push(client)
      for (let i = 0; i < 100 && client.status !== 'Connected'; i++)
        await page.waitForTimeout(40)
      assert.equal(client.status, 'Connected')
      return client
    }
    const sky = await addGuest(peer.hosts.get(c.key))
    await click('Members')
    await page.locator('.memberRow .row').filter({ hasText: 'Sky' }).click()
    await click('Edit roles')
    await click('Designer')
    await click('Studio')
    await page.screenshot({ path: 'test-output/android-role-selection.png' })
    await click('Save roles')
    await page.locator('.mrBadge').nth(1).waitFor()
    assert.deepEqual(await page.locator('.mrBadge').allTextContents(), [
      'Designer',
      'Studio',
    ])
    assert(
      await page
        .locator('.memberRoles')
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    )
    await page.screenshot({ path: 'test-output/android-role-profile.png' })
    await click('Close')
    const composer = page.getByLabel('Message', { exact: true })
    await composer.fill('Hey @')
    const menu = page.getByRole('listbox', { name: 'Mentions' })
    await menu.waitFor()
    await page.screenshot({ path: 'test-output/android-mention-picker.png' })
    await menu.getByText('@here').waitFor()
    await menu.getByText('@everyone').waitFor()
    await menu.getByRole('option', { name: /Sky/ }).tap()
    assert.equal(await composer.inputValue(), 'Hey @Sky ')
    await click('Send')
    await page.locator('article .tagLink').waitFor()
    await click('Message actions')
    await click('Edit message')
    const edit = page.getByRole('textbox', {
      name: 'Edit message',
      exact: true,
    })
    await edit.fill('Hello @sk')
    await menu.getByRole('option', { name: /Sky/ }).tap()
    await click('Save changes')
    await page
      .locator('article')
      .filter({ hasText: 'Hello @Sky' })
      .locator('.tagLink')
      .waitFor()
    const channel = c.meta.channels[0].id
    sky.post(channel, {
      text: 'Thanks @River',
      mentions: [{ id: c.me, start: 7, end: 13 }],
    })
    const tagged = page.locator('article[data-mentioned=true] .tagLink')
    await tagged.waitFor()
    await page.screenshot({ path: 'test-output/android-mention-received.png' })
    await tagged.tap()
    await page.getByText('Member profile', { exact: true }).waitFor()
    await click('Close')
    console.log(
      'PASS Android mention picker, tap selection, highlights and profile links',
    )
    await composer.fill('Studio time @des')
    await menu.getByText('@Designer').tap()
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@Designer' })
      .waitFor()
    await composer.fill('Welcome @everyone!')
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@everyone' })
      .waitFor()
    await composer.fill('Who is @he')
    await menu.getByText('@here').tap()
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@here' })
      .waitFor()
    await page.screenshot({ path: 'test-output/android-group-mentions.png' })
    await click('Direct messages')
    await click('New conversation')
    await page.locator('.dmChoices .dmItem').filter({ hasText: 'Sky' }).click()
    await click('Open conversation')
    await page.locator('.dmWarning').waitFor()
    await composer.fill('@')
    await menu.waitFor()
    assert.equal(await menu.getByRole('option').count(), 2)
    await composer.press('Escape')
    await post('First private note')
    await page.screenshot({ path: 'test-output/mobile-warning.png' })
    await click('Stay connected')
    await click('Create a Network')
    await page.getByLabel('Network name').fill('Quiet room')
    await click('Create and host')
    await page.getByText('Quiet room', { exact: true }).waitFor()
    const second = await addGuest([...peer.hosts.values()][1])
    await click('Networks')
    await page
      .locator('.mobileRail')
      .getByRole('button', { name: 'Mobile chat' })
      .click()
    await page.locator('.bar').getByText('Mobile chat').waitFor()
    await page.locator('.drawerBody').getByText('Lounge').waitFor()
    await page.screenshot({ path: 'test-output/mobile-rail.png' })
    const touch = await page.context().newCDPSession(page)
    const touchDrag = async (from, to, hold) => {
      const a = await from.boundingBox(),
        b = await to.boundingBox()
      const point = (type, x, y) =>
        touch.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
        })
      await point('touchStart', a.x + a.width / 2, a.y + a.height / 2)
      if (hold) await page.waitForTimeout(410)
      await point('touchMove', b.x + b.width / 2, b.y + b.height - 6)
      await point('touchEnd')
    }
    const bubbles = page.locator('.mobileRail [data-sort=network]')
    await touchDrag(bubbles.first(), bubbles.last(), true)
    await page.waitForFunction(
      () =>
        document.querySelector('.mobileRail [data-sort=network]')?.title ===
        'Quiet room',
    )
    assert.equal(peer.db.get('routes')[0].key, second.key)
    const grips = page.locator('.channelGrip')
    await touchDrag(grips.first(), grips.last(), false)
    await page.waitForFunction(() =>
      document.querySelector('.sortChannel')?.innerText.includes('Lounge'),
    )
    await touch.detach()
    console.log('PASS touch drag on Network bubbles and channel grips')
    await page.locator('.mobileRail .dmBubble').click()
    await page.locator('.dmList .dmItem').click()
    await page.locator('.dmPaths').getByText('Quiet room').click()
    await page.locator('.dmRoute').getByText('Sending via Quiet room').waitFor()
    assert.equal(await page.locator('.dmWarning').count(), 0)
    await post('Second private note')
    await page.getByText('First private note').waitFor()
    await page.screenshot({ path: 'test-output/mobile-shared.png' })
    await page.locator('article .messageOptions').first().click()
    await click('Copy text')
    assert.equal(await page.evaluate(() => window.copied), 'First private note')
    console.log('PASS mobile copy from edited reply and cross-Network DM')
    const dm = 'dm:' + [sky.me, c.me].sort().join(',')
    const read = (client) =>
      [...client.messages.values()]
        .filter((m) => m.room === dm)
        .map((m) => m.text)
    assert.deepEqual(read(sky), ['First private note'])
    assert.deepEqual(read(second), ['Second private note'])
    await click('Networks')
    await page
      .locator('.mobileRail')
      .getByRole('button', { name: 'Mobile chat' })
      .click()
    sky.post(dm, { text: 'Check this out' })
    second.post(dm, { text: 'And this' })
    await page
      .getByRole('button', { name: 'Sky · 2 unread messages' })
      .waitFor()
    assert.equal(await page.locator('.mobileRail .unreadDM').count(), 1)
    await page.screenshot({ path: 'test-output/mobile-unread.png' })
    await page.locator('.mobileRail .unreadDM').click()
    await page.getByText('And this').waitFor()
    await click('Networks')
    await page.locator('.mobileRail').waitFor()
    assert.equal(await page.locator('.mobileRail .unreadDM').count(), 0)
    await click('Close')
    console.log('PASS mobile unread bubble, aggregate count and clearing')
    console.log(
      'PASS mobile DM guide, Network rail, dual history and separate delivery',
    )
    assert.deepEqual(errors, [])
    console.log(
      'PASS messages, reactions, replies, editing, deletion and voting',
    )
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    throw e
  } finally {
    for (const client of guests) await client.stop()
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
