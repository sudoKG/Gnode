const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const fs = require('node:fs'),
  path = require('node:path')
const folder = fs.mkdtempSync(path.resolve('test-output/portable-'))
const app = spawn(
  path.resolve('release/0.4.11/gnode-Portable-0.4.11.exe'),
  [
    '--user-data-dir=' + folder,
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
  ],
  { windowsHide: true },
)
async function smoke() {
  const file = path.join(folder, 'DevToolsActivePort')
  for (let n = 0; n < 120 && !fs.existsSync(file); n++)
    await new Promise((r) => setTimeout(r, 500))
  const port = Number(fs.readFileSync(file, 'utf8').split('\n')[0])
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port)
  const ctx = browser.contexts()[0]
  const page = ctx.pages()[0] || (await ctx.waitForEvent('page'))
  try {
    await page.getByLabel('Display name').fill('Portable test')
    await page.getByRole('button', { name: 'Create identity' }).click()
    await page.getByText('Welcome, Portable test.').waitFor()
    console.log(
      'PASS portable wrapper, bundled runtime, isolated profile and identity',
    )
  } finally {
    await page.evaluate(() => window.gnode.call('prefs', { tray: false }))
    await page.close()
    await browser.close()
  }
}
smoke().catch((e) => {
  console.error(e)
  process.exitCode = 1
  app.unref()
})
