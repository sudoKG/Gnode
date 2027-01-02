const { _electron: electron } = require('playwright')
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
fs.mkdirSync('test-output', { recursive: true })
const root = fs.mkdtempSync(path.resolve('test-output/run-'))
const apps = [],
  errors = []
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => btn(p, name).last().click()
// This Playwright version treats the Promise returned by an async
// waitForFunction predicate as truthy. Await each IPC result in Node.
async function waitForIPC(page, predicate, key) {
  const deadline = Date.now() + 35000
  do {
    if (await page.evaluate(predicate, key)) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  } while (Date.now() < deadline)
  throw Error(
    'Timed out waiting for the desktop account state: ' + predicate.name,
  )
}
async function launch(user) {
  const dir = path.join(root, user)
  fs.mkdirSync(dir, { recursive: true })
  const app = await electron.launch({
    ...(process.env.GNODE_PACKAGE
      ? { executablePath: path.resolve(process.env.GNODE_PACKAGE) }
      : {}),
    args: [
      ...(process.env.GNODE_PACKAGE ? ['--user-data-dir=' + dir] : ['.']),
      '--use-fake-device-for-media-stream',
      ...(process.env.GNODE_DISC
        ? [
            '--allow-loopback-in-peer-connection',
            '--disable-features=WebRtcHideLocalIpsWithMdns',
          ]
        : []),
      '--mute-audio',
      '--disable-backgrounding-occluded-windows',
    ],
    env: { ...process.env, GNODE_TEST_DIR: dir },
    timeout: 20000,
  })
  apps.push(app)
  app.process().stderr.on('data', (b) => {
    if (/error|exception/i.test(b.toString()))
      console.log(b.toString().slice(0, 500))
  })
  const p = await app.firstWindow({ timeout: 14000 })
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  return p
}
async function audit(p, label) {
  const result = await p.evaluate(
    async (src) => {
      if (!window.axe) (0, eval)(src)
      const out = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
      return out.violations.map((v) => [
        v.id,
        v.nodes.map((n) => n.target.join(' ')),
      ])
    },
    fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'),
  )
  console.log('Accessibility', label, JSON.stringify(result).slice(0, 600))
  assert.deepEqual(result, [])
}
async function setup(user) {
  const p = await launch(user)
  await p.getByLabel('Display name').fill(user)
  if (user === 'River') await audit(p, 'identity')
  await p.screenshot({ path: 'test-output/welcome.png' })
  await click(p, 'Create identity')
  return p
}
async function send(p, text) {
  const input = p.getByLabel('Message', { exact: true })
  await input.fill(text)
  await input.press('Enter')
}
async function checkWindowTheme(page) {
  if (process.platform !== 'win32') return
  for (const theme of ['light', 'contrast', 'dark']) {
    await click(page, 'Settings')
    await click(page, 'Appearance')
    await page
      .getByRole('combobox', { name: 'Theme', exact: true })
      .selectOption(theme)
    await click(page, 'Save changes')
    await page.locator('.shell.' + theme).waitFor()
    const bar = await page.evaluate(() => {
      const title = document.querySelector('.windowTitle')
      const rect = navigator.windowControlsOverlay.getTitlebarAreaRect()
      const box = document.querySelector('.workspace').getBoundingClientRect()
      return {
        draggable: getComputedStyle(title).appRegion === 'drag',
        matches:
          getComputedStyle(title).backgroundColor ===
          getComputedStyle(document.querySelector('.side')).backgroundColor,
        fits:
          rect.height > 0 &&
          title.offsetWidth === rect.width &&
          box.top === rect.bottom &&
          box.bottom === innerHeight,
      }
    })
    assert.deepEqual(bar, { draggable: true, matches: true, fits: true })
  }
  console.log('PASS Windows title bar colors, drag region and layout')
}
async function test() {
  const a = await setup('River')
  await click(a, 'Account & recovery')
  await a.getByRole('button', { name: /Set up recovery phrase/ }).click()
  await a.getByLabel('Phrase password').fill('disposable-pass')
  await a.getByLabel('Confirm password').fill('disposable-pass')
  await click(a, 'Reveal 24 words')
  await a.locator('.rcWords').waitFor()
  const words = await a
    .locator('.rcWords li')
    .evaluateAll((els) => els.map((x) => x.lastChild.textContent))
  assert.equal(words.length, 24)
  await click(a, 'I’ve written them down')
  for (const i of [4, 13, 22])
    await a.getByLabel('Word ' + i, { exact: true }).fill(words[i - 1])
  await click(a, 'Confirm words')
  await a.getByText(/Confirmed on this device/).waitFor()
  await click(a, 'Close')
  console.log('PASS existing desktop account phrase setup and confirmation')
  await click(a, 'Create Network')
  await a.getByLabel('Network name').fill('Night Shift')
  await click(a, 'Create Network')
  await checkWindowTheme(a)
  await click(a, 'Settings')
  if (process.platform === 'win32')
    assert(!(await a.getByLabel('Show detected games on this PC').isChecked()))
  await click(a, '🎮 Playing')
  await a.getByLabel('Game title').fill('Space Quest')
  await click(a, 'Save changes')
  await waitForIPC(
    a,
    async () =>
      (await gnode.call('state')).profile.status === '🎮 Playing Space Quest',
  )
  await click(a, 'Settings')
  assert.equal(await a.getByLabel('Game title').inputValue(), 'Space Quest')
  await a.locator('.gnGameModes').getByText('Status', { exact: true }).click()
  console.log('PASS game status editor, persistence and opt-in default')
  await a
    .getByText('Gnode ' + require('../package.json').version, { exact: true })
    .waitFor()
  await click(a, 'Notifications')
  assert.equal(
    await a.getByLabel('Default for Networks').inputValue(),
    'mentions',
  )
  await click(a, 'Save changes')
  await a
    .locator('button.network[title="Night Shift"]')
    .click({ button: 'right' })
  await a.locator('.ntMenu button').first().click()
  await a
    .locator('button.network[title="Night Shift"]')
    .click({ button: 'right' })
  await click(a, 'Unmute notifications')
  console.log(
    'PASS desktop version, notification defaults and Network mute menu',
  )
  await require('./formatting.cjs')(a)
  const emojiInput = a.getByLabel('Message', { exact: true })
  await emojiInput.fill('Hello world')
  await emojiInput.evaluate((el) => el.setSelectionRange(6, 6))
  await click(a, 'Emoji')
  await click(a, 'Medium skin tone')
  await a.getByLabel('Search emoji').fill('thumbsup')
  await click(a, 'Thumbs Up')
  assert.equal(await emojiInput.inputValue(), 'Hello \u{1f44d}\u{1f3fd}world')
  await click(a, 'Emoji')
  assert.equal(await a.locator('.emojiGrid button').count(), 1)
  await click(a, 'Animals & nature')
  await click(a, 'Otter')
  assert.equal(
    await emojiInput.inputValue(),
    'Hello \u{1f44d}\u{1f3fd}\u{1f9a6}world',
  )
  await emojiInput.fill('')
  console.log(
    'PASS desktop emoji search, skin tone, recent choices, categories and cursor insertion',
  )
  const { bytes, response } = await require('./gif-fixture.cjs')()
  await apps[0].evaluate(
    (_, { image, body }) => {
      const original = global.fetch
      global.fetch = (url, options) => {
        if (url === 'https://media.gifsnap.com/gifs/test-1.gif')
          return Promise.resolve(new Response(Buffer.from(image, 'base64')))
        if (String(url).startsWith('https://gifsnap.com/api/'))
          return Promise.resolve(new Response(body))
        return original(url, options)
      }
    },
    { image: bytes.toString('base64'), body: response('hello') },
  )
  await click(a, 'Search GIFs')
  await a.locator('.gifPreview img').waitFor()
  await click(a, 'Attach Gnode hello')
  await a.getByAltText('Selected GIF').waitFor()
  await click(a, 'Cancel')
  await a.getByAltText('Selected GIF').waitFor({ state: 'detached' })
  console.log('PASS Windows GIF picker preview, selection and removal')
  await click(a, 'Discover public Networks')
  await a.locator('.disCard').getByText('Gnode Community').waitFor()
  await a.screenshot({ path: 'test-output/public.png' })
  await click(a, 'Close')
  await click(a, 'Invite people')
  await click(a, 'Generate invite')
  const link = await a.getByLabel('Invite link', { exact: true }).inputValue()
  await click(a, 'Close')
  const b = await setup('Sky')
  await click(b, 'Join with an invite')
  await b.getByLabel('Invite link').fill(link)
  await click(b, 'Join Network')
  await b.getByText('Welcome to #general').waitFor()
  await a.locator('.joinNotice').getByText('Sky', { exact: true }).waitFor()
  await click(a, 'Say hi')
  assert.equal(await a.locator('.joinChoices button').count(), 3)
  await click(a, 'Send Kitten welcome GIF')
  await b
    .locator('article .md')
    .getByText('Welcome, Sky!', { exact: true })
    .waitFor()
  await b.waitForFunction(() =>
    Array.from(document.querySelectorAll('article img')).some(
      (img) =>
        img.src.startsWith('data:image/gif;') && img.naturalWidth === 192,
    ),
  )
  console.log(
    'PASS default join notification and animated Kitten reply delivered to newcomer',
  )
  const memberAction = (p, name) =>
    p.getByRole('menuitem', { name, exact: true })
  const rightClickMember = (p, name, selector = '.members') =>
    p
      .locator(selector + ' .member')
      .filter({ hasText: name })
      .first()
      .click({ button: 'right' })
  assert.equal(
    await a
      .locator(
        'header [aria-label*="Favorite"], header [aria-label="Bookmarks"]',
      )
      .count(),
    0,
  )
  await rightClickMember(a, 'Sky')
  await memberAction(a, 'Kick').waitFor()
  await memberAction(a, 'Ban').click()
  await memberAction(a, 'Cancel').click()
  await memberAction(a, 'Send friend request').waitFor()
  await memberAction(a, 'Message').click()
  await click(a, 'Stay connected')
  const guide = (p) => p.getByRole('dialog', { name: 'Stay connected' })
  await guide(a).getByText('Direct DMs with Sky').waitFor()
  await click(guide(a), 'Send friend request')
  await guide(a)
    .getByText(/Friend request sent/)
    .waitFor()
  assert.equal(await btn(guide(a), 'Send friend request').count(), 0)
  await waitForIPC(b, async () =>
    (await gnode.call('state')).networks.some((n) => n.meta?.social?.length),
  )
  await rightClickMember(b, 'River')
  assert.equal(await memberAction(b, 'Ban').count(), 0)
  await memberAction(b, 'Accept friend request').waitFor()
  await memberAction(b, 'Message').click()
  await click(b, 'Stay connected')
  await click(guide(b), 'Accept friend request')
  await waitForIPC(a, async () =>
    (await gnode.call('state')).networks.some((n) =>
      n.meta?.social?.some((f) => f.accepted),
    ),
  )
  await btn(guide(a), 'Enable direct DMs').waitFor()
  assert(await btn(guide(a), 'Enable direct DMs').isDisabled())
  assert.equal(
    await a.evaluate(
      async () => (await gnode.call('state')).inbox.peers.length,
    ),
    0,
  )
  await guide(a)
    .getByLabel(/I trust this friend/)
    .check()
  await click(guide(a), 'Enable direct DMs')
  await btn(guide(b), 'Accept direct DMs').waitFor()
  await guide(b)
    .getByLabel(/I trust this friend/)
    .check()
  await click(guide(b), 'Accept direct DMs')
  for (const p of [a, b]) {
    await btn(guide(p), 'Use Direct').waitFor()
    assert.equal(await p.locator('.dmWarning').count(), 0)
    await click(guide(p), 'Use Direct')
    await p
      .locator('.dmPaths button[aria-pressed="true"]')
      .filter({ hasText: /^Direct/ })
      .waitFor()
    await p.locator('.dmPaths').getByText('Night Shift').click()
    await click(p, 'Manage trust')
    await click(p, 'Pause Direct')
    await p.locator('.dmPaths').getByText('Direct · Paused').waitFor()
    await click(p, 'Review trust')
    await click(p, 'Trust and enable Direct')
    await btn(p, 'Manage trust').waitFor()
    await p.locator('button.network[title="Night Shift"]').click()
  }
  console.log(
    'PASS Stay connected sends and accepts friend requests and updates both dialogs',
  )
  await rightClickMember(a, 'Sky')
  await memberAction(a, 'Remove friend').waitFor()
  const skyActions = await a.getByRole('menuitem').allTextContents()
  await a.keyboard.press('Escape')
  await a.locator('dialog.memberActions').waitFor({ state: 'detached' })
  console.log(
    'PASS private member actions, friend requests, moderation visibility and ban cancellation',
  )
  await click(a, 'Manage Network folders')
  const folderPanel = a.getByRole('dialog', { name: 'Network folders' })
  await folderPanel.getByLabel('Folder name').fill('Favorites lab')
  await click(folderPanel, 'Mint')
  await folderPanel.getByRole('checkbox').first().check()
  await click(folderPanel, 'Save folder')
  await click(a, 'Favorites lab')
  await a.locator('.ctFolder[aria-expanded=false]').waitFor()
  await a.locator('.ctFolder').click({ button: 'right' })
  assert.equal(
    await folderPanel
      .getByRole('button', { name: 'Mint' })
      .getAttribute('aria-pressed'),
    'true',
  )
  assert.equal(
    await folderPanel.getByLabel('Folder name').inputValue(),
    'Favorites lab',
  )
  await click(folderPanel, 'Remove folder and keep Networks')
  await a.locator('.ctFolder').waitFor({ state: 'detached' })
  await a.locator('.center header .ctPrivacy').click()
  await a
    .getByRole('dialog', { name: 'Connection privacy' })
    .getByLabel('Close')
    .click()
  await a.locator('.networkTitle').click()
  await click(a, 'Live map')
  await a.locator('.ctMetrics').waitFor()
  await click(a, 'Move primary')
  assert(await btn(a, 'Save transfer and stop hosting').isDisabled())
  await click(a, 'Moderation')
  await a.getByLabel('Blocked words or phrases').fill('test forbidden')
  await click(a, 'Save AutoMod')
  await a.getByText('Changes saved', { exact: true }).waitFor()
  await click(a, 'Live map')
  console.log(
    'PASS folders, route details, host usage, migration guard and AutoMod',
  )
  await a.locator('.mapPanel .mapNode').first().waitFor()
  await click(a, 'My profile')
  await a.locator('.swatch[data-theme=tide]').click()
  await a.getByLabel('Tagline').fill('Fresh water')
  await a.getByLabel('Pronouns').fill('she/her')
  await a.getByLabel('About me').fill('Local Network profile')
  await a.getByLabel('Interests', { exact: true }).fill('Sailing, Music')
  await a.getByLabel('Website', { exact: true }).fill('https://example.invalid')
  await a.locator('.gnPreview .gnDetails').getByText('Sailing').waitFor()
  await click(a, 'Save profile')
  await waitForIPC(
    a,
    async () =>
      (await gnode.call('state')).networks[0].meta.members[
        (await gnode.call('state')).me
      ].flair?.motto === 'Fresh water',
  )
  await click(a, 'Media library')
  const library = a.locator('.ml')
  await library
    .getByLabel('Upload emoji')
    .setInputFiles({ name: 'wave.gif', mimeType: 'image/gif', buffer: bytes })
  await library.getByLabel('Name', { exact: true }).fill('wavetest')
  await click(library, 'Add emoji')
  await library.locator('.mlItem').filter({ hasText: 'wavetest' }).waitFor()
  await click(library, 'Sounds')
  await library.getByLabel('Upload sound').setInputFiles({
    name: 'my-clip.wav',
    mimeType: 'audio/wav',
    buffer: fs.readFileSync('assets/board/toot.wav'),
  })
  await library.getByLabel('Start', { exact: true }).fill('0.15')
  await library.getByLabel('Length', { exact: true }).fill('0.6')
  await library.getByLabel('Gain', { exact: true }).fill('75')
  await click(library, 'Preview sound')
  await click(library, 'Add sound')
  await click(library, 'Rename my-clip')
  await library.getByLabel('New name').fill('wavetest')
  assert(await btn(library, 'Save').isDisabled())
  await library.getByLabel('New name').fill('toot-test')
  await click(library, 'Save')
  await click(library, 'Edit sound toot-test')
  await library.getByLabel('Length', { exact: true }).fill('0.2')
  await click(library, 'Save sound')
  await click(library, 'Preview toot-test')
  await click(library, 'Remove toot-test')
  await click(library, 'Cancel')
  await click(library, 'Remove toot-test')
  await click(library, 'Remove')
  await library.getByText('No custom sounds yet.').waitFor()
  console.log(
    'PASS Network media library trim, preview, share, rename and removal',
  )
  await click(a, 'Onboarding')
  await a.getByLabel('Community rules').fill('Be kind')
  await click(a, 'Save onboarding')
  await b.locator('.guideCard').getByText('Be kind').waitFor()
  await click(b, 'Accept rules')
  await b.locator('.guideCard').waitFor({ state: 'detached' })
  await click(b, 'Emoji')
  await b
    .locator('.networkExpressions button[title="emoji · wavetest"]')
    .click()
  await b.getByLabel('Message', { exact: true }).press('Enter')
  await a
    .locator('img.customExpression.emoji[alt=":wavetest:"]')
    .first()
    .waitFor({ state: 'attached' })
  const emojiMessage = b
    .locator('article')
    .filter({ has: b.locator('img.customExpression.emoji[alt=":wavetest:"]') })
    .last()
  await emojiMessage.hover()
  await click(emojiMessage.locator('.tools'), 'React')
  await b
    .locator('.networkExpressions button[title="emoji · wavetest"]')
    .click()
  await a
    .locator('img.reactionGlyph[alt=":wavetest:"]')
    .first()
    .waitFor({ state: 'attached' })
  await a.getByLabel('Community rules').fill('')
  await click(a, 'Save onboarding')
  await a.locator('.guideCard').waitFor({ state: 'detached' })
  console.log('PASS rule acceptance and Network emoji upload, send and receive')
  await click(a, 'Overview')
  console.log(
    'PASS desktop health map, Network profile, media library and onboarding',
  )
  const joinSwitch = a.getByRole('switch', { name: 'Join notifications' })
  assert(await joinSwitch.isChecked())
  await joinSwitch.click()
  assert.equal(await a.locator('.nsWelcome select').count(), 0)
  await joinSwitch.click()
  assert.equal(
    await a.locator('.nsWelcome select option:checked').textContent(),
    '#general',
  )
  await a.locator('.photoPicker input').setInputFiles('dist/icon.png')
  await a.locator('.photoPicker img').waitFor()
  await a.screenshot({ path: 'test-output/overview.png' })
  await click(a, 'Save changes')
  await b.locator('.networkTitle img').waitFor()
  await b.locator('.networkTitle').click()
  await b.locator('dialog .netIcon img').first().waitFor()
  assert.equal(await b.locator('.photoPicker').count(), 0)
  await click(b, 'Close')
  await a.locator('.networkTitle').click()
  await click(a, 'Remove')
  await click(a, 'Save changes')
  await b.locator('.networkTitle img').waitFor({ state: 'detached' })
  console.log('PASS Network photo upload, member view and removal')
  await send(a, 'Hello from River')
  await b.getByText('Hello from River').waitFor()
  await a.locator('.networkTitle').click()
  await click(a, 'Members')
  await a.locator('.nsPerson').filter({ hasText: 'Sky' }).click()
  await a.screenshot({ path: 'test-output/members.png' })
  await click(a, 'Bans')
  await a.getByText(/No accounts are banned/).waitFor()
  await click(a, 'Invites')
  await click(a, 'Audit log')
  await a.screenshot({ path: 'test-output/audit.png' })
  await click(a, 'Roles')
  await click(a, 'Create role')
  await a.getByLabel('Role name').fill('Violet')
  await a.getByLabel('Color', { exact: true }).fill('#9955cc')
  await click(a, 'Create role')
  await a.locator('.nsList').getByText('Violet').waitFor()
  await click(a, 'Close')
  await a.locator('article .by button').first().click()
  await click(a, 'Edit roles')
  await click(a, 'Violet')
  await click(a, 'Save roles')
  await a.locator('.mrBadge').filter({ hasText: 'Violet' }).waitFor()
  await click(a, 'Close')
  for (const p of [a, b]) {
    await p.waitForFunction(
      () =>
        document.querySelector('article .by button')?.style.color ===
        'rgb(153, 85, 204)',
    )
  }
  await send(a, 'Owner still posting')
  await b.getByText('Owner still posting').waitFor()
  await b.getByText('Owner still posting').click({ button: 'right' })
  await click(b, 'Report message')
  const report = b.getByRole('dialog', { name: 'Report message' })
  await report.getByLabel('Reason').click()
  await report.getByLabel('Reason').fill('Lab review request')
  await click(report, 'Send report')
  await report.waitFor({ state: 'detached' })
  await a.locator('.networkTitle').click()
  await click(a, 'Moderation')
  await a.getByText('Lab review request', { exact: true }).waitFor()
  await click(a, 'Resolve report')
  await a.getByText('No open reports').waitFor()
  await click(a, 'Close')
  console.log('PASS encrypted report from member to owner and resolution')
  await a.evaluate(() =>
    gnode.call('prefs', {
      missed: [
        {
          id: 'lab-call',
          name: 'Guest caller',
          kind: 'Missed call',
          network: 'Studio',
          time: Date.now(),
        },
      ],
    }),
  )
  await click(a, 'Activity inbox')
  const activity = a.getByRole('dialog', { name: 'Activity inbox' })
  for (const section of ['Messages', 'Calls', 'Requests', 'Events', 'All']) {
    await click(activity, section)
    assert.equal(
      await btn(activity, section).getAttribute('aria-pressed'),
      'true',
    )
  }
  await click(activity, 'Calls')
  await activity.getByText('Guest caller').waitFor()
  await click(activity, 'Messages')
  assert.equal(await activity.getByText('Guest caller').count(), 0)
  await activity.getByText('Mute this conversation').click()
  await click(activity, 'Clear call history')
  await activity.getByText('Clear call history').waitFor({ state: 'detached' })
  console.log('PASS inbox filters, missed call and history settings')
  await click(activity, '15 min')
  await activity.getByText(/Muted until/).waitFor()
  await click(activity, 'Resume')
  await activity.getByText('No timer').waitFor()
  await click(activity, 'Close')
  await a.locator('[title="Formatting, attachments & expiration"]').click()
  await a.locator('.gnExtras input[type=file]').setInputFiles([
    {
      name: 'first.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('First payload'),
    },
    {
      name: 'second.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Second payload'),
    },
  ])
  await a
    .locator('.gnExtras .gnPart')
    .last()
    .getByRole('button', { name: '↑' })
    .click()
  assert.match(
    await a.locator('.gnExtras .gnPart').first().innerText(),
    /second.txt/,
  )
  await a
    .getByLabel('Message', { exact: true })
    .fill('Two encrypted attachments')
  await a.getByLabel('Message', { exact: true }).press('Enter')
  await b.locator('article .gnPart').filter({ hasText: 'first.txt' }).waitFor()
  await b.locator('article .gnPart').filter({ hasText: 'second.txt' }).waitFor()
  console.log(
    'PASS activity mute timer, attachment order and two encrypted transfers',
  )
  assert.equal(
    await b
      .locator('article .by button')
      .last()
      .evaluate((el) => getComputedStyle(el).color),
    'rgb(153, 85, 204)',
  )
  await a.locator('.networkTitle').click()
  await click(a, 'Roles')
  await require('./role-editor.cjs')(a, 'desktop')
  await b.waitForFunction(
    () =>
      document.querySelector('article .by button')?.style.color ===
      'rgb(67, 217, 170)',
  )
  await b.locator('article .by button').first().click()
  await b.locator('.mrBadge').nth(1).waitFor()
  assert.deepEqual(await b.locator('.mrBadge').allTextContents(), [
    'Designer',
    'Studio',
  ])
  assert.equal(await btn(b, 'Edit roles').count(), 0)
  await b.screenshot({ path: 'test-output/desktop-role-profile.png' })
  await b.getByText('Verify identity', { exact: true }).click()
  const verification = b.locator('dialog[open] .ctVerify')
  await verification.getByAltText('Both public account IDs').waitFor()
  const code = await verification.locator('code').textContent()
  await verification.getByLabel('Verification code').fill('wrong')
  await verification.getByText(/Different IDs/).waitFor()
  await verification.getByLabel('Verification code').fill(code)
  await verification.getByText('Account IDs match').waitFor()
  await click(b, 'Scan verification QR')
  await click(b.locator('dialog[open]'), 'Close scanner')
  console.log(
    'PASS identity comparison, mismatch warning and in-dialog QR scanner',
  )
  await click(b, 'Close')
  await click(a, 'Edit roles')
  await click(a, 'Studio')
  await click(a, 'Designer')
  await a.locator('.mrFields select').selectOption('member')
  await click(a, 'Save roles')
  await a.locator('.mrBadge').filter({ hasText: 'Member' }).waitFor()
  await click(a, 'Close')
  await b.waitForFunction(
    () => document.querySelector('article .by button')?.style.color === '',
  )
  console.log(
    'PASS owner role selection, live chat colors and clearing a role on both clients',
  )
  await send(b, 'Hi **River**!')
  await a.getByText('Hi River!').waitFor()
  // Capture writes inside the disposable app without replacing the user's clipboard.
  await apps[0].evaluate(({ clipboard }) => {
    globalThis.copies = []
    clipboard.writeText = (text) => globalThis.copies.push(text)
  })
  const received = a.locator('article').filter({ hasText: 'Hi River!' })
  for (const target of ['.by button', '.portrait .avatar']) {
    await received.locator(target).click({ button: 'right' })
    await memberAction(a, 'Message').waitFor()
    assert.deepEqual(
      await a.getByRole('menuitem').allTextContents(),
      skyActions,
    )
    assert.equal(await a.locator('article .options').count(), 0)
    await a.keyboard.press('Escape')
    await a.locator('dialog.memberActions').waitFor({ state: 'detached' })
  }
  console.log('PASS chat name and avatar match the sidebar member menu')
  await received.locator('.md').click({ button: 'right' })
  await click(received.locator('.options'), 'Copy text')
  await received.locator('.options').waitFor({ state: 'detached' })
  await received.hover()
  await click(received.locator('.tools'), 'Copy text')
  await a.getByText('Copied to clipboard').first().waitFor()
  assert.deepEqual(await apps[0].evaluate(() => globalThis.copies), [
    'Hi **River**!',
    'Hi **River**!',
  ])
  console.log('PASS right-click and hover copy preserve the original Markdown')
  const composer = b.getByLabel('Message', { exact: true })
  const menu = b.getByRole('listbox', { name: 'Mentions' })
  await composer.fill('See #gen')
  await b.locator('.tagMenu [role=option]').first().click()
  await composer.press('Enter')
  await b
    .getByRole('button', { name: '#general', exact: true })
    .filter({ hasText: '#general' })
    .last()
    .waitFor()
  await a.locator('.tagLink').filter({ hasText: '#general' }).last().click()
  console.log('PASS channel mention autocomplete, delivery and navigation')
  await composer.fill('user@example')
  assert.equal(await menu.count(), 0)
  await composer.fill('Hello @')
  await menu.waitFor()
  assert.equal(await menu.locator('.tagGroup').count(), 0)
  await composer.press('ArrowDown')
  assert.match(await menu.locator('[aria-selected=true]').innerText(), /Sky/)
  await composer.press('Escape')
  assert.equal(await menu.count(), 0)
  await composer.fill('**Hello** @')
  await menu.waitFor()
  await b.screenshot({ path: 'test-output/desktop-mention-picker.png' })
  await composer.pressSequentially('rI')
  assert.equal(await menu.getByRole('option').count(), 1)
  await composer.press('Enter')
  assert.equal(await composer.inputValue(), '**Hello** @River ')
  await composer.pressSequentially('and @s')
  await composer.press('Tab')
  assert.equal(await composer.inputValue(), '**Hello** @River and @Sky ')
  await composer.press('Enter')
  const tagged = a
    .locator('article[data-mentioned="true"]')
    .filter({ hasText: '@River' })
  await tagged.locator('.tagLink[data-self=true]').waitFor()
  assert.deepEqual(await tagged.locator('.tagLink').allTextContents(), [
    '@River',
    '@Sky',
  ])
  assert.equal(await tagged.locator('strong').innerText(), 'Hello')
  await a.screenshot({ path: 'test-output/desktop-mention-received.png' })
  await tagged.getByRole('button', { name: '@Sky' }).click()
  await a.getByText('Member profile', { exact: true }).waitFor()
  await click(a, 'Close')
  console.log(
    'PASS mention search, keyboard navigation, multiple tags, highlighting and profile links',
  )
  const ownerInput = a.getByLabel('Message', { exact: true })
  const ownerMenu = a.getByRole('listbox', { name: 'Mentions' })
  await ownerInput.fill('Update for @s')
  await ownerMenu.getByText('@Studio').waitFor()
  assert.match(
    await ownerMenu.locator('[aria-selected=true]').innerText(),
    /Sky/,
  )
  await ownerInput.fill('Update for @')
  await ownerMenu.getByText('@Designer').waitFor()
  await a.screenshot({ path: 'test-output/desktop-group-picker.png' })
  await ownerInput.pressSequentially('des')
  await ownerInput.press('Enter')
  await ownerInput.pressSequentially('@he')
  await ownerInput.press('Tab')
  await ownerInput.pressSequentially('and @everyone')
  await ownerInput.press('Enter')
  await ownerInput.press('Enter')
  const groupPost = b
    .locator('article[data-mentioned=true]')
    .filter({ hasText: 'Update for' })
  await groupPost.locator('.tagAudience').last().waitFor()
  assert.deepEqual(await groupPost.locator('.tagAudience').allTextContents(), [
    '@Designer',
    '@here',
    '@everyone',
  ])
  assert.deepEqual(
    await groupPost.locator('.tagAudience[data-self=true]').allTextContents(),
    ['@here', '@everyone'],
  )
  await b.screenshot({ path: 'test-output/desktop-group-received.png' })
  console.log(
    'PASS role, online and channel-wide mentions across desktop clients',
  )
  await a.locator('input[type=file]').setInputFiles({
    name: 'proof.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('verified'),
  })
  await click(a, 'Send')
  await b.getByText('proof.txt').waitFor()
  await click(a, 'Voice message')
  await a.locator('button.active[aria-label="Voice message"]').waitFor()
  await a.waitForTimeout(700)
  await click(a, 'Voice message')
  await a.getByText('Voice message', { exact: true }).waitFor()
  await click(a, 'Send')
  const recording = b.locator('article audio[controls]').first()
  await recording.waitFor()
  await recording.evaluate(async (player) => {
    player.muted = true
    await player.play()
  })
  assert.equal(await b.getByText('Voice message.webm').count(), 0)
  await recording
    .locator('..')
    .click({ button: 'right', position: { x: 3, y: 3 } })
  await btn(b, 'Download recording').waitFor()
  await b.screenshot({ path: 'test-output/desktop-recording.png' })
  console.log('PASS desktop voice playback, hidden filename and menu download')
  await send(a, 'Before editing')
  await b.getByText('Before editing').waitFor()
  const bottom = a.getByLabel('Message', { exact: true })
  await bottom.fill('Unsent draft')
  const startEdit = async () => {
    await a
      .getByText('Before editing', { exact: true })
      .click({ button: 'right' })
    await click(a, 'Edit message')
  }
  const inline = a.locator('article .inlineEdit textarea')
  await startEdit()
  await inline.fill('Canceled')
  await inline.press('Escape')
  assert.equal(await bottom.inputValue(), 'Unsent draft')
  await startEdit()
  await inline.fill('After editing')
  await a.screenshot({ path: 'test-output/desktop-inline.png' })
  await inline.press('Enter')
  await b.getByText('After editing').waitFor()
  assert.equal(await bottom.inputValue(), 'Unsent draft')
  await bottom.fill('')
  console.log(
    'PASS desktop inline cancel, save, delivery and draft preservation',
  )
  await click(a, 'Search GIFs')
  await click(a, 'Attach Gnode hello')
  await click(a, 'Send')
  const image = b.getByAltText('Gnode hello.gif')
  await image.waitFor()
  assert.equal(await b.getByText('Gnode hello.gif', { exact: true }).count(), 0)
  await apps[1].evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      globalThis.browserLink = url
    }
  })
  await image.click({ button: 'right' })
  await click(b, 'Open in browser')
  const url = await apps[1].evaluate(() => globalThis.browserLink)
  assert.match(url, /^http:\/\/127\.0\.0\.1:/)
  assert.ok(Buffer.from(await (await fetch(url)).arrayBuffer()).equals(bytes))
  await image.click()
  await btn(b, 'Download image').waitFor()
  await click(b, 'Zoom in')
  await b.getByText('140%').waitFor()
  await click(b, 'Actual size')
  await b.getByText('100%', { exact: true }).waitFor()
  await click(b, 'Close')
  const wide = await a.screenshot({
    clip: { x: 0, y: 65, width: 1180, height: 145 },
  })
  await a
    .locator('input[type=file]')
    .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: wide })
  await click(a, 'Send')
  await b.getByAltText('wide.png').click()
  const stage = b.locator('.imageStage img')
  await b.waitForFunction(
    () =>
      document.querySelector('.imageStage img')?.getBoundingClientRect().width >
      1000,
  )
  await b.screenshot({ path: 'test-output/wide-viewer.png' })
  await click(b, 'Zoom in')
  const initial = await stage.boundingBox()
  await b.mouse.move(570, 390)
  await b.mouse.down()
  await b.mouse.move(370, 390, { steps: 4 })
  await b.mouse.up()
  assert.ok((await stage.boundingBox()).x < initial.x)
  await click(b, 'Fit image')
  await b.keyboard.press('Escape')
  await stage.waitFor({ state: 'detached' })
  console.log('PASS large image viewer, zoom, pan and browser action')
  await require('./poll-ui.cjs')(a, 'desktop')
  await b.locator('.pollOption').first().click()
  await a.getByText('1 · 100%', { exact: true }).waitFor()
  await b.locator('.pollOption').last().click()
  await a.locator('.pollOption').last().getByText('1 · 100%').waitFor()
  await a.screenshot({ path: 'test-output/chat.png' })
  await audit(a, 'chat')
  console.log('PASS identities, create, invite, join, chat and attachment')
  await click(a, 'Add channel to Text channels')
  await a.getByLabel('Channel name').fill('studio')
  await a.getByLabel('Welcome message').fill('Welcome to the studio!')
  await click(a, 'Create channel')
  await a
    .locator('.channelWelcome')
    .getByText('Welcome to the studio!')
    .waitFor()
  await b.getByText('studio', { exact: true }).waitFor()
  await click(a, 'Edit studio')
  await a.getByLabel('Channel name').fill('workshop')
  await click(a, 'Save channel')
  await b.getByText('workshop', { exact: true }).waitFor()
  const drag = async (source, target) => {
    const box = await target.boundingBox()
    await source.hover()
    await a.mouse.down()
    await a.mouse.move(box.x + box.width / 2, box.y + box.height - 4, {
      steps: 10,
    })
    await a.mouse.up()
  }
  await drag(btn(a, 'workshop'), btn(a, 'Lounge'))
  await b.waitForFunction(() =>
    document
      .querySelectorAll('.channel .room')[2]
      ?.textContent.includes('workshop'),
  )
  await click(a, 'Edit workshop')
  await click(a, 'Delete')
  await click(a, 'Confirm')
  await b.getByText('workshop', { exact: true }).waitFor({ state: 'hidden' })
  console.log('PASS channel creation, rename and delete')
  // Confirm actual WAV playback inside the guest, including the selected
  // volume for self versus peers. Only observe the two short call clips.
  for (const page of [a, b])
    await page.evaluate(() => {
      window.voiceSounds = []
      window.callChecks = { raw: 0, tunnel: 0, local: [], state: [] }
      gnode.on('signal', ({ data }) => {
        if (data.localTunnel) window.callChecks.tunnel++
        else if (
          data.value?.ice ||
          /^a=candidate:/im.test(data.value?.sdp?.sdp || '')
        )
          window.callChecks.raw++
      })
      const NativeRTC = window.RTCPeerConnection
      window.RTCPeerConnection = class extends NativeRTC {
        constructor(options) {
          super(options)
          this.addEventListener('icecandidate', ({ candidate }) => {
            if (candidate)
              window.callChecks.local.push(
                candidate.type +
                  ':' +
                  (candidate.address === '127.0.0.1' ? 'loopback' : 'external'),
              )
          })
          this.addEventListener('iceconnectionstatechange', () =>
            window.callChecks.state.push(this.iceConnectionState),
          )
        }
      }
      const play = HTMLAudioElement.prototype.play
      HTMLAudioElement.prototype.play = function () {
        if (this.src.startsWith('data:audio/')) {
          this.addEventListener(
            'playing',
            () => {
              const ms = Math.round(this.duration * 1000)
              const cue = ms === 380 ? 'join' : ms === 312 ? 'leave' : null
              if (cue)
                window.voiceSounds.push([
                  cue,
                  Math.round(this.volume * 100) / 100,
                ])
            },
            { once: true },
          )
          this.addEventListener(
            'error',
            () => {
              window.voiceSounds.push(['error', this.error?.message])
            },
            { once: true },
          )
        }
        return play.call(this)
      }
    })
  const waitForSounds = async (page, count) => {
    await page.waitForFunction((n) => window.voiceSounds.length >= n, count)
    const sounds = await page.evaluate(() => window.voiceSounds)
    assert.equal(sounds.find(([name]) => name === 'error')?.[1], undefined)
  }
  await click(a, 'Lounge')
  await waitForSounds(a, 1)
  assert.deepEqual(await b.evaluate(() => window.voiceSounds), [])
  await click(b, 'Lounge')
  await waitForSounds(a, 2)
  await waitForSounds(b, 1)
  await Promise.all(
    [a, b].map((p) =>
      p.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('video')).some(
            (v) =>
              !v.muted && v.srcObject?.getAudioTracks().some((t) => !t.muted),
          ),
        null,
        { timeout: 14000 },
      ),
    ),
  )
  for (const page of [a, b]) {
    const checks = await page.evaluate(() => window.callChecks)
    assert.equal(checks.raw, 0)
    assert(checks.tunnel > 0)
  }
  console.log(
    'PASS remote live audio over the host tunnel without direct candidate exchange',
  )
  await b.evaluate(() => {
    const play = HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play = function () {
      if (this.volume === 0.55)
        window.receivedBoard = (window.receivedBoard || 0) + 1
      return play.call(this)
    }
  })
  await click(a, 'Soundboard and voice levels')
  const soundboard = a.getByRole('dialog', { name: 'Soundboard' })
  const previewOnly = soundboard.getByLabel('Preview only')
  await previewOnly.check()
  await click(soundboard, 'Boing')
  await a.waitForTimeout(300)
  assert.equal(await b.evaluate(() => !!window.receivedBoard), false)
  await previewOnly.uncheck()
  await click(soundboard, 'Mute sounds')
  assert(await btn(soundboard, 'Boing').isDisabled())
  await click(soundboard, 'Enable sounds')
  await soundboard.getByLabel('Soundboard volume').fill('37')
  assert.equal(await soundboard.locator('.sbPad').count(), 10)
  await btn(soundboard, 'Boing').evaluate((button) => {
    for (let i = 0; i < 6; i++) button.click()
  })
  await b.waitForFunction(() => window.receivedBoard >= 6)
  assert(await btn(soundboard, 'Boing').isEnabled())
  await click(soundboard, 'Voice levels')
  await soundboard.getByLabel('Volume for Sky').fill('0.65')
  await soundboard.getByText('65%', { exact: true }).waitFor()
  await soundboard.getByLabel('Volume for Sky').fill('1')
  await click(soundboard, 'Sounds')
  assert.equal(
    await soundboard.getByLabel('Soundboard volume').inputValue(),
    '37',
  )
  await a.keyboard.press('Escape')
  await soundboard.waitFor({ state: 'hidden' })
  console.log(
    'PASS soundboard private preview, levels, mute and six immediate remote plays',
  )
  await rightClickMember(a, 'Sky', '.sideBody')
  await memberAction(a, 'Message').waitFor()
  await memberAction(a, 'Timeout 10 min').waitFor()
  await a.keyboard.press('Escape')
  console.log('PASS voice participant context menu')
  await click(a, 'Camera')
  await click(b, 'Camera')
  await Promise.all(
    [a, b].map((p) =>
      p.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('video')).some(
            (v) => !v.muted && v.videoWidth > 0,
          ),
        null,
        { timeout: 14000 },
      ),
    ),
  )
  console.log('PASS bidirectional video frames')
  await click(a, 'Call tools')
  const mediaPanel = a.locator('.ctSheet')
  await click(mediaPanel, 'Connection')
  await mediaPanel.locator('.gnStats').first().waitFor({ timeout: 10000 })
  await click(mediaPanel, 'Close')
  const watchStream = require('./watch-stream.cjs')
  const moviePanel = await watchStream.share(a)
  const viewerPanel = await watchStream.join(b, true)
  await click(viewerPanel, 'Pause all')
  await moviePanel.getByRole('button', { name: 'Play together' }).waitFor()
  await viewerPanel.getByLabel('Seek together').fill('15')
  await watchStream.frame(b, true)
  const viewerId = await b.evaluate(async () => (await gnode.call('state')).me)
  const setViewerRole = async (limited) =>
    a.evaluate(
      async ({ limited, viewerId }) => {
        const n = (await gnode.call('state')).networks.find(
          (n) => n.meta?.members[viewerId],
        )
        const request = (op, args) =>
          gnode.call('request', { op, args, key: n.key })
        const role = limited
          ? await request('customRole', {
              name: 'Movie audience',
              color: '#aa4455',
              voice: true,
              post: true,
              watchPlayback: false,
            })
          : 'member'
        await request('role', { user: viewerId, roles: [role] })
      },
      { limited, viewerId },
    )
  await setViewerRole(true)
  await viewerPanel
    .getByRole('button', { name: 'Play together' })
    .waitFor({ state: 'detached' })
  assert(await viewerPanel.getByLabel('Seek together').isDisabled())
  await viewerPanel.getByLabel('Movie volume').fill('34')
  await b.waitForFunction(
    () => document.querySelector('.gnFilm video').volume === 0.34,
  )
  await click(viewerPanel, 'Mute movie')
  assert(await viewerPanel.locator('video').evaluate((el) => el.muted))
  await click(viewerPanel, 'Unmute movie')
  await setViewerRole(false)
  assert.equal(await viewerPanel.getByLabel('Movie volume').inputValue(), '34')
  await viewerPanel.getByLabel('Movie volume').fill('42')
  await b.waitForFunction(
    () => document.querySelector('.gnFilm video').volume === 0.42,
  )
  assert.equal(await moviePanel.getByLabel('Movie volume').inputValue(), '100')
  await click(viewerPanel, 'Play together')
  await moviePanel.getByRole('button', { name: 'Pause all' }).waitFor()
  await click(viewerPanel, 'Stop watching')
  await viewerPanel.getByRole('button', { name: 'Join stream' }).waitFor()
  assert.equal(await viewerPanel.getByLabel('Choose local video').count(), 0)
  await moviePanel.getByText('Waiting for viewers', { exact: true }).waitFor()
  await click(viewerPanel, 'Join stream')
  await watchStream.frame(b, true)
  await click(moviePanel, 'Stop sharing')
  await viewerPanel.waitFor({ state: 'detached' })
  if (process.env.GNODE_DISC) await watchStream.links(a, b)
  console.log(
    'PASS inline Watch Together, shared playback, live role changes, local volume and rejoin',
  )
  await click(a, 'Call tools')
  await click(mediaPanel, 'People')
  const mix = mediaPanel.locator('.gnPeerMix input').first()
  await mix.fill('0.4')
  await a.waitForFunction(() =>
    [...document.querySelectorAll('.tiles video')].some(
      (v) => !v.muted && v.volume === 0.4,
    ),
  )
  await click(mediaPanel, 'Camera')
  await mediaPanel.getByRole('button', { name: 'Blur', exact: true }).click()
  await a.waitForFunction(
    () =>
      document.querySelector('.gnMediaPreview')?.videoWidth > 0 &&
      document.querySelector('.gnMediaPreview').srcObject?.getVideoTracks()[0]
        .requestFrame !== undefined,
    null,
    { timeout: 18000 },
  )
  await mediaPanel.getByRole('button', { name: 'Aurora', exact: true }).click()
  await mediaPanel.locator('.gnMediaPreview').waitFor()
  await mediaPanel
    .locator('input[accept*=image]')
    .first()
    .setInputFiles('dist/icon.png')
  await a.waitForFunction(
    () =>
      document.querySelector('.gnScenes [aria-pressed=true]')?.textContent ===
        'Choose photo' &&
      document.querySelector('.gnMediaPreview')?.videoWidth > 0,
  )
  await mediaPanel
    .getByRole('button', { name: 'Original', exact: true })
    .click()
  await click(mediaPanel, 'Microphone')
  const isolation = mediaPanel.getByRole('checkbox', { name: /RNNoise/ })
  await isolation.click()
  await a.waitForFunction(
    () => document.querySelector('.ctSheet input[type=checkbox]')?.checked,
    null,
    { timeout: 10000 },
  )
  await isolation.click()
  await click(mediaPanel, 'Screen share')
  await mediaPanel.getByLabel('Share per viewer').selectOption('1500')
  await mediaPanel.getByLabel('Share frame rate').selectOption('15')
  await mediaPanel.getByLabel('Share resolution').selectOption('1280')
  await mediaPanel.getByRole('button', { name: 'Close', exact: true }).click()
  console.log(
    'PASS local background effects, RNNoise, participant mix and screen controls',
  )
  await a.evaluate(() => {
    const set = RTCRtpSender.prototype.setParameters
    RTCRtpSender.prototype.setParameters = async function (params) {
      const result = await set.call(this, params)
      if (params.encodings?.[0]?.maxFramerate === 15)
        window.appliedShare = this.getParameters().encodings[0]
      return result
    }
  })
  await click(a, 'Share screen')
  await a.waitForFunction(
    () =>
      document.querySelector('[aria-label="Share per viewer"]')?.value ===
      '1500',
  )
  const src = a
    .locator('.picks button')
    .filter({ hasText: /^gnode$/i })
    .first()
  await src.click()
  await b.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('video')).filter(
        (v) => !v.muted && v.videoWidth > 0,
      ).length >= 2,
    null,
    { timeout: 14000 },
  )
  await a.waitForFunction(async () => {
    const media = (await gnode.call('state')).prefs.callMedia
    return (
      media?.quality.kbps === 1500 && Object.values(media.levels).includes(0.4)
    )
  })
  await a.waitForFunction(
    () =>
      window.appliedShare?.maxBitrate === 1500000 &&
      window.appliedShare.maxFramerate === 15,
  )
  console.log('PASS receiving screen video and negotiated screen limits')
  await click(b, 'Disconnect')
  await waitForSounds(b, 2)
  await waitForSounds(a, 3)
  await click(a, 'Disconnect')
  await waitForSounds(a, 4)
  assert.deepEqual(await a.evaluate(() => window.voiceSounds), [
    ['join', 1],
    ['join', 0.72],
    ['leave', 0.72],
    ['leave', 1],
  ])
  assert.deepEqual(await b.evaluate(() => window.voiceSounds), [
    ['join', 1],
    ['leave', 1],
  ])
  console.log(
    'PASS actual voice join and leave WAV playback for local and remote members only',
  )
  await apps[1].close()
  const restart = await launch('Sky')
  await restart.getByText('Hello from River').waitFor()
  await restart.getByText('proof.txt').waitFor()
  console.log('PASS restart')
  await click(a, 'Direct messages')
  await click(a, 'New conversation')
  await a.locator('.dmChoices .dmItem').filter({ hasText: 'Sky' }).click()
  await click(a, 'Open conversation')
  await a.locator('.dmPaths').getByText('Direct · Offline').waitFor()
  assert.equal(await a.locator('.dmWarning').count(), 0)
  await send(a, 'Through Night Shift')
  await restart
    .getByRole('button', { name: 'River · 1 unread message' })
    .waitFor()
  await restart.screenshot({ path: 'test-output/desktop-unread.png' })
  await restart.locator('nav .unreadDM').click()
  await restart.locator('.dmList .dmItem').waitFor()
  await restart.locator('nav .unreadDM').first().waitFor({ state: 'detached' })
  await restart.getByText('Through Night Shift').waitFor()
  await a.locator('article').last().click({ button: 'right' })
  await click(a.locator('.options'), 'Copy text')
  await a.locator('.options').waitFor({ state: 'detached' })
  assert.equal(
    await apps[0].evaluate(() => globalThis.copies.at(-1)),
    'Through Night Shift',
  )
  await click(a, 'Stay connected')
  await guide(a).locator('summary').click()
  await click(a, 'Create a Network')
  assert.equal(
    await a.getByRole('combobox', { name: 'Hosting' }).inputValue(),
    'community',
  )
  await a.getByLabel('Network name').fill('Second Network')
  await click(a, 'Create Network')
  await a.locator('button.networkTitle').getByText('Second Network').waitFor()
  await click(a, 'Invite people')
  await click(a, 'Generate invite')
  const second = await a.getByLabel('Invite link', { exact: true }).inputValue()
  await click(a, 'Close')
  await click(restart, 'Add Network')
  await click(restart, 'Join with an invite')
  await restart.getByLabel('Invite link').fill(second)
  await click(restart, 'Join Network')
  await restart
    .locator('button.networkTitle')
    .getByText('Second Network')
    .waitFor()
  await restart.getByText('Welcome to #general').waitFor()
  for (const p of [a, restart]) {
    await click(p, 'Direct messages')
    await p.locator('.dmList .dmItem').click()
    await p.locator('.dmPaths').getByText('Second Network').waitFor()
    assert.equal(await p.locator('.dmWarning').count(), 0)
    await p.locator('.dmPaths').getByText('Second Network').click()
    await p
      .locator('.dmRoute')
      .getByText('Sending via Second Network')
      .waitFor()
  }
  await send(restart, 'Through the second Network')
  await a.getByText('Through the second Network').waitFor()
  assert.equal(await a.locator('.dmList .dmItem').count(), 1)
  await a.getByText('Through Night Shift').waitFor()
  const outgoing = a
    .locator('article')
    .filter({ hasText: 'Through Night Shift' })
    .locator('.dmStatus')
  const incoming = a
    .locator('article')
    .filter({ hasText: 'Through the second Network' })
    .locator('.dmStatus')
  await a.mouse.move(10, 100)
  await outgoing.waitFor()
  assert.equal(await a.locator('article .dmSource:visible').count(), 0)
  await a.screenshot({ path: 'test-output/inbox-desktop.png' })
  await outgoing.locator('svg').hover()
  await outgoing.getByText('Via Night Shift').waitFor()
  await incoming.locator('time').hover()
  await incoming.getByText('Via Second Network').waitFor()
  assert.equal(await a.locator('article .dmSource:visible').count(), 1)
  await a.screenshot({ path: 'test-output/desktop-dm-status.png' })
  await a.mouse.move(10, 100)
  assert.equal(await a.locator('article .dmSource:visible').count(), 0)
  console.log('PASS hover reveals the correct Network per DM and hides on exit')
  await a.locator('nav').getByRole('button', { name: 'Night Shift' }).click()
  await a.locator('.dmList').waitFor({ state: 'detached' })
  assert.equal(await a.locator('.unreadDM').count(), 0)
  await click(a, 'Add channel to Text channels')
  await a.getByLabel('Channel name').fill('second-chat')
  await click(a, 'Create channel')
  const currentChannel = (page) =>
    page
      .locator('.channel.selected .room')
      .filter({ hasText: 'second-chat' })
      .waitFor()
  const switchNetwork = (page, name) =>
    page.locator('nav').getByRole('button', { name, exact: true }).click()
  await currentChannel(a)
  await switchNetwork(a, 'Second Network')
  await switchNetwork(a, 'Night Shift')
  await currentChannel(a)
  await click(a, 'Direct messages')
  await a.getByText('Through the second Network').waitFor()
  await switchNetwork(a, 'Night Shift')
  await currentChannel(a)
  const rail = a.locator('nav .network')
  await drag(rail.first(), rail.last())
  await a.waitForFunction(
    () => document.querySelector('nav .network')?.title === 'Second Network',
  )
  assert.equal(
    await a.locator('.networkTitle strong').innerText(),
    'Night Shift',
  )
  await apps[0].close()
  const ordered = await launch('River')
  await ordered.waitForFunction(
    () => document.querySelector('nav .network')?.title === 'Second Network',
  )
  await switchNetwork(ordered, 'Night Shift')
  await currentChannel(ordered)
  await click(ordered, 'Direct messages')
  await ordered.getByText('Through the second Network').waitFor()
  console.log('PASS Windows channel and last DM restoration across restarts')
  console.log('PASS desktop channel drag and saved Network order on restart')
  console.log(
    'PASS two desktop Networks, one conversation, hosting guide and route change',
  )
  await restart.bringToFront()
  const membershipKeys = await restart.evaluate(async () =>
    (await gnode.call('state')).networks.map((n) => n.key),
  )
  assert.equal(membershipKeys.length, 2)
  for (const id of membershipKeys) {
    await waitForIPC(
      restart,
      async function leaveAfterRestart(key) {
        const n = (await gnode.call('state')).networks.find(
          (n) => n.key === key,
        )
        if (!n) return true
        if (n.status !== 'Connected' || n.pool?.active || n.meta?.standby)
          return false
        // The host just restarted. Its old TCP stream can close after the
        // status check but before the leave command reaches the main process.
        try {
          await gnode.call('leaveNetwork', { key })
          return true
        } catch (e) {
          if (
            /Reconnect to the primary to leave|Network is offline|Connection closed|Disconnected/.test(
              e.message,
            )
          )
            return false
          throw e
        }
      },
      id,
    )
  }
  assert.equal(
    await restart.evaluate(
      async () => (await gnode.call('state')).networks.length,
    ),
    0,
  )
  await restart
    .locator('nav .network')
    .first()
    .waitFor({ state: 'detached', timeout: 15000 })
  await restart.locator('.dmList .dmItem').first().click()
  await restart.locator('.dmFriend').waitFor()
  await restart.getByText('Through Night Shift', { exact: true }).waitFor()
  await send(restart, 'Independent DM without a Network')
  await restart
    .getByText('Independent DM without a Network', { exact: true })
    .waitFor()
  await restart.getByText('Waiting for your friend', { exact: true }).waitFor()
  await click(restart, 'Discard')
  await restart
    .getByText('Independent DM without a Network', { exact: true })
    .waitFor({ state: 'detached' })
  console.log(
    'PASS friend inbox, local history and queued DM with no shared Networks',
  )
  if (process.env.GNODE_DISC && !process.env.GNODE_PACKAGE) await independent()
  assert.deepEqual(errors, [])
}

