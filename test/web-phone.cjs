// Run the bundled Android renderer against the real phone engine in the offline VM.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { randomBytes } = require('node:crypto')
const Peer = require('../android/peer.cjs')
const Store = require('../android/store.cjs')
function observeRTC() {
  window.rtcTrace = []
  const Original = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Original {
    constructor(...args) {
      super(...args)
      const row = []
      window.rtcTrace.push(row)
      this.addEventListener('icecandidate', ({ candidate: c }) => {
        if (c)
          row.push(
            c.type +
              (c.address === '127.0.0.1'
                ? '4'
                : c.address === '::1'
                  ? '6'
                  : c.address?.endsWith('.local')
                    ? 'dns'
                    : 'other'),
          )
      })
      this.addEventListener('connectionstatechange', () =>
        row.push(this.connectionState),
      )
      this.addEventListener('iceconnectionstatechange', () =>
        row.push(this.iceConnectionState),
      )
      this.addEventListener('signalingstatechange', () =>
        row.push(this.signalingState),
      )
    }
  }
}
module.exports = async function phoneHost(
  browser,
  link,
  endpoint,
  volunteer = true,
) {
  // Keep WebRTC endpoints in separate browser processes as on actual devices.
  const phoneBrowser = await require('playwright').chromium.launch({
    ...(process.env.GNODE_BROWSER
      ? { executablePath: process.env.GNODE_BROWSER }
      : { channel: 'msedge' }),
    headless: true,
    args: [
      '--allow-loopback-in-peer-connection',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--mute-audio',
    ],
  })
  const page = await phoneBrowser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const steps = {}
  page.on('pageerror', () => (steps.errors = (steps.errors || 0) + 1))
  const send = (d) =>
    page.evaluate((data) => window.receive(data), d).catch(() => {})
  const peer = new Peer(
    new Store(fs.mkdtempSync('test-output/phone-host-'), randomBytes(32)),
    send,
  )
  peer.web.endpoint = endpoint
  const close = async () => {
    peer.web.clear()
    for (const c of peer.clients.values()) await c.stop()
    clearTimeout(peer.timer)
    await phoneBrowser.close()
  }
  try {
    await page.exposeFunction('phoneRequest', async (json) => {
      assert(json.length <= 65536)
      const msg = JSON.parse(json)
      if (msg.op === 'browserMember')
        steps[msg.args.action] = (steps[msg.args.action] || 0) + 1
      try {
        const result = msg.op === 'checkUpdate' ? null : await peer.run(msg)
        await send({ ok: msg.rid, result })
      } catch (e) {
        steps.failed = msg.op
        await send({ failed: msg.rid, notice: e.message })
      }
    })
    await page.addInitScript(observeRTC)
    await page.addInitScript(() => {
      window.Phone = {
        send: window.phoneRequest,
        hosting() {},
        notifications() {},
        calling() {},
      }
      window.gnode = { offlineTest: true }
    })
    await page.goto(pathToFileURL('.cache/mobile/assets/index.html').href)
    await page.waitForFunction(() => typeof window.receive === 'function')
    await peer.run({ op: 'identity', name: 'Mobile', community: false })
    await peer.run({ op: 'join', link, internet: true })
    const c = [...peer.clients.values()][0]
    await page.locator('.status.online').waitFor()
    assert.equal(c.status, 'Connected')
    assert(!peer.web.enabled())
    if (!volunteer) return { page, close, c, steps }
    await peer.run({
      op: 'settings',
      settings: { webMembers: true, discovery: true, checkUpdates: false },
    })
    await peer.run({ op: 'volunteer', key: c.key, on: true })
    assert(c.pool.report.ready)
    return { page, close, c, steps }
  } catch (e) {
    await close()
    throw e
  }
}

