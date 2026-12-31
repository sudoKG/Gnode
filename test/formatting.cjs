const assert = require('node:assert/strict')
module.exports = async (page) => {
  const input = page.getByLabel('Message', { exact: true })
  const button = page.getByRole('button', {
    name: 'Formatting, attachments & expiration',
  })
  const tools = page.locator('.gnFormat')
  await input.fill('Hello there')
  await input.evaluate((el) => el.setSelectionRange(6, 11))
  await button.click()
  assert(
    await tools.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 &&
        el.getBoundingClientRect().right <= innerWidth,
    ),
  )
  await tools.getByRole('button', { name: 'Bold' }).click()
  assert.equal(await input.inputValue(), 'Hello **there**')
  await input.fill('')
  await button.click()
  await tools.getByLabel('Disappear after').selectOption('60')
  await button.click()
  await page.getByText('Disappears in 1 hour', { exact: true }).click()
  await tools.getByLabel('Disappear after').selectOption('0')
  await button.click()
  console.log('PASS message toolbar, selected text and expiration')
}
