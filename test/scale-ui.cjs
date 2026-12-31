// Only run via the offline VMware boot agent.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { _electron } = require('playwright')
assert(process.env.GNODE_DISC && process.env.COMPUTERNAME === 'DOTRPA-LAB')
const dir = fs.mkdtempSync(path.resolve('scale-'))
const executablePath = process.env.GNODE_PACKAGE
async function launch(key) {
  const app = await _electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [executablePath ? '--user-data-dir=' + dir : '.', '--mute-audio'],
    env: {
      ...process.env,
      GNODE_TEST_DIR: dir,
      GNODE_ENROLL_TEST_ROSTER: key || '',
    },
  })
  const p = await app.firstWindow()
  p.setDefaultTimeout(20000)
  return { app, p }
}
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).last().click()
const state = (p) => p.evaluate(() => gnode.call('state'))
async function run() {
  let key, me
  {
    const { app, p } = await launch()
    try {
      await p.getByLabel('Display name').fill('Lab Owner')
      await click(p, 'Create identity')
      await click(p, 'Create Network')
      await p.getByLabel('Network name').fill('Gnode Community')
      await click(p, 'Create Network')
      await p.getByText('Welcome to #general').waitFor()
      const s = await state(p)
      me = s.me
      key = s.networks[0].key
      assert(key && me && s.networks[0].meta.owner === me)
      const input = p.getByLabel('Message', { exact: true })
      await input.fill('Before enrollment')
      await input.press('Enter')
      await p
        .getByRole('log', { name: 'Messages' })
        .getByText('Before enrollment', { exact: true })
        .waitFor()
    } finally {
      await app.close()
    }
  }
  let names
  for (const enroll of [true, false]) {
    const { app, p } = await launch(enroll ? key : undefined)
    try {
      await p
        .getByRole('log', { name: 'Messages' })
        .getByText('Before enrollment', { exact: true })
        .waitFor()
      await p.getByRole('button', { name: /Test accounts.*1000/ }).waitFor()
      const s = await state(p)
      assert.equal(s.me, me)
      const m = s.networks.find((n) => n.key === key).meta
      assert.equal(m.owner, me)
      assert.equal(Object.keys(m.members).length, 1)
      assert.equal(new Set(m.testAccounts).size, 1000)
      if (names) assert.deepEqual(m.testAccounts, names)
      names = m.testAccounts
      const result = JSON.parse(
        fs.readFileSync(path.join(dir, 'test-roster-result.json')),
      )
      assert(
        result.ownerVerified &&
          result.added === 1000 &&
          result.retained === 1000,
      )
      await p.getByRole('button', { name: /Test accounts.*1000/ }).click()
      await p.getByText(names[0], { exact: true }).waitFor()
      await click(p, 'Next')
      await p.getByText(names[32], { exact: true }).waitFor()
      await p.getByLabel('Find members').fill(names.at(-1))
      await p
        .locator('.members')
        .getByText(names.at(-1), { exact: true })
        .waitFor()
    } finally {
      await app.close()
    }
  }
  console.log(
    'PASS Windows owner identity and history unchanged after enrollment and restart. 1000 unique persistent test accounts. Roster pagination and search.',
  )
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