module.exports.restoreOnPhone = async function (browser, url, packets) {
  const Host = require('../core/host.cjs')
  const Client = require('../core/client.cjs')
  const Desktop = require('../core/store.cjs')
  const { newSeed, id, protect } = require('../core/crypto.cjs')
  const { snapshot } = require('../core/recovery.cjs')
  const { parse } = require('../core/transport.cjs')
  const bootstrap = '127.0.0.1:1'
  const seed = newSeed(),
    db = new Desktop(':memory:', randomBytes(32)),
    source = new Desktop(':memory:', randomBytes(32))
  const h = new Host(source, {
    name: 'Phone test',
    owner: id(seed),
    seed: newSeed(),
    hosting: 'community',
    bind: '127.0.0.1',
    internet: true,
    bootstrap,
  })
  h.setWebMembers(true)
  await h.start()
  h.opts.advertise = [{ host: '127.0.0.1', port: h.opts.port }]
  const route = parse(h.makeInvite())
  const profile = { name: 'Returner' }
  db.set('identity', { seed, profile, revision: 0 })
  db.set('networks', [{ route, internet: true }])
  const client = new Client(db, seed, profile, route, {
    internet: true,
    bootstrap,
  }).start()
  let phone,
    fresh,
    stopped = false
  const wait = async (fn) => {
    for (let i = 0; i < 230; i++) {
      if (await fn()) return
      await new Promise((r) => setTimeout(r, 200))
    }
    throw Error('Timed out in ' + stage)
  }
  let stage = 'initial login',
    browserState
  try {
    await wait(() => client.status === 'Connected')
    stage = 'enroll'
    phone = await module.exports(browser, h.makeInvite(), url + 'connect.php')
    await wait(() => client.meta.sharing.hosts.length === 1)
    const file = snapshot(db, false, {})
    const { restored } = require('../web/standbys.cjs')
    const list = restored(file, file.account.routes[0])
    assert.equal(list.hosts.length, 1)
    const password = 'test desktop restore'
    const accountFile = protect(file, password)
    stage = 'shutdown'
    await client.stop()
    await h.stop()
    stopped = true
    await wait(() => phone.c.status === 'Connected' && phone.c.delegate)
    stage = 'phone polling'
    await wait(() => phone.steps.poll)
    fresh = await browser.newPage()
    await fresh.addInitScript(observeRTC)
    await fresh.goto(url)
    const click = (name) =>
      fresh.getByRole('button', { name, exact: true }).click()
    await click('Restore a web account')
    await fresh.locator('input[type=file]').setInputFiles({
      name: 'Desktop.gnode',
      mimeType: 'application/octet-stream',
      buffer: accountFile,
    })
    await fresh.locator('#webPassword').fill(password)
    await click('Restore account')
    stage = 'web handoff'
    await wait(async () => {
      browserState = await fresh.evaluate(async () => {
        if (!window.gnode) return null
        const n = (await gnode.call('state')).networks[0]
        return n && [n.status, n.pool.webHosts, !!n.meta?.standby]
      })
      return browserState?.[0] === 'Connected' && browserState[2]
    })
    stage = 'post'
    const message = fresh.getByLabel('Message', { exact: true })
    await message.fill('Restored while offline')
    await message.press('Enter')
    await phone.page
      .getByText('Restored while offline', { exact: true })
      .waitFor()
    console.log(
      'PASS fresh desktop file restore through an opted-in Android volunteer during outage',
    )
  } catch (e) {
    for (const page of [phone?.page, fresh])
      if (page)
        console.error(
          'RTC stats',
          JSON.stringify(await page.evaluate(() => window.rtcTrace)),
        )
    console.error(
      'Phone test',
      stage,
      JSON.stringify(phone?.steps),
      JSON.stringify(browserState),
      JSON.stringify(
        [...packets.values()].map((v) => [v.key === h.key, !!v.answer]),
      ),
    )
    throw e
  } finally {
    await fresh?.close()
    await phone?.close()
    if (!stopped) {
      await client.stop()
      await h.stop()
    }
    db.close()
    source.close()
  }
}
