const assert = require('node:assert/strict')

// Both clients start with the same custom role assigned to the owner.
module.exports = async function exerciseRoleEditor(page, platform) {
  const settings = page.locator('.networkSettings')
  const button = (name) => settings.getByRole('button', { name, exact: true })
  const label = (name) => settings.getByLabel(name, { exact: true })
  await button('Public page').click()
  await settings.locator('.gnLanding h1').waitFor()
  assert(
    await settings.locator('.glCard').evaluate((card) => {
      const hero = card.querySelector('.glHero')
      const title = card.querySelector('h1')
      return (
        hero.clientWidth >= card.clientWidth - 2 &&
        title.getBoundingClientRect().top >
          hero.getBoundingClientRect().bottom &&
        card.scrollWidth <= card.clientWidth + 1 &&
        card.querySelectorAll('.glActions a').length === 0 &&
        card.querySelectorAll('.glActions span').length === 2
      )
    }),
  )
  await settings.getByLabel('Custom URL name').fill('my-club')
  assert((await button('Publish page').count()) === 0)
  assert(await button('Copy page link').isDisabled())
  assert(await button('Save HTML').isDisabled())
  await button('Roles').click()
  const badge = settings.locator('.mrBadge')
  const shot = async (name) => {
    await page.mouse.move(1, 1)
    await settings.evaluate((el) =>
      Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a instanceof CSSTransition)
          .map((a) => a.finished.catch(() => {})),
      ),
    )
    await page.screenshot({
      path: 'test-output/' + platform + '-role-' + name + '.png',
    })
  }
  const fits = async () =>
    assert(
      await settings.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          [...el.querySelectorAll('.nsContent,.roleEditor,.rolePanel')].every(
            (x) => x.scrollWidth <= x.clientWidth + 1,
          ),
      ),
    )
  const before = await badge.getAttribute('data-role-id')
  assert.notEqual(before, 'member')
  await shot('list')
  await fits()
  await button('Create role').click()
  await label('Role name').fill('  VIolet ')
  assert(await button('Create role').isDisabled())
  await label('Role name').fill('Guest')
  await label('Hex color').fill('ZZZZZZ')
  assert(await button('Create role').isDisabled())
  await button('Cancel').click()
  await button('Edit Violet').click()
  assert.equal(await label('Role name').inputValue(), 'Violet')
  assert(await button('Save role').isDisabled())
  await label('Role name').fill('Designer')
  await button('Use #43D9AA').click()
  await label('Join calls').uncheck()
  assert.equal(await label('Hex color').inputValue(), '#43D9AA')
  await fits()
  await shot('editing')
  if (platform === 'android') {
    await page.setViewportSize({ width: 320, height: 640 })
    await fits()
    await page.setViewportSize({ width: 760, height: 420 })
    await fits()
    await page.setViewportSize({ width: 360, height: 740 })
    assert(await page.evaluate(() => window.goBack()))
  } else await page.keyboard.press('Escape')
  await button('Edit Violet').click()
  assert(await label('Join calls').isChecked())
  assert(await label('Control Watch Together').isChecked())
  await label('Control Watch Together').uncheck()
  await label('Role name').fill('Designer')
  await label('Hex color').fill('43d9aa')
  for (const name of ['Mention roles', 'Mention @here', 'Mention @everyone'])
    assert(!(await label(name).isChecked()))
  await label('Mention roles').check()
  await label('Mention @here').check()
  await label('Mention @everyone').scrollIntoViewIfNeeded()
  await fits()
  await shot('mention-permissions')
  await label('Join calls').uncheck()
  await button('Save role').click()
  await button('Edit Designer').waitFor()
  assert.equal(await badge.getAttribute('data-role-id'), before)
  await button('Edit Designer').click()
  assert.equal(await label('Color').inputValue(), '#43d9aa')
  assert(!(await label('Join calls').isChecked()))
  assert(!(await label('Control Watch Together').isChecked()))
  assert(await label('Mention roles').isChecked())
  assert(await label('Mention @here').isChecked())
  assert(!(await label('Mention @everyone').isChecked()))
  await button('Delete role').click()
  await button('Cancel').click()
  await button('1 member').click()
  assert.equal(await settings.locator('.nsPerson').count(), 1)
  await button('Roles').click()
  await button('Create role').click()
  await label('Role name').fill('Guest')
  await label('Send messages and files').uncheck()
  await button('Create role').click()
  await button('Edit Guest').click()
  assert(!(await label('Send messages and files').isChecked()))
  await button('Delete role').click()
  await settings.getByText('Delete role?', { exact: true }).waitFor()
  await button('Delete role').click()
  await button('Edit Designer').waitFor()
  assert.equal(await button('Edit Guest').count(), 0)
  await button('Create role').click()
  await label('Role name').fill('Studio')
  await button('Use #AA91FF').click()
  await button('Create role').click()
  await button('Edit roles').click()
  await button('Studio').click()
  await settings
    .getByRole('combobox', { name: 'Name color' })
    .selectOption({ label: 'Studio' })
  await button('Save roles').click()
  await badge.nth(1).waitFor()
  assert.deepEqual(await badge.allTextContents(), ['Studio', 'Designer'])
  await button('Edit Designer').click()
  await button('1 member').click()
  assert.equal(await settings.locator('.nsPerson').count(), 1)
  await settings.locator('.nsPerson').click()
  await button('Edit roles').click()
  await settings
    .getByRole('combobox', { name: 'Name color' })
    .selectOption({ label: 'Designer' })
  await fits()
  await shot('picker')
  await button('Save roles').click()
  await badge.nth(1).waitFor()
  assert.deepEqual(await badge.allTextContents(), ['Designer', 'Studio'])
  await button('Events & identity').click()
  await settings.getByText('Upcoming events', { exact: true }).waitFor()
  await fits()
  await button('Safety & access').click()
  await settings.getByText('Preview permissions', { exact: true }).click()
  await settings.getByText(/Role grants/).waitFor()
  await fits()
  await button('Voice rooms').click()
  await button('Save AFK channel').waitFor()
  await fits()
  await button('Roles').click()
  console.log(
    'PASS',
    platform,
    'role validation, cancel, update, assignment and member filter',
  )
}
