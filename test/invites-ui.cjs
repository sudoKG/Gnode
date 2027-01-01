// Run only in the headless lab with the standalone website page on the disc.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { createServer } = require('node:http')
const { once } = require('node:events')
const { chromium } = require('playwright')
const { invite, parse } = require('../core/transport.cjs')
const { newSeed, id, token } = require('../core/crypto.cjs')

async function test() {
  const file = readFileSync(join(process.env.GNODE_DISC, 'invite.html'))
  const requests = [],
    errors = []
  const server = createServer((req, res) => {
    if (req.url.startsWith('/servers/')) {
      const name = req.url.slice(9) || 'index.html'
      if (name === 'api.php') {
        let body = ''
        req.on('data', (b) => (body += b))
        req.on('end', () => {
          const { action } = JSON.parse(body)
          const row = {
            name: 'A'.repeat(48),
            description: '<b>Sample description</b>',
            topic: 'Social',
            key: 'b'.repeat(43),
            state: action === 'review' ? 'pending' : 'public',
            fragment: '#network/test',
          }
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ total: 1, rows: [row] }))
        })
      } else if (
        ['directory.js', 'directory.css', 'index.html'].includes(name)
      ) {
        res.setHeader(
          'Content-Type',
          name.endsWith('.css')
            ? 'text/css'
            : name.endsWith('.js')
              ? 'text/javascript'
              : 'text/html',
        )
        res.end(readFileSync(join(process.env.GNODE_DISC, name)))
      } else res.end()
      return
    }
    requests.push(req.method + ' ' + req.url)
    res.writeHead(200, {
      'Content-Type': 'text/html',
      'Cache-Control': 'no-store',
    })
    res.end(file)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/custom/path/'
  const link = invite(
    {
      key: id(newSeed()),
      hosts: [{ host: '127.0.0.1', port: 7415 }],
      publicDht: true,
      bridge: 'relay.example:2222',
      fallback: {
        data: { hosts: [{ key: id(newSeed()) }], expires: Date.now() + 50000 },
      },
    },
    token(),
  )
  const url = base + '#join/' + link.slice(13)
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.GNODE_BROWSER,
      headless: true,
    })
    const context = await browser.newContext()
    context.setDefaultTimeout(6000)
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            if (window.deny) throw Error('Clipboard disabled')
            window.copied = text
          },
        },
      })
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.shared = data.url
        },
      })
    })
    context.on('page', (page) =>
      page.on('pageerror', (err) => errors.push(err.message)),
    )
    const sender = await context.newPage()
    await sender.goto(base + '?campaign=ignore')
    const source = sender.getByLabel('Gnode invite')
    const create = sender.getByRole('button', { name: 'Create invite URL' })
    for (const bad of [
      'gnode://device/' + link.slice(13),
      'gnode://join/e30',
      'javascript:alert(1)',
      link + '&redirect=bad',
    ]) {
      await source.fill(bad)
      await create.click()
      await sender.getByRole('alert').waitFor()
      assert.equal(await sender.locator('#url').inputValue(), '')
    }
    await source.fill(link)
    await create.click()
    assert.equal(await sender.getByLabel('Shareable URL').inputValue(), url)
    await sender.locator('#copy').click()
    await sender.locator('#share').click()
    assert.deepEqual(
      await sender.evaluate(() => [window.copied, window.shared]),
      [url, url],
    )
    assert.equal(await sender.locator('#download').getAttribute('href'), base)
    assert.equal(await source.inputValue(), '')
    console.log(
      'PASS standalone URL creation, pairing rejection, copy and share on a custom subpath',
    )
    const recipient = await context.newPage()
    await recipient.setViewportSize({ width: 320, height: 640 })
    await recipient.goto(url)
    const open = recipient.getByRole('link', { name: 'Open in Gnode' })
    const native = await open.getAttribute('href')
    assert.equal(native, link)
    assert.deepEqual(parse(native), parse(link))
    await open.evaluate((el) =>
      el.addEventListener('click', (e) => {
        e.preventDefault()
        window.handoff = el.href
      }),
    )
    await open.click()
    assert.equal(await recipient.evaluate(() => window.handoff), link)
    await recipient.locator('#fallback').click()
    assert.equal(await recipient.evaluate(() => window.copied), link)
    await recipient.evaluate(() => {
      window.deny = true
    })
    await recipient.locator('#fallback').click()
    await recipient.locator('#raw').waitFor()
    assert.equal(
      await recipient.getByLabel('Original invite').inputValue(),
      link,
    )
    for (const page of [sender, recipient]) {
      await page.setViewportSize({ width: 320, height: 640 })
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    }
    await sender.locator('#another').click()
    const route = parse(link)
    const marked = invite({ ...route, short: 1 }, route.code)
    const key = require('../core/short-links.cjs').tokenFor(
      route.key,
      route.code,
    )
    const compact = base + '#s/' + key
    await source.fill(marked)
    await create.click()
    await sender.getByRole('button', { name: 'Short link' }).waitFor()
    assert.equal(await sender.locator('#url').inputValue(), compact)
    assert(compact.length < marked.length && !compact.includes(route.code))
    await sender.locator('#share').click()
    assert.equal(await sender.evaluate(() => window.shared), compact)
    await sender.getByRole('button', { name: 'Full link' }).click()
    assert.equal(
      await sender.locator('#url').inputValue(),
      base + '#join/' + marked.slice(13),
    )
    await recipient.goto(compact)
    await recipient.locator('#shortNotice').waitFor()
    assert.equal(await open.getAttribute('href'), 'gnode://join/s1_' + key)
    assert(await recipient.locator('#metadata').isHidden())
    await recipient.goto(base + '#s/invalid')
    await recipient.getByText('Incomplete invite').waitFor()
    assert.equal(await recipient.locator('#open').getAttribute('href'), null)
    console.log(
      'PASS browser and host agree on short token, share, full fallback and native handoff',
    )
    await recipient.goto(base + '#join/broken')
    await recipient.getByText('Incomplete invite').waitFor()
    assert.equal(await recipient.locator('#open').getAttribute('href'), null)
    assert.equal(await recipient.locator('#raw').inputValue(), '')
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [
      'GET /custom/path/?campaign=ignore',
      'GET /custom/path/',
    ])
    console.log(
      'PASS mobile layout, exact app link, clipboard fallback, stale link removal and fragment privacy',
    )
    const directory = await context.newPage()
    await directory.goto(new URL(base).origin + '/servers/')
    await directory.locator('article').waitFor()
    assert.equal(await directory.locator('article b').count(), 0)
    assert.equal(
      await directory.locator('article a').getAttribute('href'),
      'https://gnode.chat/app/#network/test',
    )
    for (const width of [320, 390, 768, 1366]) {
      await directory.setViewportSize({ width, height: 730 })
      assert(
        await directory.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'directory width ' + width,
      )
      await directory.click('#add')
      assert(
        await directory.evaluate(
          () =>
            document.getElementById('submitDialog').scrollWidth <= innerWidth,
        ),
        'form width ' + width,
      )
      await directory.keyboard.press('Escape')
    }
    await directory.click('#add')
    await directory.fill('#link', 'https://gnode.chat/app/#network/example')
    await directory.selectOption('#topic', 'Social')
    await directory.click('#submission .primary')
    await directory.getByText(/Submitted for review/).waitFor()
    await directory.click('#operator')
    await directory.fill('#token', 'disposable')
    await directory.click('#auth .primary')
    await directory.getByRole('button', { name: 'Approve' }).waitFor()
    await directory.click('#lock')
    await directory.locator('article').waitFor()
    assert.equal(
      await directory.getByRole('button', { name: 'Approve' }).count(),
      0,
    )
    assert.deepEqual(errors, [])
    console.log(
      'PASS independent directory layout, moderation and submission controls',
    )
  } finally {
    await browser?.close()
    server.close()
  }
}
test().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
