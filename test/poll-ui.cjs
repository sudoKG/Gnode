const assert = require('node:assert/strict')
module.exports = async function createPoll(page, platform) {
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  await click('Poll')
  await page
    .getByLabel('Question', { exact: true })
    .fill('What should we order for dinner?')
  const answer = (n) => page.getByLabel('Option ' + n, { exact: true })
  await answer(1).fill('Tacos')
  await answer(2).fill('tacos ')
  assert.ok(await page.getByRole('button', { name: 'Post poll' }).isDisabled())
  await answer(2).fill('Sushi')
  await click('Add option')
  await answer(3).fill('Pizza')
  await click('Add option')
  await click('Remove option 4')
  await page.screenshot({ path: 'test-output/' + platform + '-poll.png' })
  await click('Post poll')
  await page.locator('.pollOption').first().waitFor()
  assert.equal(await page.locator('.pollOption').count(), 3)
}
