const { _electron: electron } = require('playwright')
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
fs.mkdirSync('test-output', { recursive: true })
const folder = fs.mkdtempSync(path.resolve('test-output/hosting-'))
const apps = new Set()
const executablePath =
  process.env.GNODE_PACKAGE && path.resolve(process.env.GNODE_PACKAGE)
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).last().click()
async function launch(name, fresh = true, invite) {
  const dir = path.join(folder, name)
  fs.mkdirSync(dir, { recursive: true })
  const app = await electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [
      ...(executablePath ? ['--user-data-dir=' + dir] : ['.']),
      '--use-fake-device-for-media-stream',
      ...(process.env.GNODE_DISC
        ? [
            '--allow-loopback-in-peer-connection',
            '--disable-features=WebRtcHideLocalIpsWithMdns',
          ]
        : []),
      '--mute-audio',
      '--disable-backgrounding-occluded-windows',
      ...(invite ? ['--', invite] : []),
    ],
    env: { ...process.env, GNODE_TEST_DIR: dir },
    timeout: 20000,
  })
  apps.add(app)
  const p = await app.firstWindow()
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.error(e.message))
  if (fresh) {
    await p.getByLabel('Display name').fill(name)
    await click(p, 'Create identity')
  }
  p.quit = async () => {
    await app.close()
    apps.delete(app)
  }
  p.crash = async () => {
    const ended = app.waitForEvent('close')
    await app.evaluate(({ app }) => app.exit(17)).catch(() => {})
    await ended
    apps.delete(app)
  }
  return p
}
async function join(name, link) {
  const p = await launch(name)
  await click(p, 'Join with an invite')
  if (link.startsWith('https://')) {
    await p
      .getByLabel('Invite link')
      .fill('https://example.org/#s/' + 'A'.repeat(32))
    await p.getByText(/look up this short invite on HyperDHT/).waitFor()
    await p.getByLabel('Use Internet discovery for this Network').uncheck()
    await click(p, 'Join Network')
    await p
      .locator('dialog')
      .getByText(/Short links require Standard mode/)
      .waitFor()
    console.log('PASS desktop refuses short lookup when discovery is off')
  }
  await p.getByLabel('Invite link').fill(link)
  await click(p, 'Join Network')
  await p.getByText('Welcome to #general').waitFor()
  return p
}
async function send(p, text) {
  const input = p.getByLabel('Message', { exact: true })
  await input.fill(text)
  await input.press('Enter')
}
async function audio(...pages) {
  await Promise.all(
    pages.map((p) =>
      p.waitForFunction(
        () =>
          [...document.querySelectorAll('video')].some(
            (v) =>
              !v.muted && v.srcObject?.getAudioTracks().some((t) => !t.muted),
          ),
        null,
        { timeout: 15000 },
      ),
    ),
  )
}
async function test() {
  const a = await launch('River')
  await click(a, 'Create Network')
  await a.getByLabel('Network name').fill('Lighthouse')
  await click(a, 'Create Network')
  await click(a, 'Invite people')
  await click(a, 'Generate invite')
  const link = await a.getByLabel('Invite link', { exact: true }).inputValue()
  await click(a, 'Close')
  const b = await join(
    'Sky',
    'https://example.org/custom/#join/' + link.slice(13),
  )
  const c = await join('Quinn', link)
  await click(a, 'Network hosting')
  await a.getByText('Trusted members', { exact: true }).click()
  await a.getByRole('checkbox', { name: 'Trust Sky' }).check()
  await a.getByRole('checkbox', { name: 'Gnode Mesh' }).check()
  await a.getByRole('button', { name: /Balanced/ }).waitFor()
  const delegation = a.getByRole('checkbox', {
    name: 'Allow offline administration',
  })
  assert(!(await delegation.isChecked()))
  await delegation.check()
  await click(a, 'Save hosting settings')
  await click(c, 'Network hosting')
  await c
    .getByText('The owner has not enabled hosting for your identity.')
    .waitFor()
  await click(c, 'Close')
  await click(b, 'Network hosting')
  await click(b, 'Host on this device')
  await click(b, 'Enable hosting')
  await b.getByText('Ready to host', { exact: true }).waitFor()
  await a.getByText('1 ready', { exact: true }).waitFor()
  assert.equal(
    await a
      .getByRole('meter', { name: 'Network resilience' })
      .getAttribute('aria-valuenow'),
    '65',
  )
  await b.getByRole('checkbox', { name: 'Serve Mesh traffic' }).check()
  await click(b, 'Save on this device')
  await a.getByText('1 active host', { exact: true }).waitFor()
  await click(c, 'Network hosting')
  await c.getByRole('checkbox', { name: 'Use Mesh delivery' }).check()
  await c.getByRole('checkbox', { name: 'Share a host connection' }).check()
  await click(c, 'Save on this device')
  await c.getByText(/Shared connection active/).waitFor()
  await c.getByText('Via Sky', { exact: true }).waitFor()
  await click(c, 'Close')
  console.log('PASS Mesh owner policy, volunteer consent and balanced delivery')
  await a.screenshot({ path: 'test-output/hosting-owner.png' })
  await click(b, 'Close')
  await click(a, 'Close')
  await click(a, 'Invite people')
  await a.getByLabel('Expires after').selectOption('never')
  await a.getByLabel('Maximum uses').selectOption('reusable')
  await click(a, 'Generate invite')
  await a.getByText(/Never expires · Unlimited uses/).waitFor()
  const reusable = await a
    .getByLabel('Invite link', { exact: true })
    .inputValue()
  await click(a, 'Close')
  await send(a, 'Before shutdown')
  await b.getByText('Before shutdown').waitFor()
  await c.getByText('Before shutdown').waitFor()
  await click(c, 'Network hosting')
  await c.getByText(/1 received · 0 recovered/).waitFor()
  await click(c, 'Close')
  console.log('PASS trusted approval, consent and replication')
  await click(b, 'Lounge')
  await click(c, 'Lounge')
  await audio(b, c)
  await click(b, 'general')
  await click(c, 'general')
  await click(c, 'Network hosting')
  await c.getByText('Call backup ready with Sky').waitFor()
  await click(c, 'Close')
  await a.crash()
  await c.getByText(/Connected · Member host/).waitFor()
  await b.getByText(/Connected · Hosting here/).waitFor()
  await audio(b, c)
  console.log('PASS call resumes on standby')
  await send(c, 'After shutdown')
  await b.getByText('After shutdown').waitFor()
  await click(b, 'Network hosting')
  await b.getByText('Hosting now', { exact: true }).waitFor()
  await b.screenshot({ path: 'test-output/hosting-member.png' })
  await click(b, 'Close')
  console.log('PASS abrupt primary termination and member-hosted chat')
  const newcomer = await launch('Morgan', true, reusable)
  assert.equal(
    await newcomer.getByLabel('Invite link', { exact: true }).inputValue(),
    reusable,
  )
  await click(newcomer, 'Join Network')
  console.log('PASS self-hosted HTTPS paste and Windows invite launch argument')
  await newcomer.getByText(/Provisional · Member host/).waitFor()
  await click(newcomer, 'Network hosting')
  await newcomer.getByText(/pending confirmation/).waitFor()
  await click(newcomer, 'Close')
  await send(newcomer, 'Joined during downtime')
  await b.getByText('Joined during downtime', { exact: true }).waitFor()
  await newcomer.quit()
  console.log(
    'PASS reusable invite creation and first desktop join through a volunteer',
  )
  const returned = await launch('River', false)
  await returned.getByText('Joined during downtime', { exact: true }).waitFor()
  await returned.getByText('After shutdown').waitFor()
  await c.getByText('Connected · TCP').waitFor()
  await b.getByText('Connected · Standby ready').waitFor()
  await audio(b, c)
  await click(b, 'Disconnect')
  await click(c, 'Disconnect')
  console.log('PASS call resumes on primary')
  assert.equal(await returned.getByText('After shutdown').count(), 1)
  await send(returned, 'Owner returned')
  await c.getByText('Owner returned').waitFor()
  await click(b, 'Network hosting')
  await click(b, 'Stop sharing')
  await b.getByText('Host on this device', { exact: true }).waitFor()
  await click(returned, 'Network hosting')
  await returned.getByText('0 ready').waitFor()
  console.log('PASS synchronization on primary return and member opt out')
}
test()
  .catch(async (e) => {
    console.error(e)
    process.exitCode = 1
    for (const app of apps)
      for (const p of app.windows())
        console.log(
          (
            await p
              .locator('body')
              .innerText({ timeout: 1000 })
              .catch(() => '')
          ).slice(0, 900),
        )
  })
  .finally(async () => {
    for (const app of apps) await app.close().catch(() => {})
  })
