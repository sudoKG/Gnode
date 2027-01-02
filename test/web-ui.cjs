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
  let polls = 0
  const server = http
    .createServer((req, res) => {
      if (req.url === '/app/connect.php' && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          const { action, key, sid, packet } = JSON.parse(body)
          let out = { ok: true }
          if (action === 'offer') packets.set(sid, { key, sid, packet })
          if (action === 'poll') polls++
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
      if (req.url === '/favicon.ico') {
        res.writeHead(204)
        return res.end()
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
  let app, browser, volunteer
  const launch = (dir) =>
    electron.launch({
      executablePath: process.env.GNODE_PACKAGE,
      args: [
        process.env.GNODE_PACKAGE ? '--user-data-dir=' + dir : '.',
        ...(process.env.GNODE_DISC
          ? [
              '--allow-loopback-in-peer-connection',
              '--disable-features=WebRtcHideLocalIpsWithMdns',
            ]
          : []),
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--mute-audio',
      ],
      env: {
        ...process.env,
        GNODE_TEST_DIR: dir,
        GNODE_WEB_TEST_ENDPOINT:
          'http://127.0.0.1:' + server.address().port + '/app/connect.php',
      },
    })
  try {
    app = await launch(dir)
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
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--mute-audio',
      ],
    })
    if (
      process.env.GNODE_DISC &&
      !process.env.GNODE_PACKAGE &&
      !process.env.GNODE_WEB_TEST_URL
    ) {
      const manager = await require('../host/manager.cjs')({
        dir: path.join(dir, 'dedicated'),
        port: 0,
        bind: '127.0.0.1',
      })
      const consolePage = await browser.newPage()
      try {
        consolePage.setDefaultTimeout(7500)
        await consolePage.goto(manager.url)
        await consolePage.locator('.empty').waitFor()
        await consolePage.locator('#create').click()
        await consolePage.getByLabel('Network name').fill('Local lab')
        await consolePage.locator('#submit').click()
        await consolePage
          .getByRole('button', { name: 'Claim ownership' })
          .click()
        await consolePage.getByLabel('Ownership invite').waitFor()
        assert.match(
          await consolePage.getByLabel('Ownership invite').inputValue(),
          /^gnode:\/\/join\//,
        )
        await consolePage.locator('#claim .dismiss').click()
        consolePage.on('dialog', (d) => d.accept())
        await consolePage.getByRole('button', { name: 'Stop' }).click()
        await consolePage
          .getByRole('button', { name: 'Start', exact: true })
          .click()
        await consolePage
          .getByRole('button', { name: 'Claim ownership' })
          .waitFor()
        console.log(
          'PASS local host manager creation, ownership invite and restart',
        )
      } finally {
        await consolePage.close()
        await manager.close()
      }
      await require('./web-phone.cjs').restoreOnPhone(
        browser,
        'http://127.0.0.1:' + server.address().port + '/app/',
        packets,
      )
      polls = 0
      packets.clear()
    }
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
    const card = (name) =>
      web.locator('.rcCard').filter({ hasText: name }).click()
    async function download(name) {
      const event = web.waitForEvent('download')
      await click(web, name)
      return fs.readFileSync(await (await event).path())
    }
    await host.getByLabel('Display name').waitFor()
    await host.evaluate(async () => {
      await gnode.call('identity', { name: 'Orbit', community: false })
      if (gnode.offlineTest)
        await gnode.call('prefs', { bootstrap: '127.0.0.1:1' })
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
    const pageTools = require('../core/public-page.cjs')
    const pageData = {
      v: 1,
      name: 'Open <Room>',
      key: Buffer.alloc(32, 5).toString('base64url'),
      description: 'A friendly place',
      rules: 'Be kind',
      events: [{ title: 'Game night', at: Date.now() + 60000 }],
    }
    const baseURL = web.url(),
      originalSize = web.viewportSize()
    const publicURL = baseURL + pageTools.fragment(pageData)
    for (const width of [320, 390, 1201]) {
      await web.setViewportSize({ width, height: 568 })
      await web.goto(
        baseURL +
          pageTools.fragment({
            ...pageData,
            key: pageTools.communityKey,
            name: width === 1201 ? 'Gnode Community' : 'X'.repeat(48),
            description: 'W'.repeat(400),
          }),
      )
      await web.reload()
      await web.locator('.glMark img').waitFor()
      assert(
        await web.locator('.glCard').evaluate((card) => {
          const hero = card.querySelector('.glHero'),
            body = card.querySelector('.glBody'),
            buttons = [...card.querySelectorAll('.glActions a')]
          const rect = card.getBoundingClientRect()
          return (
            hero.clientWidth === card.clientWidth &&
            card.scrollWidth <= card.clientWidth + 1 &&
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            rect.top >= 0 &&
            body.querySelector('h1').getBoundingClientRect().top >=
              hero.getBoundingClientRect().bottom &&
            buttons.length === 2 &&
            buttons.every(
              (b) =>
                b.clientHeight >= 44 &&
                b.getBoundingClientRect().right <= rect.right,
            ) &&
            [...body.querySelectorAll('small,code')].every(
              (e) => e.scrollWidth <= e.clientWidth + 1,
            )
          )
        }),
      )
    }
    await web.setViewportSize(originalSize)
    console.log(
      'PASS public page responsive banner, long text, key and join controls',
    )
    await web.goto(publicURL)
    await web.reload()
    await web.locator('.gnLanding h1').waitFor()
    assert.equal(await web.locator('.gnLanding h1').innerText(), pageData.name)
    assert.equal(
      await web.locator('.glActions a').first().getAttribute('href'),
      pageTools.link(pageData),
    )
    await web.getByText('Join in browser', { exact: true }).click()
    await web.locator('.pairBox').waitFor()
    assert(web.url().includes('#join/'))
    await web.goto(publicURL.split('#')[0])
    await web.reload()
    console.log('PASS public Network page, native link and browser handoff')
    async function checkCard(screen) {
      await web.locator('.pairBox').waitFor()
      const original = web.viewportSize()
      for (const [width, height] of [
        [1317, 955],
        [1024, 720],
        [390, 844],
        [320, 568],
        [667, 375],
      ]) {
        await web.setViewportSize({ width, height })
        const problems = await web
          .locator('.pairBox')
          .evaluate(async (card) => {
            await document.fonts.ready
            const page = card.parentElement,
              bounds = card.getBoundingClientRect()
            const issues = []
            if (
              page.scrollWidth > page.clientWidth ||
              bounds.left < 0 ||
              bounds.right > innerWidth
            )
              issues.push('page overflow')
            if (
              Math.abs(bounds.left + bounds.width / 2 - page.clientWidth / 2) >
              1
            )
              issues.push('card off center')
            if (card.scrollWidth > card.clientWidth)
              issues.push('card overflow')
            for (const item of card.querySelectorAll(
              'button, input, label, textarea, p, h1, small, .pairInfo',
            )) {
              const r = item.getBoundingClientRect()
              if (r.left < bounds.left + 10 || r.right > bounds.right - 10)
                issues.push(item.tagName + ' outside card')
              if (
                item.matches('small, button, h1, p') &&
                (item.scrollWidth > item.clientWidth + 1 ||
                  item.scrollHeight > item.clientHeight + 1)
              )
                issues.push(
                  item.tagName +
                    ' clipped ' +
                    [
                      item.scrollWidth,
                      item.clientWidth,
                      item.scrollHeight,
                      item.clientHeight,
                    ].join('/'),
                )
            }
            if (
              page.scrollHeight > page.clientHeight &&
              bounds.top + page.scrollTop < 0
            )
              issues.push('unreachable form')
            return issues
          })
        assert.deepEqual(
          problems,
          [],
          screen + ' at ' + width + 'px ' + problems.join(', '),
        )
      }
      await web.setViewportSize(original)
    }
    await checkCard('create')
    await click(web, 'Show password')
    assert.equal(
      await web.getByLabel('Password', { exact: true }).getAttribute('type'),
      'text',
    )
    await click(web, 'Hide password')
    await click(web, 'Restore a web account')
    await checkCard('restore')
    await click(web, '24 words')
    await checkCard('phrase')
    await click(web, 'Account file')
    await click(web, 'Create a new account')
    await click(web, 'Pair existing desktop')
    await checkCard('pair')
    console.log(
      'PASS responsive signup, restore and pairing at 320, 390, 667, 1024 and 1317 pixels',
    )
    await click(web, 'Create pairing code')
    await web.getByLabel('Browser pairing code').waitFor()
    await checkCard('pairing code')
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
    await require('./formatting.cjs')(web)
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
    await click(web, 'Export data')
    await card('Export my data')
    assert.equal(await web.locator('.rcCheck').count(), 0)
    const paired = JSON.parse(await download('Download JSON'))
    assert.equal(paired.account.profile.name, 'Orbit')
    assert(!paired.messages && !JSON.stringify(paired).includes('"seed"'))
    assert(
      await web.evaluate(async () => {
        try {
          await gnode.call('recovery', { action: 'show' })
          return false
        } catch {
          return true
        }
      }),
    )
    await click(web, 'Close')
    console.log('PASS paired browser exports profile without desktop secrets')
    const el = host.locator('.history')
    await host.evaluate(async () => {
      const net = (await gnode.call('state')).networks[0]
      for (let i = 0; i < 30; i++)
        await gnode.call('send', {
          key: net.key,
          room: net.meta.channels[0].id,
          kind: 'message',
          body: { text: 'row ' + i + ' long paragraph'.repeat(35) },
        })
    })
    await web.getByText(/^row 29 /).waitFor()
    await host.getByText(/^row 29 /).waitFor()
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
        assert.equal(polls, 0, 'LAN-only hosting must not contact the website')
        assert.equal(
          await host.evaluate(
            async () => (await gnode.call('state')).prefs.webMembers,
          ),
          true,
        )
        await click(host, 'Invite people')
        await host
          .getByRole('checkbox', { name: 'Internet invites', exact: true })
          .check()
        await host.getByText(/Browser access is on/).waitFor()
        await click(host, 'Generate invite')
        const invite = await host
          .getByLabel('Invite link', { exact: true })
          .inputValue()
        await click(host, 'Close')
        assert.equal(
          await host.evaluate(
            async () => (await gnode.call('state')).networks[0].publicDht,
          ),
          true,
        )
        console.log('PASS LAN stays offline and desktop web access defaults on')
        await host.locator('.networkTitle').click()
        await click(host, 'Access')
        await click(host, 'List publicly')
        await click(host, 'Confirm')
        await host
          .getByRole('button', { name: 'Make invite-only', exact: true })
          .waitFor()
        await click(host, 'Public page')
        await click(host, 'Copy owner code')
        await host.getByText(/Owner code copied/).waitFor()
        assert.equal(
          await host.getByLabel('Custom URL name').inputValue(),
          'local-web-test',
        )
        await host.getByLabel('Custom URL name').fill('bad--name')
        assert(
          await host.getByRole('button', { name: 'Check name' }).isDisabled(),
        )
        await host.getByLabel('Custom URL name').fill('my-club')
        assert(
          await host.getByRole('button', { name: 'Check name' }).isEnabled(),
        )
        const htmlFile = path.resolve(dir, 'network-page.html')
        await app.evaluate(({ dialog }, file) => {
          dialog.savedOriginal = dialog.showSaveDialog
          dialog.showSaveDialog = async () => ({
            canceled: false,
            filePath: file,
          })
        }, htmlFile)
        await host
          .locator('.nsContent textarea')
          .fill('Open <script>example</script>')
        await click(host, 'Save HTML')
        await host.getByText(/Save requested/).waitFor()
        await app.evaluate(({ dialog }) => {
          dialog.showSaveDialog = dialog.savedOriginal
          delete dialog.savedOriginal
        })
        const html = fs.readFileSync(htmlFile, 'utf8')
        assert(
          html.includes('gnode://join/') &&
            html.includes('#join/') &&
            !html.includes('<script>'),
        )
        await click(host, 'Copy page link')
        await host.getByText('Public page link copied.').waitFor()
        const share = await app.evaluate(({ clipboard }) =>
          clipboard.readText(),
        )
        const ownerPage = pageTools.read(new URL(share).hash)
        assert.equal(ownerPage.description, 'Open <script>example</script>')
        assert.equal(
          ownerPage.key,
          await host.evaluate(
            async () => (await gnode.call('state')).networks[0].key,
          ),
        )
        await click(host, 'Access')
        await click(host, 'Make invite-only')
        await click(host, 'Confirm')
        await host
          .getByRole('button', { name: 'List publicly', exact: true })
          .waitFor()
        await click(host, 'Close')
        console.log(
          'PASS public Network editor, standalone HTML escaping and portable link',
        )
        await web.getByLabel('Display name').fill('Nova')
        const password = 'temporary web test password'
        await web.getByLabel('Password', { exact: true }).fill(password)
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
        await web
          .getByLabel('Invite link')
          .fill('https://gnode.chat/join/#join/' + invite.slice(13))
        await click(web, 'Join Network')
        await input.waitFor({ timeout: 35000 })
        assert(
          packets.size > 0 &&
            !JSON.stringify([...packets.values()]).includes(me),
        )
        console.log('PASS web account joins through pasted HTTPS invite')
        const log = web.locator('.history')
        await web.getByText('Message while reading').waitFor()
        await web.waitForTimeout(300)
        assert.equal(await log.locator('article').count(), 25)
        assert.equal(await web.getByText(/^row 0 /).count(), 0)
        const top = await log.evaluate((el) => {
          el.scrollTop = 30
          const row = el.querySelector('[data-message-id]')
          return {
            id: row.dataset.messageId,
            y: row.getBoundingClientRect().top,
          }
        })
        await web.getByText(/^row 0 /).waitFor()
        await web.waitForTimeout(250)
        assert.equal(await log.locator('article').count(), 32)
        const y = await web
          .locator('[data-message-id="' + top.id + '"]')
          .evaluate((el) => el.getBoundingClientRect().top)
        assert(
          Math.abs(y - top.y) < 3,
          'Scroll anchor moved while prepending history',
        )
        console.log(
          'PASS new web member gets 25 posts, scrolls up for earlier history and keeps position',
        )
        const desktopSize = web.viewportSize()
        await web.setViewportSize({ width: 390, height: 844 })
        await click(web, 'Open Networks')
        await web.locator('.workspace nav').waitFor()
        await click(web, 'Close Networks')
        await web.locator('.workspace nav').waitFor({ state: 'hidden' })
        assert(
          await web.evaluate(
            () => document.querySelector('.center').clientWidth <= innerWidth,
          ),
        )
        await web.setViewportSize(desktopSize)
        console.log('PASS narrow browser client Network drawer')
        await click(host, 'Say hi')
        await click(host, 'Send Sprout welcome GIF')
        await web
          .locator('article .md')
          .getByText('Welcome, Nova!', { exact: true })
          .waitFor()
        await web.waitForFunction(() =>
          Array.from(document.querySelectorAll('article img')).some(
            (img) =>
              img.src.startsWith('data:image/gif;') && img.naturalWidth === 192,
          ),
        )
        console.log(
          'PASS standalone web member receives the Sprout welcome GIF',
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
        const guest = await browser.newPage()
        try {
          const link = await host.evaluate(async () =>
            gnode.call('request', {
              key: (await gnode.call('state')).networks[0].key,
              op: 'invite',
              args: { days: 1, uses: 1 },
            }),
          )
          await guest.goto(web.url())
          await guest.getByLabel('Display name').fill('Viewer')
          await guest.getByLabel('Password', { exact: true }).fill(password)
          await guest.getByLabel('Join Gnode Community').uncheck()
          await click(guest, 'Create account')
          await click(guest, 'Join with an invite')
          await guest.getByLabel('Invite link').fill(link)
          await click(guest, 'Join Network')
          await guest
            .getByLabel('Message', { exact: true })
            .waitFor({ timeout: 35000 })
          for (const page of [web, guest]) {
            await click(page, 'Lounge')
            await click(page, 'Allow direct access for this call')
          }
          const movies = require('./watch-stream.cjs')
          const player = await movies.share(guest)
          const controls = await movies.join(web, true)
          await click(controls, 'Pause all')
          await player.getByRole('button', { name: 'Play together' }).waitFor()
          await controls.getByLabel('Seek together').fill('16')
          await movies.frame(web, true)
          await click(controls, 'Play together')
          await player.getByRole('button', { name: 'Pause all' }).waitFor()
          await click(player, 'Stop sharing')
          for (const page of [guest, web]) await click(page, 'Disconnect')
          console.log('PASS two web Lounge members share play, pause and seek')
        } finally {
          await guest.close()
        }
        await click(web, 'Direct messages')
        await click(web, 'New conversation')
        await web
          .locator('.dmChoices .dmItem')
          .filter({ hasText: 'Orbit' })
          .click()
        await click(web, 'Open conversation')
        await web.evaluate(() => {
          window.captureCount = 0
          const media = navigator.mediaDevices
          const capture = media.getUserMedia.bind(media)
          media.getUserMedia = (...args) => {
            window.captureCount++
            return capture(...args)
          }
        })
        await click(web, 'Start or join call')
        const privacy = web.getByRole('dialog', { name: 'Call privacy' })
        await privacy.getByText(/Everyone in this call/).waitFor()
        const only = privacy.getByRole('button', {
          name: 'Join using TURN only',
        })
        assert(await only.isDisabled())
        await privacy.getByLabel('TURN server').fill('stun:127.0.0.1')
        assert(await only.isDisabled())
        await privacy.getByLabel('TURN server').fill('turn:127.0.0.1')
        assert(await only.isEnabled())
        await click(privacy, 'Cancel')
        assert.equal(await web.evaluate(() => window.captureCount), 0)
        await click(web, 'Start or join call')
        await privacy
          .getByRole('button', { name: 'Allow direct access for this call' })
          .waitFor()
        assert(await only.isDisabled())
        await click(privacy, 'Cancel')
        console.log(
          'PASS web calls require a new decision before capture and disallow STUN as TURN',
        )
        await click(web, 'Stay connected')
        const dmGuide = web.getByRole('dialog', { name: 'Stay connected' })
        await dmGuide
          .getByText(/Standalone Gnode Web needs a shared Network/)
          .waitFor()
        await click(dmGuide, 'Send friend request')
        await dmGuide.getByText(/Friend request sent/).waitFor()
        assert.equal(await dmGuide.locator('.dmSetup button').count(), 0)
        await click(dmGuide, 'Close')
        await host.evaluate(async (id) => {
          const s = await gnode.call('state')
          await gnode.call('request', {
            key: s.networks[0].key,
            op: 'friend',
            args: { action: 'accept', user: id },
          })
        }, me)
        await click(host, 'Direct messages')
        await click(host, 'New conversation')
        await host
          .locator('.dmChoices .dmItem')
          .filter({ hasText: 'Nova' })
          .click()
        await click(host, 'Open conversation')
        await click(host, 'Stay connected')
        const native = host.getByRole('dialog', { name: 'Stay connected' })
        assert(
          await native
            .getByRole('button', { name: 'Start one-time direct call' })
            .isDisabled(),
        )
        await native.getByLabel(/I trust Nova for this call only/).check()
        await click(web, 'Start or join call')
        await click(privacy, 'Allow direct access for this call')
        await click(native, 'Start one-time direct call')
        for (const page of [web, host])
          await page.waitForFunction(
            () =>
              Array.from(document.querySelectorAll('video')).some(
                (v) =>
                  !v.muted &&
                  v.srcObject?.getAudioTracks().some((t) => !t.muted),
              ),
            null,
            { timeout: 16000 },
          )
        await click(web, 'Call tools')
        const voice = web
          .locator('.ctSheet')
          .getByRole('checkbox', { name: /RNNoise/ })
        await voice.click()
        await web.waitForFunction(
          () =>
            document.querySelector('.ctSheet input[type=checkbox]')?.checked,
        )
        await click(web.locator('.ctSheet'), 'Close')
        console.log('PASS local voice isolation over web call')
        const stream = require('./watch-stream.cjs')
        const sourcePanel = await stream.share(web)
        const viewerPanel = await stream.join(host)
        await click(sourcePanel, 'Pause all')
        await viewerPanel.getByText('Paused', { exact: true }).waitFor()
        for (const target of [host, web]) {
          await click(
            target.locator('.tiles .gnWatch'),
            target === web ? 'Stop sharing' : 'Stop watching',
          )
        }
        console.log(
          'PASS web to desktop live video and audio with only one file',
        )
        await click(web, 'Disconnect')
        await click(host, 'Disconnect')
        assert.equal(
          await host.evaluate(
            async () => (await gnode.call('state')).inbox.peers.length,
          ),
          0,
        )
        await host.locator('button.network[title="Local Web Test"]').click()
        console.log(
          'PASS one-call web to desktop audio with both approvals and no persistent direct access',
        )
        const phoneLink = await host.evaluate(async () =>
          gnode.call('request', {
            key: (await gnode.call('state')).networks[0].key,
            op: 'invite',
            args: {},
          }),
        )
        const phone = await require('./web-phone.cjs')(
          browser,
          phoneLink,
          'http://127.0.0.1:' + server.address().port + '/app/connect.php',
          false,
        )
        try {
          const android = phone.page
          android.setDefaultTimeout(15000)
          await phone.c.request('friend', { action: 'add', user: me })
          await web.evaluate(
            async (user) =>
              gnode.call('request', {
                key: (await gnode.call('state')).networks[0].key,
                op: 'friend',
                args: { action: 'accept', user },
              }),
            phone.c.me,
          )
          await click(android, 'Direct messages')
          for (const [target, who] of [
            [web, 'Mobile'],
            [android, 'Nova'],
          ]) {
            await click(target, 'New conversation')
            await target
              .locator('.dmChoices .dmItem')
              .filter({ hasText: who })
              .click()
            await click(target, 'Open conversation')
          }
          await click(android, 'Stay connected')
          await android.getByLabel(/I trust Nova for this call only/).check()
          await click(web, 'Start or join call')
          await click(privacy, 'Allow direct access for this call')
          await click(android, 'Start one-time direct call')
          await android
            .getByRole('button', { name: 'Disconnect', exact: true })
            .waitFor()
          const sender = await stream.share(web)
          await stream.observeMix(android)
          const receiver = await stream.join(android)
          await stream.checkMix(android, receiver)
          assert.equal(
            await sender.getByLabel('Movie volume').inputValue(),
            '100',
          )
          await click(sender, 'Pause all')
          await receiver.getByText('Paused', { exact: true }).waitFor()
          await sender.getByLabel('Seek together').fill('16')
          await stream.frame(android, true)
          await click(sender, 'Stop sharing')
          await receiver.waitFor({ state: 'detached' })
          const phoneSender = await stream.share(android)
          assert.equal(
            await phoneSender.getByLabel('Movie volume').inputValue(),
            '25',
          )
          await click(phoneSender, 'Mute movie')
          const webViewer = await stream.join(web)
          await click(webViewer, 'Stop watching')
          await phoneSender
            .getByText('Waiting for viewers', { exact: true })
            .waitFor()
          await click(phoneSender, 'Stop sharing')
          console.log(
            'PASS Android renderer to web: host local mute preserves outgoing video audio',
          )
          await click(android, 'Disconnect')
          await click(web, 'Disconnect')
          console.log(
            'PASS web to Android renderer: remote video pixels, audio tone, pause, seek and host stop',
          )
        } finally {
          await phone.close()
        }
        await web.locator('button.network[title="Local Web Test"]').click()
        console.log('PASS standalone Web explains direct DM requirements')
        await click(web, 'Settings')
        await click(web, 'Account & recovery')
        await card('Export my data')
        assert(!(await web.getByLabel(/Include my sent/).isChecked()))
        await web.getByLabel(/Include my sent/).check()
        const json = JSON.parse(await download('Download JSON'))
        assert.equal(json.account.id, me)
        assert.equal(json.networks.length, 1)
        assert.deepEqual(
          json.messages.map((m) => m.text),
          ['Web member here'],
        )
        assert(!JSON.stringify(json).includes(password))
        assert(!JSON.stringify(json).includes('"seed"'))
        await click(web, 'Close')
        await click(web, 'Back up')
        await card('View recovery phrase')
        await web.getByLabel('Web account password').fill('wrong password')
        await click(web, 'Reveal 24 words')
        await web.locator('.rc [role=alert]').waitFor({ timeout: 30000 })
        assert.equal(await web.locator('.rcWords').count(), 0)
        await web.getByLabel('Web account password').fill(password)
        await click(web, 'Reveal 24 words')
        await web.locator('.rcWords').waitFor({ timeout: 30000 })
        const list = await web
          .locator('.rcWords li')
          .evaluateAll((items) => items.map((li) => li.lastChild.textContent))
        assert.equal(list.length, 24)
        await click(web, 'I’ve written them down')
        for (const i of [3, 12, 21])
          await web.getByLabel('Word ' + (i + 1)).fill(list[i])
        await click(web, 'Confirm words')
        await web.getByText('Recovery words confirmed.').waitFor()
        await card('Back up account')
        const saved = await download('Download encrypted backup')
        const { restore, id, protect } = require('../core/crypto.cjs')
        const recovery = require('../core/recovery.cjs')
        const snapshot = restore(saved, password)
        assert.equal(recovery.validate(snapshot).me, me)
        assert.equal(snapshot.account.routes.length, 1)
        assert(!JSON.stringify(json).includes(snapshot.account.seed))
        assert(!JSON.stringify(json).includes(list.join(' ')))
        const { randomBytes } = require('node:crypto')
        let desktopFile
        for (const mobile of [false, true]) {
          const db = mobile
            ? new (require('../android/store.cjs'))(
                fs.mkdtempSync(path.join(dir, 'restore-')),
                randomBytes(32),
              )
            : new (require('../core/store.cjs'))(':memory:', randomBytes(32))
          assert.equal(
            recovery.install(db, mobile, snapshot, { internet: true }),
            me,
          )
          assert.equal(id(db.get('identity').seed), me)
          assert.equal(db.get(mobile ? 'routes' : 'networks').length, 1)
          if (!mobile)
            desktopFile = protect(recovery.snapshot(db, false, {}), password)
          db.close?.()
        }
        console.log(
          'PASS own-message JSON, password gate, phrase and encrypted file on desktop and Android stores',
        )
        await click(web, 'Close')
        await click(web, 'Link desktop')
        const downloaded = web.waitForEvent('download')
        await click(web, 'Save account file')
        const file = await (await downloaded).path()
        const backup = new Map(restore(fs.readFileSync(file), password).items)
        assert.equal(id(backup.get('identity').seed), me)
        assert.equal(backup.get('networks').length, 1)
        await web.reload()
        await checkCard('unlock')
        console.log('PASS responsive account unlock')
        await web.getByLabel('Password', { exact: true }).fill(password)
        await click(web, 'Unlock account')
        await input.waitFor({ timeout: 35000 })
        assert.equal(
          me,
          await web.evaluate(async () => (await gnode.call('state')).me),
        )
        console.log('PASS native backup, browser lock, unlock and reconnect')
        await click(host, 'Settings')
        await click(host, 'Connections')
        const toggle = host.getByRole('checkbox', {
          name: 'Allow web members on Internet Networks I host',
        })
        assert(await toggle.isChecked())
        await toggle.uncheck()
        await click(host, 'Save changes')
        await waitNet(web, 'absent')
        await host.reload()
        await host.getByLabel('Message', { exact: true }).waitFor()
        assert.equal(
          await host.evaluate(
            async () => (await gnode.call('state')).prefs.webMembers,
          ),
          false,
        )
        const count = polls
        await host.waitForTimeout(6600)
        assert.equal(polls, count)
        console.log(
          'PASS web access opt-out disconnects members, persists and stops polling',
        )
        const legacy = protect({ items: snapshot.items, events: [] }, password)
        for (const file of [null, saved, desktopFile, legacy]) {
          const phrase = !file
          const fresh = await browser.newPage()
          await fresh.goto(web.url())
          await click(fresh, 'Restore a web account')
          if (phrase) {
            await click(fresh, '24 words')
            await fresh.getByLabel('Display name').fill('Nova')
            await fresh.locator('[name=words]').fill(list.join(' '))
            await fresh.locator('[name=confirm]').fill(password + ' new')
          } else {
            await fresh.locator('input[type=file]').setInputFiles({
              name: 'Gnode.gnode',
              mimeType: 'application/octet-stream',
              buffer: file,
            })
          }
          await fresh
            .locator('#webPassword')
            .fill(phrase ? password + ' new' : password)
          await click(fresh, 'Restore account')
          await fresh.locator('.webStatus').waitFor({ timeout: 35000 })
          const restored = await fresh.evaluate(async () => {
            const s = await gnode.call('state')
            return [s.me, s.networks.length]
          })
          assert.deepEqual(restored, [me, phrase ? 0 : 1])
          await fresh.close()
        }
        console.log(
          'PASS fresh browser recovery from words, web, desktop and legacy files',
        )
        async function waitNet(page, mode) {
          let n
          const until = Date.now() + 85000
          do {
            n = await page.evaluate(async () => {
              if (!window.gnode) return null
              const { networks, me } = await gnode.call('state')
              const n = networks[0]
              if (!n) return null
              return {
                status: n.status,
                member: !!n.meta?.members?.[me],
                via: n.via,
                standby: !!n.meta?.standby,
                ready: n.pool?.ready,
                hosts: n.meta?.sharing?.hosts?.length,
                web: n.meta?.sharing?.webMembers,
                listen: n.listenWeb,
              }
            })
            if (mode === 'absent' && n && n.status !== 'Connected') return
            if (n?.status === 'Connected' && n.member) {
              if (mode === 'ready' && n.ready) return
              if (mode === 'signed' && n.web && n.hosts === 1) return
              if (mode === 'withdrawn' && n.hosts === 0) return
              if (mode === 'primary' && !n.standby) return
              if (mode === 'volunteer' && n.standby) return
            }
            await page.waitForTimeout(200)
          } while (Date.now() < until)
          throw Error('Waiting for ' + mode + ' ' + JSON.stringify(n))
        }
        await host.evaluate(() => gnode.call('prefs', { webMembers: true }))
        await host.evaluate(async () =>
          gnode.call('request', {
            key: (await gnode.call('state')).networks[0].key,
            op: 'hosting',
            args: { mode: 'community', allowed: [], mesh: 2 },
          }),
        )
        await waitNet(web, 'primary')
        const link = await host.evaluate(async () =>
          gnode.call('request', {
            key: (await gnode.call('state')).networks[0].key,
            op: 'invite',
            args: {},
          }),
        )
        volunteer = await launch(
          fs.mkdtempSync(path.resolve('test-output/volunteer-')),
        )
        const peer = await volunteer.firstWindow()
        await peer.getByLabel('Display name').waitFor()
        await peer.evaluate(async (link) => {
          await gnode.call('identity', { name: 'Sky', community: false })
          await gnode.call('prefs', { bootstrap: '127.0.0.1:1' })
          await gnode.call('join', { link, internet: true })
        }, link)
        await waitNet(peer, 'primary')
        await peer.evaluate(async () => {
          const s = await gnode.call('state'),
            n = s.networks[0]
          if (
            n.meta.sharing.mode !== 'community' ||
            s.prefs.mode !== 'standard' ||
            n.meta.owner === s.me ||
            !n.meta.members[s.me] ||
            n.status !== 'Connected'
          )
            throw Error(
              'Unexpected volunteer state ' +
                JSON.stringify([
                  n.meta.sharing.mode,
                  s.prefs.mode,
                  n.meta.owner === s.me,
                  !!n.meta.members[s.me],
                  n.status,
                ]),
            )
          await gnode.call('volunteer', { key: n.key, on: true })
        })
        await waitNet(peer, 'ready')
        await waitNet(web, 'signed')
        const view = await host.evaluate(
          async () => (await gnode.call('state')).networks[0].meta,
        )
        assert(view.sharing.hosts[0].publicDht)
        await peer.evaluate(async () =>
          gnode.call('insights', {
            key: (await gnode.call('state')).networks[0].key,
            args: { mesh: { slots: 4, use: false } },
          }),
        )
        await click(web, 'Network hosting')
        const consent = web.getByRole('checkbox', {
          name: 'Use Mesh delivery in this session',
        })
        await consent.waitFor()
        assert.equal(await consent.isChecked(), false)
        // The controlled checkbox updates on the debounced member state event.
        await consent.click()
        await web
          .getByRole('checkbox', {
            name: 'Use Mesh delivery in this session',
            checked: true,
          })
          .waitFor()
        await web.getByText(/Receiving via Sky/).waitFor({ timeout: 60000 })
        await other.fill('Volunteer delivery over WebRTC')
        await other.press('Enter')
        await web
          .getByText(/Receiving via Sky .*1 post/)
          .waitFor({ timeout: 15000 })
        await consent.click()
        await web
          .getByRole('checkbox', {
            name: 'Use Mesh delivery in this session',
            checked: false,
          })
          .waitFor()
        await click(web, 'Close')
        await web
          .getByText('Volunteer delivery over WebRTC', { exact: true })
          .waitFor()
        console.log('PASS Web consent, live Mesh WebRTC delivery and opt out')
        const offlineLink = await host.evaluate(async () =>
          gnode.call('request', {
            key: (await gnode.call('state')).networks[0].key,
            op: 'invite',
            args: { reusable: true, days: 1, uses: 1 },
          }),
        )
        await peer.waitForTimeout(500)
        console.log('PASS volunteer enrolled for web fallback')
        await app.close()
        app = null
        await waitNet(peer, 'volunteer')
        await waitNet(web, 'volunteer')
        await click(web, 'Network hosting')
        await web.getByText('Connected through a member host').waitFor()
        await click(web, 'Close')
        await input.fill('Web on a member host')
        await input.press('Enter')
        await peer.getByText('Web on a member host', { exact: true }).waitFor()
        const peerInput = peer.getByLabel('Message', { exact: true })
        await peerInput.fill('Reply during outage')
        await peerInput.press('Enter')
        await web.getByText('Reply during outage', { exact: true }).waitFor()
        console.log(
          'PASS browser switches to a community host and chats both ways',
        )
        const newcomer = await browser.newPage()
        await newcomer.goto(web.url())
        await newcomer.getByLabel('Display name').fill('New member')
        await newcomer.getByLabel('Password', { exact: true }).fill(password)
        await newcomer.getByLabel('Join Gnode Community').uncheck()
        await click(newcomer, 'Create account')
        await click(newcomer, 'Join with an invite')
        await newcomer.getByLabel('Invite link').fill(offlineLink)
        await click(newcomer, 'Join Network')
        await waitNet(newcomer, 'volunteer')
        const freshInput = newcomer.getByLabel('Message', { exact: true })
        await freshInput.fill('First join without the primary')
        await freshInput.press('Enter')
        await web
          .getByText('First join without the primary', { exact: true })
          .waitFor()
        await peerInput.fill('Welcome from the volunteer')
        await peerInput.press('Enter')
        await newcomer
          .getByText('Welcome from the volunteer', { exact: true })
          .waitFor()
        await newcomer.close()
        console.log(
          'PASS first-time browser joins during an outage and chats both ways',
        )
        await web.reload()
        await web.locator('#webPassword').fill(password)
        await click(web, 'Unlock account')
        await waitNet(web, 'volunteer')
        await web.getByText('Reply during outage', { exact: true }).waitFor()
        console.log('PASS browser reconnects after reload with primary offline')
        await peer.evaluate(() => gnode.call('prefs', { webMembers: false }))
        await waitNet(web, 'absent')
        await peer.evaluate(() => gnode.call('prefs', { webMembers: true }))
        await waitNet(web, 'volunteer')
        console.log('PASS member host web access opt-out and reconnection')
        app = await launch(dir)
        const returned = await app.firstWindow()
        await waitNet(peer, 'primary')
        await waitNet(web, 'primary')
        await returned
          .getByText('Web on a member host', { exact: true })
          .waitFor()
        assert.equal(
          await web.getByText('Reply during outage', { exact: true }).count(),
          1,
        )
        await returned
          .getByText('First join without the primary', { exact: true })
          .waitFor()
        console.log('PASS primary return and deduplicated web history')
        await peer.evaluate(async () =>
          gnode.call('volunteer', {
            key: (await gnode.call('state')).networks[0].key,
            on: false,
          }),
        )
        await waitNet(web, 'withdrawn')
        await volunteer.close()
        volunteer = null
      } catch (err) {
        console.error(err.message.slice(0, 300))
        console.error(
          'Mesh',
          await web
            .evaluate(async () => {
              const n = (await gnode.call('state')).networks[0]
              return [
                n?.pool?.mesh?.use,
                !!n?.pool?.mesh?.via,
                n?.pool?.mesh?.received,
                n?.meta?.sharing?.hosts?.[0]?.webFeed,
              ]
            })
            .catch(() => []),
        )
        console.error(
          'packets',
          packets.size,
          'answers',
          [...packets.values()].filter((x) => x.answer).length,
        )
        console.error('polls', polls, err.message.slice(0, 130))
        throw Error('Standalone member test failed')
      }
    }
  } finally {
    await browser?.close()
    await volunteer?.close()
    await app?.close()
    server.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
