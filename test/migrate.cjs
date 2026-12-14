const { _electron: electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const folder = fs.mkdtempSync(path.resolve('test-output/migration-'))
const backup = path.join(folder, 'identity.gnode')
const password = require('node:crypto').randomBytes(32).toString('hex')
let running
async function launch(previous) {
  const dir = path.join(folder, previous ? 'earlier' : 'current')
  fs.mkdirSync(dir)
  const executablePath = path.resolve(
    previous
      ? 'test-output/legacy-payload/gnode.exe'
      : 'test-output/installer-final/gnode.exe',
  )
  running = await electron.launch({
    executablePath,
    args: ['--user-data-dir=' + dir],
    timeout: 18000,
  })
  const page = await running.firstWindow({ timeout: 12000 })
  page.setDefaultTimeout(12000)
  await page.getByLabel('Display name').waitFor()
  return page
}
async function test() {
  const a = await launch(true)
  await a.getByLabel('Display name').fill('Backup test')
  await a.getByRole('button', { name: 'Create identity' }).click()
  await a.getByRole('button', { name: 'Create Network' }).click()
  await a.getByLabel('Network name').fill('Migration test')
  await a.locator('dialog .primary').click()
  const box = a.getByLabel('Message', { exact: true })
  await box.fill('Retained after restore')
  await box.press('Enter')
  await a
    .locator('article:not(.pending)')
    .getByText('Retained after restore')
    .waitFor()
  const key = await a.evaluate(
    async () => (await window.gnode.call('state')).me,
  )
  await running.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false })
  }, backup)
  await a.getByRole('button', { name: 'Settings', exact: true }).click()
  await a.getByRole('button', { name: 'Storage' }).click()
  await a.getByRole('button', { name: 'Save encrypted backup' }).click()
  await a.getByLabel('Backup password').fill(password)
  await a.locator('dialog .primary').click()
  await a.locator('dialog').waitFor({ state: 'hidden' })
  assert(!fs.readFileSync(backup).includes('Retained after restore'))
  await running.close()
  const b = await launch(false)
  await running.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, backup)
  await b.getByRole('button', { name: 'Restore from a backup' }).click()
  await b.getByLabel('Backup password').fill(password)
  await b.locator('dialog .primary').click()
  await b.getByText('Retained after restore').waitFor()
  await b.getByText('Connected · Hosting here').waitFor()
  assert.equal(
    await b.evaluate(async () => (await window.gnode.call('state')).me),
    key,
  )
  console.log('PASS 0.1 to 0.2 recovery file, identity, messages and hosting')
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => running?.close().catch(() => {}))