async function independent() {
  const swarm = await require('hyperdht/testnet')(5)
  const bootstrap = '127.0.0.1:' + swarm.bootstrap[0].port
  const first = apps.length
  try {
    const launchPeer = async (name) => {
      const page = await launch(name)
      await page.getByLabel('Display name').waitFor()
      await page.evaluate(
        async ({ name, bootstrap }) => {
          await gnode.call('identity', { name, community: false })
          await gnode.call('prefs', { bootstrap, poll: 400 })
        },
        { name, bootstrap },
      )
      return page
    }
    const a = await launchPeer('Robin'),
      b = await launchPeer('Kite')
    async function pair(remote) {
      await click(a, 'Add friend')
      await a.getByLabel(/I trust this friend/).check()
      await click(a, 'Create friend code')
      await a.getByAltText('Friend QR code').waitFor({ timeout: 20000 })
      const code = await a.getByLabel('Your friend code').inputValue()
      await click(remote, 'Add friend')
      await remote.getByLabel('Friend code', { exact: true }).fill(code)
      await remote.getByLabel(/I trust this friend/).check()
      await click(remote, 'Send friend request')
      await click(a, 'Accept friend request')
      for (const p of [a, remote]) {
        await click(p, 'Open direct messages')
        await btn(p, 'Start or join call').waitFor({ timeout: 20000 })
        assert.equal(await p.locator('nav .network').count(), 0)
      }
    }
    await pair(b)
    console.log('PASS no-Network friend QR and approval in two desktop clients')
    await click(a, 'Start or join call')
    await click(b, 'Start or join call')
    for (const p of [a, b]) {
      await p.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('video')).some(
            (v) =>
              !v.muted && v.srcObject?.getAudioTracks().some((t) => !t.muted),
          ),
        null,
        { timeout: 16000 },
      )
      await click(p, 'Camera')
    }
    for (const p of [a, b])
      await p.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('video')).some(
            (v) => !v.muted && v.videoWidth > 0,
          ),
        null,
        { timeout: 16000 },
      )
    await click(a, 'Disconnect')
    await click(b, 'Disconnect')
    console.log(
      'PASS two-way direct voice and camera frames with zero Networks',
    )
    const c = await launchPeer('Sparrow')
    await pair(c)
    await click(a, 'Group DM')
    for (const name of ['Kite', 'Sparrow'])
      await a.locator('.peerTools .dmItem').filter({ hasText: name }).click()
    await a.getByLabel(/I trust everyone/).check()
    await click(a, 'Create group DM')
    for (const p of [b, c]) {
      await click(p, 'Invites (1)')
      await p.getByLabel(/I trust everyone/).check()
      await click(p, 'Join group DM')
      await p
        .locator('.dmPaths')
        .getByText(/^Direct group/)
        .waitFor()
    }
    for (const p of [b, c]) {
      await waitForIPC(p, async () =>
        Object.values(
          (await gnode.call('state')).inbox.peers.find((x) => !x.user).meta
            .members,
        ).every((m) => m.presence !== 'offline'),
      )
    }
    await apps[first].close()
    await send(b, 'Only the group remains')
    await c.getByText('Only the group remains', { exact: true }).waitFor()
    console.log(
      'PASS independent desktop group invitations and delivery after creator exits',
    )
  } finally {
    await swarm.destroy()
  }
}
test()
  .catch(async (e) => {
    console.error(e)
    process.exitCode = 1
    for (const app of apps)
      for (const win of app.windows()) {
        console.error(
          'Call checks',
          await win
            .evaluate(() => JSON.stringify(window.callChecks))
            .catch(() => ''),
        )
        console.log(
          await win
            .evaluate(() =>
              Array.from(document.querySelectorAll('video')).map((v) => [
                v.muted,
                v.readyState,
                v.paused,
                v.srcObject
                  ?.getTracks()
                  .map((t) => t.kind + ' ' + t.muted + ' ' + t.readyState),
              ]),
            )
            .catch(() => {}),
        )
        console.log(
          (
            await win
              .locator('body')
              .innerText({ timeout: 1000 })
              .catch(() => '')
          ).slice(0, 750),
        )
        await win
          .screenshot({
            path: 'test-output/fail' + apps.indexOf(app) + '.png',
            timeout: 2000,
          })
          .catch(() => {})
      }
  })
  .finally(async () => {
    for (const app of apps.reverse()) await app.close().catch(() => {})
  })
