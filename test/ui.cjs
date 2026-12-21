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
  await click(a, 'Create Network')
  await a.getByLabel('Network name').fill('Night Shift')
  await click(a, 'Create Network')
  await checkWindowTheme(a)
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
  await a.locator('.networkTitle').click()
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
  await received.click({ button: 'right' })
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
  await click(a, 'Lounge')
  await click(b, 'Lounge')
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
  console.log('PASS remote live audio tracks')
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
  await click(a, 'Share screen')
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
  console.log('PASS receiving screen video')
  await click(b, 'Disconnect')
  await click(a, 'Disconnect')
  await apps[1].close()
  const restart = await launch('Sky')
  await restart.getByText('Hello from River').waitFor()
  await restart.getByText('proof.txt').waitFor()
  console.log('PASS restart')
  await click(a, 'Direct messages')
  await click(a, 'New conversation')
  await a.locator('.dmChoices .dmItem').filter({ hasText: 'Sky' }).click()
  await click(a, 'Open conversation')
  await a.locator('.dmWarning').waitFor()
  await send(a, 'Through Night Shift')
  await restart
    .getByRole('button', { name: 'River · 1 unread message' })
    .waitFor()
  await restart.screenshot({ path: 'test-output/desktop-unread.png' })
  await restart.locator('nav .unreadDM').click()
  await restart.locator('.dmList .dmItem').waitFor()
  assert.equal(await restart.locator('nav .unreadDM').count(), 0)
  await restart.getByText('Through Night Shift').waitFor()
  await a.locator('article').last().click({ button: 'right' })
  await click(a.locator('.options'), 'Copy text')
  await a.locator('.options').waitFor({ state: 'detached' })
  assert.equal(
    await apps[0].evaluate(() => globalThis.copies.at(-1)),
    'Through Night Shift',
  )
  await click(a, 'Stay connected')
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
  await a.screenshot({ path: 'test-output/inbox-desktop.png' })
  await a.locator('nav').getByRole('button', { name: 'Night Shift' }).click()
  await a.locator('.dmList').waitFor({ state: 'detached' })
  assert.equal(await a.locator('.unreadDM').count(), 0)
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
  console.log('PASS desktop channel drag and saved Network order on restart')
  console.log(
    'PASS two desktop Networks, one conversation, hosting guide and route change',
  )
  assert.deepEqual(errors, [])
}
test()
  .catch(async (e) => {
    console.error(e)
    process.exitCode = 1
    for (const app of apps)
      for (const win of app.windows()) {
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
