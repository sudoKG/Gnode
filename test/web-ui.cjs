const { chromium, _electron: electron } = require('playwright')
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const http = require('node:http')
const { once } = require('node:events')
async function run() {
  fs.mkdirSync('test-output', { recursive: true })
  const dir = fs.mkdtempSync(path.resolve('test-output/web-'))
  const server = http
    .createServer((req, res) => {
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
      args: ['.', '--mute-audio'],
      env: { ...process.env, GNODE_TEST_DIR: dir },
    })
    const host = await app.firstWindow()
    browser = await chromium.launch({
      channel: 'msedge',
      headless: true,
      args: ['--mute-audio'],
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
