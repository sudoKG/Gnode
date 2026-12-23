const { _electron: electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const dir = fs.mkdtempSync(path.resolve('test-output/upgrade-'))
let app
async function launch(version) {
  app = await electron.launch({
    executablePath: path.resolve('release', version, 'win-unpacked/gnode.exe'),
    args: ['--user-data-dir=' + dir],
    timeout: 18000,
  })
  const p = await app.firstWindow()
  p.setDefaultTimeout(10000)
  return p
}
async function test() {
  const a = await launch('0.2.0')
  await a.getByLabel('Display name').fill('Upgrade test')
  await a.getByRole('button', { name: 'Create identity' }).click()
  await a.getByRole('button', { name: 'Create Network' }).click()
  await a.getByLabel('Network name').fill('Upgrade trial')
  await a.locator('dialog .primary').click()
  const input = a.getByLabel('Message', { exact: true })
  await input.fill('Kept this history')
  await input.press('Enter')
  await a
    .locator('article:not(.pending)')
    .getByText('Kept this history')
    .waitFor()
  await a.waitForTimeout(750)
  const before = await a.evaluate(async () => {
    const s = await window.gnode.call('state')
    return [s.me, s.networks[0].key]
  })
  await app.close()
  const b = await launch('0.4.12')
  await b.getByText('Connected · Hosting here').waitFor()
  await b.locator('article').getByText('Kept this history').waitFor()
  assert.equal(await b.getByLabel('Message', { exact: true }).inputValue(), '')
  const after = await b.evaluate(async () => {
    const s = await window.gnode.call('state')
    return [s.me, s.networks[0].key]
  })
  assert.deepEqual(before, after)
  await b.getByRole('button', { name: 'Network hosting' }).click()
  await b.getByText('Community hosting', { exact: true }).click()
  await b.getByRole('button', { name: 'Save hosting settings' }).click()
  await b.getByText('Hosting settings saved').first().waitFor()
  console.log(
    'PASS 0.2.0 profile upgrade with same identity, Network key, history and hosting controls',
  )
  // Crash only the disposable profile's view. Playwright retires the crashed
  // page handle, so check the replacement through the test app's main process.
  const recovered = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const wc = win.webContents
    const original = wc.getOSProcessId()
    const initialPort = await wc.executeJavaScript(
      "window.gnode.call('state').then(s => s.networks[0].port)",
    )
    const restored = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('Window stayed blank')),
        12000,
      )
      wc.once('render-process-gone', () => {
        wc.once('did-finish-load', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    })
    wc.forcefullyCrashRenderer()
    await restored
    for (let i = 0; i < 60; i++) {
      if (
        await wc.executeJavaScript(
          "document.title === 'gnode' && document.body.innerText.includes('Kept this history') && !!document.querySelector('textarea')",
        )
      ) {
        const s = await wc.executeJavaScript("window.gnode.call('state')")
        return [
          original !== wc.getOSProcessId(),
          s.me,
          s.networks[0].key,
          !!initialPort && initialPort === s.networks[0].port,
          s.networks[0].status,
        ]
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw Error('Chat did not reappear')
  })
  assert.deepEqual(recovered, [true, ...before, true, 'Connected'])
  console.log(
    'PASS renderer crash restored chat, history and composer on the same active host port',
  )
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => app?.close().catch(() => {}))
