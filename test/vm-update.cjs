// Runs in the disposable, disconnected guest only. Feed the real release
// bytes to the renderer flow from a read-only disc in place of GitHub.
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const { download } = require('../core/update-download.cjs')
const { install } = require('../desktop/install.cjs')
const assert = require('node:assert/strict')
async function run() {
  const disc = process.env.GNODE_DISC
  assert(
    process.env.COMPUTERNAME === 'DOTRPA-LAB' &&
      process.cwd() === 'C:\\GnodeQA' &&
      disc,
  )
  const build = JSON.parse(fs.readFileSync(path.join(disc, 'build.json')))
  const name = 'gnode-Setup-' + build.version + '.exe'
  const file = path.join(disc, 'Setup.exe')
  const release = {
    body: build.signature,
    tag_name: 'v' + build.version,
    assets: [
      {
        name,
        state: 'uploaded',
        size: fs.statSync(file).size,
        digest: 'sha256:' + build.hash.toLowerCase(),
      },
    ],
  }
  const browser = await chromium.launch({
    executablePath: process.env.GNODE_BROWSER,
    headless: true,
  })
  let updated = false
  try {
    const p = await browser.newPage()
    p.setDefaultTimeout(25000)
    p.on('pageerror', (e) => console.log('Renderer:', e.message))
    await p.exposeFunction('launchUpdate', async (v) => {
      assert.equal(v, build.version)
      let value = 0
      const installer = await download(
        release,
        name,
        path.resolve('updates'),
        (percent) => (value = percent),
        async () => ({ status: 200, body: fs.createReadStream(file) }),
      )
      assert.equal(value, 100)
      await install('win32', installer, {
        app: {
          quit() {
            updated = true
          },
        },
      })
    })
    await p.addInitScript((v) => {
      window.gnode = {
        on() {
          return () => {}
        },
        async call(op, args) {
          if (op === 'state')
            return {
              me: 'lab',
              prefs: { mode: 'standard' },
              networks: [],
              profile: { name: 'Lab' },
              inbox: [],
              accounts: [],
            }
          if (op === 'checkUpdate') return v
          if (op === 'installUpdate') return window.launchUpdate(args.value)
        },
      }
    }, build.version)
    await p.goto(pathToFileURL(path.resolve('dist/index.html')).href)
    await p.getByRole('button', { name: 'Update now' }).click()
    for (let i = 0; !updated && i < 60; i++) await p.waitForTimeout(500)
    assert(updated, 'Update did not start')
  } finally {
    await browser.close()
  }
  // Only close the installer-launched app in the clean guest.
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `$ErrorActionPreference='Stop'
 for ($i=0;$i -lt 100;$i++){
   $app=Get-Process -Name gnode -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $env:GNODE_PACKAGE -and $_.MainWindowHandle -ne 0}
   if($app){
     Start-Sleep 2
     Get-Process -Name gnode | Where-Object {$_.Path -eq $env:GNODE_PACKAGE} | Stop-Process -Force -ErrorAction SilentlyContinue
     exit 0
   }
   Start-Sleep 1
 }
 throw 'Gnode failed to restart'`,
    ],
    { windowsHide: true },
  )
  console.log(
    'PASS Update now, publisher signature, silent Windows install and restart',
  )
}
run().catch((e) => {
  console.error(e.message.slice(-650))
  process.exitCode = 1
})
