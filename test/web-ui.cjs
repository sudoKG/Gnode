const { chromium, _electron: electron } = require('playwright')
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const http = require('node:http')
const { once } = require('node:events')
async function run() {
  fs.mkdirSync('test-output', { recursive: true })
  const dir = fs.mkdtempSync(path.resolve('test-output/web-'))
  const packets = new Map()
  const server = http
    .createServer((req, res) => {
      if (req.url === '/app/connect.php' && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          const { action, key, sid, packet } = JSON.parse(body)
          let out = { ok: true }
          if (action === 'offer') packets.set(sid, { key, sid, packet })
          if (action === 'poll')
            out = {
              offers: [...packets.values()].filter(
                (x) => x.key === key && !x.answer,
              ),
            }
          if (action === 'answer') packets.get(sid).answer = packet
          if (action === 'read') out = { packet: packets.get(sid)?.answer }
          res.end(JSON.stringify(out))
        })
        return
      }
      const file = req.url === '/app/' ? 'index.html' : req.url.slice(5)
      if (
        !/^(index.html|app.js|app.css|icon.png|mark.svg|inter.woff2|manrope.woff2)$/.test(
          file,
        )
      ) {
        res.writeHead(404)
        return res.end()
      }
      res.setHeader(
        'Content-Type',
        {
          js: 'application/javascript',
          css: 'text/css',
          html: 'text/html',
          svg: 'image/svg+xml',
        }[file.split('.').pop()] || 'application/octet-stream',
      )
      res.end(fs.readFileSync('dist/web/' + file))
    })
    .listen(0, '127.0.0.1')
  await once(server, 'listening')
  let app, browser
  try {
    app = await electron.launch({
      executablePath: process.env.GNODE_PACKAGE,
      args: [
        process.env.GNODE_PACKAGE ? '--user-data-dir=' + dir : '.',
        ...(process.env.GNODE_DISC
          ? [
              '--allow-loopback-in-peer-connection',
              '--disable-features=WebRtcHideLocalIpsWithMdns',
            ]
          : []),
        '--mute-audio',
      ],
      env: {
        ...process.env,
        GNODE_TEST_DIR: dir,
        GNODE_WEB_TEST_ENDPOINT:
          'http://127.0.0.1:' + server.address().port + '/app/connect.php',
      },
    })
    const host = await app.firstWindow()
    browser = await chromium.launch({
      ...(process.env.GNODE_BROWSER
        ? { executablePath: process.env.GNODE_BROWSER }
        : { channel: 'msedge' }),
      headless: true,
      args: [
        ...(process.env.GNODE_DISC
          ? [
              '--allow-loopback-in-peer-connection',
              '--disable-features=WebRtcHideLocalIpsWithMdns',
            ]
          : []),
        '--mute-audio',
      ],
    })
    const web = await browser.newPage()
    for (const p of [host, web]) {
      p.setDefaultTimeout(12000)
      p.on('pageerror', (e) => console.error(e.message))
      p.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text().slice(0, 120))
      })
    }
    const click = (p, name) =>
      p.getByRole('button', { name, exact: true }).last().click()
    await host.getByLabel('Display name').waitFor()
    await host.evaluate(async () => {
      await gnode.call('identity', { name: 'Orbit', community: false })
      await gnode.call('create', {
        name: 'Local Web Test',
        hosting: 'community',
        internet: false,
      })
    })
    await host.getByLabel('Message', { exact: true }).waitFor()
    await web.goto(
      process.env.GNODE_WEB_TEST_URL ||
        'http://127.0.0.1:' + server.address().port + '/app/',
    )
    await click(web, 'Pair existing desktop')
    await click(web, 'Create pairing code')
    await click(host, 'Settings')
    await click(host, 'Gnode Web')
    await host
      .getByLabel('Browser pairing code')
      .fill(await web.getByLabel('Browser pairing code').inputValue())
    await click(host, 'Generate reply')
    await web
      .getByLabel('Desktop reply')
      .fill(await host.getByLabel('Desktop reply').inputValue())
    await click(web, 'Connect')
    await web.locator('.matchCode').waitFor()
    const code = await web.locator('.matchCode').innerText()
    await host.getByText(code, { exact: true }).waitFor()
    assert.equal(await web.locator('.history').count(), 0)
    await click(host, 'Codes match · Allow browser')
    const input = web.getByLabel('Message', { exact: true })
    await input.fill('A real browser message')
    await input.press('Enter')
    await host.getByText('A real browser message', { exact: true }).waitFor()
    assert(
      await web.evaluate(async () => {
        try {
          await gnode.call('backup')
          return false
        } catch {
          return true
        }
      }),
    )
    const el = host.locator('.history')
    await host.evaluate(async () => {
      const net = (await gnode.call('state')).networks[0]
      for (let i = 0; i < 17; i++)
        await gnode.call('send', {
          key: net.key,
          room: net.meta.channels[0].id,
          kind: 'message',
          body: { text: 'row ' + i + ' long paragraph'.repeat(35) },
        })
    })
    await web.getByText(/^row 16 /).waitFor()
    await host.getByText(/^row 16 /).waitFor()
    await host.waitForTimeout(450)
    assert(
      await el.evaluate(
        (e) =>
          e.scrollHeight > e.clientHeight &&
          e.scrollHeight - e.clientHeight - e.scrollTop < 2,
      ),
    )
    await el.evaluate((e) => (e.lastElementChild.style.height = '540px'))
    await host.waitForTimeout(160)
    assert(
      await el.evaluate(
        (e) => e.scrollHeight - e.clientHeight - e.scrollTop < 2,
      ),
    )
    await el.evaluate((e) => (e.scrollTop = 314))
    await host.waitForTimeout(390)
    await input.fill('Message while reading')
    await input.press('Enter')
    await host.getByText('Message while reading', { exact: true }).waitFor()
    assert.equal(await el.evaluate((e) => e.scrollTop), 314)
    await click(host, 'Disconnect')
    await web.getByText(/Session ended/).waitFor()
    await host.reload()
    await host.getByText('Message while reading', { exact: true }).waitFor()
    await host.waitForTimeout(400)
    assert(Math.abs((await el.evaluate((e) => e.scrollTop)) - 314) < 3)
    console.log(
      'PASS pairing, approval, web chat, command restrictions, revocation, sticky bottom and reading position after reload',
    )
    if (
      !process.env.GNODE_PACKAGE &&
      process.env.GNODE_DISC &&
      !process.env.GNODE_WEB_TEST_URL
    ) {
      try {
        await click(host, 'Invite people')
        await click(host, 'Generate invite')
        const invite = await host
          .getByLabel('Invite link', { exact: true })
          .inputValue()
        await click(host, 'Close')
        await host.evaluate(() => gnode.call('prefs', { webMembers: true }))
        await web.getByLabel('Display name').fill('Nova')
        const password = 'temporary web test password'
        await web.getByLabel('Password').fill(password)
        await web.getByLabel('Join Gnode Community').uncheck()
        await click(web, 'Create account')
        await web
          .getByRole('button', { name: 'Join with an invite' })
          .waitFor({ timeout: 35000 })
        const me = await web.evaluate(
          async () => (await gnode.call('state')).me,
        )
        assert.equal(await web.getByText('Create Network').count(), 0)
        assert.notEqual(
          me,
          await host.evaluate(async () => (await gnode.call('state')).me),
        )
        console.log('PASS independent browser account created')
        await click(web, 'Join with an invite')
        await web.getByLabel('Invite link').fill(invite)
        await click(web, 'Join Network')
        await input.waitFor({ timeout: 35000 })
        assert(
          packets.size > 0 &&
            !JSON.stringify([...packets.values()]).includes(me),
        )
        await click(web, 'Emoji')
        await web.getByLabel('Search emoji').fill('otter')
        await click(web, 'Otter')
        assert.equal(await input.inputValue(), String.fromCodePoint(0x1f9a6))
        await input.fill('Web member here')
        await input.press('Enter')
        await host.getByText('Web member here', { exact: true }).waitFor()
        const other = host.getByLabel('Message', { exact: true })
        await other.fill('Hi from the host')
        await other.press('Enter')
        await web.getByText('Hi from the host', { exact: true }).waitFor()
        console.log(
          'PASS independent WebRTC member, private ID, emoji and two-way encrypted chat',
        )
        await click(web, 'Link desktop')
        const downloaded = web.waitForEvent('download')
        await click(web, 'Save account file')
        const file = await (await downloaded).path()
        const { restore, id } = require('../core/crypto.cjs')
        const backup = new Map(restore(fs.readFileSync(file), password).items)
        assert.equal(id(backup.get('identity').seed), me)
        assert.equal(backup.get('networks').length, 1)
        await web.reload()
        await web.getByLabel('Password').fill(password)
        await click(web, 'Unlock account')
        await input.waitFor({ timeout: 35000 })
        assert.equal(
          me,
          await web.evaluate(async () => (await gnode.call('state')).me),
        )
        console.log('PASS native backup, browser lock, unlock and reconnect')
      } catch (err) {
        console.error(err.message.slice(0, 300))
        console.error(
          'packets',
          packets.size,
          'answers',
          [...packets.values()].filter((x) => x.answer).length,
        )
        console.error((await web.locator('body').innerText()).slice(-430))
        throw Error('Standalone member test failed')
      }
    }
  } finally {
    await browser?.close()
    await app?.close()
    server.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
