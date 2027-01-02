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
  let ownerSubmission,
    approvedChange = false
  const server = createServer((req, res) => {
    if (req.url.startsWith('/servers/')) {
      const name = req.url.slice(9).split('?')[0] || 'index.html'
      if (name === 'api.php') {
        let body = ''
        req.on('data', (b) => (body += b))
        req.on('end', () => {
          const input = JSON.parse(body || '{}')
          const { action } = input
          if (action === 'ownerSubmit') ownerSubmission = input
          if (action === 'approveChange') approvedChange = true
          const row = {
            name: 'A'.repeat(48),
            description: '<b>Sample description</b>',
            topic: 'Social',
            key: 'b'.repeat(43),
            state: ['review', 'inspect'].includes(action)
              ? 'pending'
              : 'public',
            tags: ['Gaming', 'Family'],
            fragment: require('../core/public-page.cjs').fragment({
              v: 1,
              key: 'b'.repeat(43),
              name: 'A'.repeat(48),
              description: 'Test',
              rules: 'Be kind',
              events: [{ title: 'Game night', at: Date.now() + 3600000 }],
            }),
            slots: ['photo0', 'photo1'],
            images: {
              photo0:
                'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=',
              photo1:
                'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=',
            },
          }
          res.setHeader('Content-Type', 'application/json')
          const proposal = {
            ...row,
            state: 'change',
            about: 'My private revision',
            revision: 'proposal',
          }
          const rows =
            ownerSubmission && !approvedChange && action === 'review'
              ? [row, { ...proposal, images: undefined }]
              : [row]
          res.end(
            JSON.stringify({
              total: rows.length,
              rows,
              row: action === 'inspectChange' ? proposal : row,
              live: action === 'inspectChange' ? row : undefined,
              session: 'test-session',
            }),
          )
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
      '?network=' + 'b'.repeat(43),
    )
    for (const width of [320, 390, 768, 1366]) {
      await directory.setViewportSize({ width, height: 730 })
      assert(
        await directory.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'directory width ' + width,
      )
      await directory.click('article a')
      await directory.getByText('Be kind').waitFor()
      await directory.getByText('Game night').waitFor()
      assert.equal(await directory.locator('#profile b').count(), 0)
      assert(
        await directory.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'profile overflow at ' + width,
      )
      assert(
        (
          await directory.locator('.join a').first().getAttribute('href')
        ).startsWith('gnode://join/'),
      )
      assert(
        (
          await directory.locator('.join a').last().getAttribute('href')
        ).startsWith('https://gnode.chat/app/#network/'),
      )
      await directory.getByRole('button', { name: 'Copy page link' }).click()
      assert.equal(
        await directory.evaluate(() => window.copied),
        directory.url(),
      )
      await directory.locator('.photos button').first().click()
      await directory.keyboard.press('ArrowRight')
      await directory.getByText(/2 \/ 2/).waitFor()
      await directory.keyboard.press('Escape')
      await directory.reload()
      await directory.locator('#profile h1').waitFor()
      if (width === 320) {
        await directory
          .getByRole('button', { name: 'Edit my listing', exact: true })
          .click()
        await directory.fill('#ownerCode', 'test-owner')
        await directory.getByText('Open editor', { exact: true }).click()
        await directory.locator('#submitDialog[open] #about').waitFor()
        await directory.fill('#about', 'My private revision')
        await directory.getByText('Submit changes for review').click()
        await directory.locator('.submitted').waitFor()
        assert.equal(ownerSubmission.session, 'test-session')
        assert.equal(ownerSubmission.token, undefined)
        assert.equal(
          await directory
            .getByText('My private revision', { exact: true })
            .count(),
          0,
        )
      }
      await directory.getByText('← All Networks').click()
      await directory.locator('article a').waitFor()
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
    await directory.fill('#tags', 'Gaming, Co-op')
    await directory.fill('#about', 'A sample Network')
    await directory.locator('.cover input').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: await directory.screenshot(),
    })
    await directory.locator('.cover img').waitFor()
    assert(
      (await directory.locator('.cover img').getAttribute('src')).startsWith(
        'data:image/jpeg;base64,',
      ),
    )
    await directory.click('#submission .primary')
    await directory.getByText(/Submitted for review/).waitFor()
    await directory.click('#operator')
    await directory.fill('#token', 'disposable')
    await directory.click('#auth .primary')
    await directory
      .getByRole('button', { name: 'Approve', exact: true })
      .waitFor()
    await directory.getByText('Review changes').click()
    await directory.getByText('Approve changes').waitFor()
    await directory
      .locator('#profile')
      .getByText('My private revision', { exact: true })
      .waitFor()
    await directory.getByText('Approve changes').click()
    await directory.locator('#browse').waitFor()
    assert(approvedChange)
    await directory.getByText('Edit listing').click()
    await directory.locator('#submitDialog[open] #tags').waitFor()
    assert.equal(await directory.inputValue('#tags'), 'Gaming, Family')
    await directory.keyboard.press('Escape')
    await directory.locator('#submitDialog').waitFor({ state: 'hidden' })
    await directory.locator('article .visit').click()
    await directory.getByText('Pending review').waitFor()
    await directory.getByText('← All Networks').click()
    await directory.click('#lock')
    await directory.locator('article').waitFor()
    assert.equal(
      await directory
        .getByRole('button', { name: 'Approve', exact: true })
        .count(),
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
