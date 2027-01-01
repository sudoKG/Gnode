// Run after building Android. Use the bundled UI and a fresh encrypted vault.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const Peer = require('../android/peer.cjs')
const Store = require('../android/store.cjs')
const { decode, newSeed } = require('../core/crypto.cjs')
const Client = require('../core/client.cjs')
const { parse } = require('../core/transport.cjs')
const DesktopStore = require('../core/store.cjs')
async function test() {
  fs.mkdirSync('test-output', { recursive: true })
  const browser = await chromium.launch({
    ...(process.env.GNODE_BROWSER
      ? { executablePath: process.env.GNODE_BROWSER }
      : { channel: 'msedge' }),
    headless: true,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(process.env.GNODE_DISC ? 18000 : 5000)
  const errors = []
  const guests = []
  page.on('pageerror', (err) => errors.push(err.message))
  let simulateFailure = false
  const send = (data) =>
    page.evaluate(
      (d) => {
        if (d.simulateFailure && d.state?.messages?.length) {
          Object.assign(d.state.messages[0], {
            failed: 'Test failure',
            pending: true,
          })
        }
        window.receive(d)
      },
      { ...data, simulateFailure },
    )
  const peer = new Peer(
    new Store(fs.mkdtempSync('test-output/mobile-ui-'), decode(newSeed())),
    send,
  )
  try {
    const { bytes, response } = await require('./gif-fixture.cjs')()
    peer.gifs.read = async (url) =>
      url.startsWith('https://media.')
        ? bytes
        : Buffer.from(response(new URL(url).searchParams.get('q')))
    let available = '0.4.11'
    await page.exposeFunction('postMessageToGnode', async (json) => {
      const req = JSON.parse(json)
      try {
        if (req.op === 'installUpdate') {
          assert.equal(req.value, available)
          await send({ updateProgress: 70 })
          await send({ ok: req.rid })
          return
        }
        if (req.op === 'dismissUpdate' && req.value === available)
          available = null
        const result = ['checkUpdate', 'dismissUpdate'].includes(req.op)
          ? available
          : await peer.run(req)
        await send({
          ok: req.rid,
          result: [
            'directory',
            'reports',
            'insights',
            'friendCode',
            'directGroup',
            'recovery',
            'checkUpdate',
            'gif',
            'readImage',
            'readAudio',
          ].includes(req.op)
            ? result
            : undefined,
        })
      } catch (e) {
        errors.push(e.message)
        await send({ failed: req.rid, notice: e.message })
      }
    })
    await page.addInitScript(
      () =>
        (window.Phone = {
          send: window.postMessageToGnode,
          shareScreen(start) {
            window.projecting = start
            if (start) setTimeout(() => window.gnodeProjection(true), 50)
          },
          screenFrame() {
            if (!window.projecting) return null
            const canvas = document.createElement('canvas')
            canvas.width = 96
            canvas.height = 64
            return canvas.toDataURL('image/jpeg').split(',')[1]
          },
          openImage(url) {
            window.browserLink = url
          },
          installUpdate() {
            window.installed = true
          },
          copy() {},
          copyMessage(text) {
            window.copied = text
            return true
          },
          hosting() {},
          calling() {},
          notifications() {},
        }),
    )
    await page.goto(pathToFileURL('.cache/mobile/assets/index.html').href)
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).last().click()
    const photo = async () => {
      await page.locator('.photoPicker input').setInputFiles('dist/icon.png')
      await page.locator('.photoPicker img').waitFor()
    }
    await page.getByLabel('Display name').fill('Phone')
    await click('Create identity')
    if (process.env.GNODE_DISC) {
      const swarm = await require('hyperdht/testnet')(5)
      const config = {
        isolated: true,
        bootstrap: '127.0.0.1:' + swarm.bootstrap[0].port,
        poll: 400,
      }
      const other = new (require('../core/friends.cjs'))(
        new DesktopStore(':memory:', decode(newSeed())),
        { seed: newSeed(), profile: { name: 'Pal' } },
        () => {},
        config,
      )
      try {
        peer.friends.configure(config)
        await click('Add friend')
        await page.getByLabel(/I trust this friend/).check()
        await click('Create friend code')
        const image = page.getByAltText('Friend QR code')
        await image.waitFor({ timeout: 20000 })
        const pixels = await image.evaluate(async (img) => {
          await img.decode()
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 256
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0, 256, 256)
          return Array.from(ctx.getImageData(0, 0, 256, 256).data)
        })
        const code = require('jsqr')(
          new Uint8ClampedArray(pixels),
          256,
          256,
        ).data
        assert.equal(
          code,
          await page.getByLabel('Your friend code').inputValue(),
        )
        await click('Copy friend code')
        assert.equal(await page.evaluate(() => window.copied), code)
        await other.code.run({ action: 'redeem', code, trusted: true })
        await click('Accept friend request')
        await click('Open direct messages')
        await click('Voice and video')
        await click('Join video')
        await page
          .getByRole('button', { name: 'Disconnect', exact: true })
          .waitFor()
        const friend = [...other.channels.values()][0]
        for (let i = 0; i < 100 && !friend.meta.members[friend.user].voice; i++)
          await page.waitForTimeout(30)
        assert.equal(friend.meta.members[friend.user].voice, friend.room)
        await click('Call tools')
        const callTools = page.getByRole('dialog', { name: 'Call tools' })
        for (const section of [
          'Camera',
          'People',
          'Connection',
          'Microphone',
          'Screen share',
        ]) {
          await callTools
            .getByRole('button', { name: section, exact: true })
            .click()
          assert(
            await callTools.evaluate((el) =>
              [
                el,
                el.querySelector('nav'),
                el.querySelector('.gnCallBody'),
              ].every((node) => node.scrollWidth <= node.clientWidth + 1),
            ),
          )
        }
        await callTools
          .getByRole('button', { name: 'Close', exact: true })
          .click()
        for (const width of [320, 360]) {
          await page.setViewportSize({ width, height: 740 })
          assert(
            await page.locator('.callbar').evaluate((bar) => {
              const watch = bar
                .querySelector('.gnWatchShortcut')
                .getBoundingClientRect()
              const end = bar.lastElementChild.getBoundingClientRect()
              return (
                bar.scrollWidth <= bar.clientWidth + 1 &&
                watch.width >= 38 &&
                watch.top === end.top
              )
            }),
            'Movie shortcut and disconnect should fit on one row',
          )
        }
        await click('Soundboard and voice levels')
        const board = page.getByRole('dialog', { name: 'Soundboard' })
        for (const [width, height] of [
          [320, 640],
          [667, 320],
          [360, 740],
        ]) {
          await page.setViewportSize({ width, height })
          assert(
            await board.evaluate((el) => {
              const panel = el.querySelector('.sbScroll')
              const rect = el.getBoundingClientRect()
              return (
                rect.top >= 0 &&
                rect.bottom <= innerHeight + 1 &&
                panel.clientHeight >= 80 &&
                [el, panel].every((x) => x.scrollWidth <= x.clientWidth + 1) &&
                [...el.querySelectorAll('.sbPad')].every(
                  (x) => x.clientWidth >= 60 && x.clientHeight >= 44,
                )
              )
            }),
            'Soundboard must fit ' + width + 'x' + height,
          )
        }
        await board.getByLabel('Preview only').check()
        await board.getByRole('button', { name: 'Boing', exact: true }).tap()
        await board.getByLabel('Soundboard volume').fill('29')
        await board.getByRole('button', { name: 'Voice levels' }).tap()
        assert(await page.evaluate(() => window.goBack()))
        await board.waitFor({ state: 'hidden' })
        console.log(
          'PASS mobile soundboard sizing, preview controls and Android Back',
        )
        const watchTile = await require('./watch-stream.cjs').share(page)
        const movieVolume = watchTile.getByLabel('Movie volume')
        await movieVolume.tap()
        assert(
          Math.abs(Number(await movieVolume.inputValue()) - 50) < 3,
          'Tap the slider midpoint for half volume',
        )
        await movieVolume.fill('23')
        await watchTile.locator('video').tap()
        await page.waitForFunction(
          () =>
            getComputedStyle(document.querySelector('.gnWatchControls'))
              .opacity === '0',
        )
        await watchTile.locator('video').tap()
        await page.waitForFunction(
          () =>
            getComputedStyle(document.querySelector('.gnWatchControls'))
              .opacity === '1',
        )
        for (const width of [320, 360]) {
          await page.setViewportSize({ width, height: 740 })
          assert(
            await watchTile.evaluate((el) => {
              const rect = el.getBoundingClientRect()
              const next = el.nextElementSibling.getBoundingClientRect()
              return (
                el.scrollWidth <= el.clientWidth + 1 &&
                next.left < innerWidth &&
                rect.bottom <=
                  document.querySelector('.callbar').getBoundingClientRect().top
              )
            }),
            'Watch tile should fit beside the participant, above the call controls',
          )
        }
        assert.equal(await movieVolume.inputValue(), '23')
        await watchTile.getByRole('button', { name: 'Mute movie' }).tap()
        assert.equal(await movieVolume.inputValue(), '0')
        await watchTile.getByRole('button', { name: 'Unmute movie' }).tap()
        assert.equal(await movieVolume.inputValue(), '23')
        await watchTile.getByRole('button', { name: 'Pause all' }).click()
        assert.deepEqual(errors, [])
        const pausedTime = await watchTile
          .locator('.gnFilm video')
          .evaluate((el) => el.currentTime)
        await friend.request('voice', { room: friend.room })
        await friend.request('watch', {
          command: 'play',
          time: 3,
          room: friend.room,
        })
        await page.waitForTimeout(500)
        assert(
          await watchTile
            .locator('.gnFilm video')
            .evaluate(
              (el, at) => el.paused && Math.abs(el.currentTime - at) < 0.1,
              pausedTime,
            ),
        )
        await watchTile.getByRole('button', { name: 'Stop sharing' }).click()
        await friend.request('voice', {})
        await click('Call tools')
        console.log('PASS mobile host ignores legacy remote playback commands')
        await callTools
          .getByRole('button', { name: 'Screen share', exact: true })
          .click()
        console.log('PASS phone-sized tool panels and local video playback')
        await callTools.getByLabel('Share long edge').selectOption('720')
        await callTools.getByLabel('Share frame rate').selectOption('6')
        await callTools.getByLabel('Share per viewer').selectOption('750')
        await callTools
          .getByRole('button', { name: 'Close', exact: true })
          .click()
        await click('Share screen')
        await page
          .getByRole('button', { name: 'Stop sharing screen' })
          .waitFor()
        assert(await page.evaluate(() => window.projecting))
        for (
          let i = 0;
          i < 60 && peer.prefs.callMedia?.quality.kbps !== 750;
          i++
        )
          await page.waitForTimeout(50)
        assert.deepEqual(peer.prefs.callMedia?.quality, {
          width: 720,
          fps: 6,
          kbps: 750,
        })
        assert.equal(peer.prefs.callMedia.movieVolume, 23)
        console.log(
          'PASS Android call shortcut at 320 and 360, movie volume, mute restore and remembered screen quality',
        )
        await click('Stop sharing screen')
        assert.equal(await page.evaluate(() => window.projecting), false)
        console.log(
          'PASS Android projection bridge starts and stops a simulated screen track',
        )
        await click('Disconnect')
        for (let i = 0; i < 100 && peer.callKey; i++)
          await page.waitForTimeout(30)
        assert(!peer.callKey)
        await peer.friends
          .friend(friend.me)
          .request('friend', { user: friend.me, action: 'remove' })
        await page
          .getByRole('button', { name: 'Add friend', exact: true })
          .waitFor()
        console.log(
          'PASS Android friend QR, clipboard, approval and direct video call controls without a Network',
        )
      } finally {
        await other.stop()
        peer.friends.configure({ isolated: true })
        await swarm.destroy()
      }
    }
    await click('Discover public Networks')
    await page.locator('.disCard').getByText('Gnode Community').waitFor()
    await page.screenshot({ path: 'test-output/mobile-directory.png' })
    await click('Close')
    await click('Settings')
    await click('Check for updates')
    await page.locator('.updateSettings .viewRelease').waitFor()
    await click('Notifications')
    assert.equal(
      await page.getByLabel('Default for Networks').inputValue(),
      'mentions',
    )
    const backgroundChat = page.getByLabel('Stay connected in the background')
    assert.equal(await backgroundChat.isChecked(), false)
    await backgroundChat.check()
    await page.getByLabel('Enable message notifications').uncheck()
    await click('Save changes')
    assert.equal(peer.prefs.alerts, false)
    assert.equal(peer.prefs.keepConnected, true)
    await click('Notifications')
    assert.equal(await backgroundChat.isChecked(), true)
    await backgroundChat.uncheck()
    await page.getByLabel('Enable message notifications').check()
    await click('Save changes')
    await click('Account & recovery')
    await page.getByRole('button', { name: /Set up recovery phrase/ }).click()
    await page.getByLabel('Phrase password').fill('test-mobile-password')
    await page.getByLabel('Confirm password').fill('test-mobile-password')
    await click('Reveal 24 words')
    await page.locator('.rcWords').waitFor()
    assert.equal(await page.locator('.rcWords li').count(), 24)
    await page.evaluate(() => window.dispatchEvent(new Event('background')))
    await page.locator('.rcWords').waitFor({ state: 'detached' })
    await click('Close')
    await click('Settings')
    console.log(
      'PASS mobile phrase privacy, manual release check and global notifications',
    )
    await click('Profile')
    await photo()
    await page.getByLabel('Display name').fill('River')
    await page.getByLabel('Custom status').fill('At home')
    await page.getByLabel('Clear status after').selectOption('60')
    await click('Show identity QR')
    await page.locator('.identityQR').waitFor()
    await click('Save changes')
    assert(peer.identity.profile.statusUntil > Date.now())
    await click('Appearance')
    await page.getByLabel('Theme').selectOption('light')
    await click('Save changes')
    await page.locator('html[data-theme=light]').waitFor()
    await click('Voice & video')
    const voiceSounds = page.getByLabel('Voice join and leave sounds')
    assert.equal(await voiceSounds.isChecked(), true)
    await voiceSounds.uncheck()
    await page.getByLabel('Default camera').selectOption('environment')
    await click('Save changes')
    await click('Voice & video')
    assert.equal(await voiceSounds.isChecked(), false)
    assert.equal(peer.prefs.voiceSounds, false)
    await voiceSounds.check()
    await click('Save changes')
    console.log('PASS mobile voice sounds default on and persist when disabled')
    await click('Connections')
    await click('Back')
    await click('Storage')
    await page.getByText(/event records/).waitFor()
    await click('Close settings')
    await click('Create a Network')
    await photo()
    await page.getByLabel('Network name').fill('Mobile chat')
    await click('Create and host')
    await page.locator('.headerPhoto img').waitFor()
    await page.getByText('Gnode 0.4.11 is available').waitFor()
    await page.screenshot({ path: 'test-output/android-updates.png' })
    await click('Update now')
    await page.waitForFunction(() => window.installed === true)
    await click('Dismiss update')
    await page.locator('.updateBanner').waitFor({ state: 'detached' })
    const primary = [...peer.hosts.values()][0]
    require('../core/load-accounts.cjs').enroll(primary, primary.m.owner)
    await click('Members')
    await page.locator('.right .memberRow img').waitFor()
    await page.getByRole('button', { name: /Test accounts.*1000/ }).click()
    await page.getByText('AmberBadger', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await page.getByText('2 / 32', { exact: true }).waitFor()
    console.log('PASS Android browses a separate 1000-account test group')
    await click('Close')
    await click('Networks')
    await page.locator('.left .drawerFoot img').waitFor()
    await click('Manage Network folders')
    const folderDialog = page.getByRole('dialog', { name: 'Network folders' })
    await folderDialog.getByLabel('Folder name').fill('Friends')
    await folderDialog.getByRole('button', { name: 'Violet' }).click()
    await folderDialog.getByRole('checkbox').first().check()
    await folderDialog.getByText('1 selected').waitFor()
    assert(
      await folderDialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          !!el.querySelector('.netIcon img'),
      ),
    )
    await folderDialog.getByRole('button', { name: 'Cancel' }).click()
    console.log(
      'PASS phone folder editor stays inside viewport with photo and selection',
    )
    const network = page.locator('.mobileRail button[title="Mobile chat"]')
    const networkPress = await page.context().newCDPSession(page)
    // Wait for the drawer transition before targeting physical coordinates.
    await network.tap({ trial: true })
    await page.evaluate(() => {
      window.gestures = []
      for (const name of [
        'pointerup',
        'pointercancel',
        'contextmenu',
        'click',
        'touchend',
      ])
        document.addEventListener(
          name,
          (e) =>
            window.gestures.push(
              name +
                ' ' +
                e.target.tagName +
                ' ' +
                !!document.querySelector('.ntMenu'),
            ),
          { capture: true, once: true },
        )
    })
    const networkRect = await network.boundingBox()
    assert(networkRect.x >= 0)

    await networkPress.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        {
          x: networkRect.x + networkRect.width / 2,
          y: networkRect.y + networkRect.height / 2,
        },
      ],
    })
    await network.evaluate(
      (node) =>
        new Promise((resolve, reject) => {
          const until = performance.now() + 2500
          function pending() {
            if (node.dataset.moving) return resolve()
            if (performance.now() > until)
              return reject(Error('Network long press did not activate'))
            requestAnimationFrame(pending)
          }
          pending()
        }),
    )
    await page.waitForTimeout(200)
    await networkPress.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await networkPress.detach()
    await page.waitForTimeout(180)
    if (!(await page.locator('.ntMenu').count()))
      throw Error(
        'Gesture events ' +
          (await page.evaluate(() => window.gestures)).join(' / '),
      )
    await click('Mute notifications')
    await network.dispatchEvent('contextmenu')
    await click('Unmute notifications')
    console.log(
      'PASS Android long press and context menu mute without switching or dragging',
    )
    const mobileHost = [...peer.hosts.values()][0]
    const inviteCount = Object.keys(mobileHost.m.invites).length
    await click('Invite a member')
    assert.equal(await page.getByLabel('Expires after').inputValue(), '1')
    assert.equal(await page.getByLabel('Maximum uses').inputValue(), '1')
    assert.equal(Object.keys(mobileHost.m.invites).length, inviteCount)
    await page.getByLabel('Expires after').selectOption('never')
    await click('Generate invite')
    await page.getByText('Never expires · 1 use', { exact: true }).waitFor()
    const nativeLink = await page.getByLabel('Invite link').inputValue()
    const code = parse(nativeLink).code
    assert.equal(mobileHost.m.invites[code].expires, null)
    assert.equal(mobileHost.m.invites[code].uses, 1)
    await click('Close')
    await send({ link: nativeLink })
    const joinInput = page.getByLabel('Invite link')
    assert.equal(await joinInput.inputValue(), nativeLink)
    await joinInput.fill('https://example.org/links/#s/' + 'A'.repeat(32))
    await page.getByText(/look up the short invite on HyperDHT/).waitFor()
    await page.getByLabel('Use Internet discovery').uncheck()
    await click('Join Network')
    await page
      .getByText(/Short links require Standard mode/)
      .first()
      .waitFor()
    assert.deepEqual(errors.splice(0), [
      'Short links require Standard mode and Internet discovery. You can use a full invite instead.',
    ])
    console.log('PASS mobile refuses short lookup when discovery is off')
    await joinInput.fill(
      'https://example.org/custom/#join/' + nativeLink.slice(13),
    )
    await page.getByText(/This link needs the primary host/).waitFor()
    await click('Close')
    console.log('PASS Android native handoff and HTTPS paste preview')
    await click('Networks')
    await click('Network hosting')
    const meshControl = page.getByRole('checkbox', { name: 'Gnode Mesh' })
    // The owner switch reflects the signed Network reply asynchronously.
    await meshControl.tap()
    await page.locator('.gmPanel').waitFor()
    assert(await meshControl.isChecked())
    assert.equal(mobileHost.m.sharing.mesh.copies, 2)
    await page.getByRole('button', { name: /Resilient/ }).click()
    await page.getByText('Target · 3 copies', { exact: true }).waitFor()
    assert(
      await page
        .locator('.gmPolicy')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    )
    await meshControl.tap()
    await page.locator('.gmPanel').waitFor({ state: 'hidden' })
    assert.equal(await meshControl.isChecked(), false)
    assert.equal(mobileHost.m.sharing.mesh, undefined)
    await click('Close')
    console.log(
      'PASS Android Mesh policy, copy target, small screen and opt out',
    )
    await click('Networks')
    await click('Network settings')
    await click('Live map')
    await page.locator('.mapRoutes path').first().waitFor({ state: 'attached' })
    await page.locator('.ctMetrics').waitFor()
    await click('Moderation')
    await page.getByLabel('Blocked words or phrases').waitFor()
    await click('My profile')
    await page.getByLabel('Tagline').waitFor()
    await click('Onboarding')
    await page.getByLabel('Community rules').waitFor()
    await click('Media library')
    const mediaLibrary = page.locator('.ml')
    await mediaLibrary
      .getByRole('button', { name: 'Stickers', exact: true })
      .tap()
    await mediaLibrary.getByLabel('Upload sticker').waitFor()
    await mediaLibrary
      .getByRole('button', { name: 'Sounds', exact: true })
      .tap()
    await mediaLibrary.getByLabel('Upload sound').setInputFiles({
      name: 'test.wav',
      mimeType: 'audio/wav',
      buffer: fs.readFileSync('assets/board/toot.wav'),
    })
    await mediaLibrary.getByLabel('Gain', { exact: true }).fill('65')
    await mediaLibrary.getByRole('button', { name: 'Preview sound' }).tap()
    assert(
      await mediaLibrary.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    )
    await mediaLibrary.getByRole('button', { name: 'Cancel' }).tap()
    console.log(
      'PASS Android live host map, profile banner, rules and media library controls',
    )
    await click('Invites')
    await page
      .locator('.nsLine')
      .filter({ hasText: code.slice(0, 7) })
      .getByText(/Never expires/)
      .waitFor()
    console.log('PASS Android no-expiry invite creation and management')
    await click('Audit log')
    await page.screenshot({ path: 'test-output/mobile-audit.png' })
    await click('Close')
    await click('Networks')
    await click('Network photo')
    await click('Remove')
    await click('Save changes')
    await page.locator('.headerPhoto').waitFor({ state: 'detached' })
    console.log(
      'PASS profile, settings, Network photo creation/removal and both drawers',
    )
    const post = async (text) => {
      await page.getByLabel('Message', { exact: true }).fill(text)
      await click('Send')
      await page
        .locator('article')
        .filter({ hasText: text })
        .locator('.messageOptions')
        .waitFor()
    }
    await post('Hello')
    await click('Members')
    await page.locator('.memberRow .row').first().click()
    await click('Create role')
    await page.getByLabel('Role name').fill('Violet')
    await page.getByLabel('Color', { exact: true }).fill('#9955cc')
    await click('Create role')
    await click('Edit roles')
    await click('Violet')
    await click('Save roles')
    await page.waitForFunction(
      () =>
        document.querySelector('article b')?.style.color ===
        'rgb(153, 85, 204)',
    )
    await click('Close')
    await click('Networks')
    await click('Network settings')
    await click('Roles')
    await require('./role-editor.cjs')(page, 'android')
    await click('Close')
    await page.waitForFunction(
      () =>
        document.querySelector('article b')?.style.color ===
        'rgb(67, 217, 170)',
    )
    console.log('PASS Android role creation, self-assignment and live edits')
    await click('Message actions')
    await click('👍')
    await page.locator('.reaction[aria-pressed=true]').waitFor()
    await click('Message actions')
    await click('More reactions')
    await page.getByLabel('Search emoji').fill('otter')
    await click('Otter')
    await page
      .locator('.reaction[aria-pressed=true]')
      .filter({ hasText: '\u{1f9a6}' })
      .waitFor()
    await click('Emoji')
    await click('Otter')
    const emojiInput = page.getByLabel('Message', { exact: true })
    assert.equal(await emojiInput.inputValue(), '\u{1f9a6}')
    await emojiInput.fill('')
    console.log('PASS Android full reaction picker and composer emoji')
    await require('./formatting.cjs')(page)
    await click('Message actions')
    await click('Reply')
    await post('World')
    assert.equal(
      await page
        .locator('article b')
        .last()
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(67, 217, 170)',
    )
    await page
      .getByText('Hello', { exact: true })
      .and(page.locator('.quoted'))
      .waitFor()
    await click('Message actions')
    const bottom = page.getByLabel('Message', { exact: true })
    await bottom.fill('Draft to keep')
    await click('Edit message')
    await page.locator('article .inlineEdit textarea').waitFor()
    const revised = 'Revised 🙂\nSecond line'
    await page.locator('article .inlineEdit textarea').fill(revised)
    await page.screenshot({ path: 'test-output/android-inline.png' })
    await click('Save changes')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor()
    assert.equal(await bottom.inputValue(), 'Draft to keep')
    await bottom.fill('')
    await page.locator('article .copy').last().dispatchEvent('contextmenu')
    await click('Copy text')
    assert.equal(await page.evaluate(() => window.copied), revised)
    await page.getByText('Copied to clipboard').waitFor()
    await click('Message actions')
    await click('Delete message')
    await click('Delete message')
    await page
      .getByText(/Revised/)
      .first()
      .waitFor({ state: 'detached' })
    const c = [...peer.clients.values()][0]
    await c.request('channel', {
      id: c.meta.channels[0].id,
      channel: { ...c.meta.channels[0], welcome: 'Welcome to Gnode!' },
    })
    await page
      .locator('.channelWelcome')
      .getByText('Welcome to Gnode!')
      .waitFor()
    assert.equal(await page.locator('.updateBanner').count(), 0)
    await require('./poll-ui.cjs')(page, 'android')
    await page.locator('.pollOption').first().click()
    await page.locator('.pollOption[aria-pressed=true]').waitFor()
    await page.setViewportSize({ width: 320, height: 640 })
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    assert.equal(peer.prefs.facing, 'environment')
    const guest = newSeed()
    const addGuest = async (host) => {
      const route = parse(host.makeInvite(1, 1))
      route.hosts = route.hosts.slice(-1)
      const client = new Client(
        new DesktopStore(':memory:', decode(newSeed())),
        guest,
        { name: 'Sky' },
        route,
      ).start()
      guests.push(client)
      for (let i = 0; i < 100 && client.status !== 'Connected'; i++)
        await page.waitForTimeout(40)
      assert.equal(client.status, 'Connected')
      return client
    }
    const sky = await addGuest(peer.hosts.get(c.key))
    await click('Say hi')
    const chick = page.getByRole('button', { name: 'Send Chick welcome GIF' })
    peer.greetings.Chick = await chick.locator('img').getAttribute('src')
    assert(peer.greetings.Chick.startsWith('data:image/gif;base64,'))
    await chick.tap()
    for (
      let i = 0;
      i < 200 &&
      ![...sky.messages.values()].some((m) => m.file?.name === 'Chick.gif');
      i++
    )
      await page.waitForTimeout(30)
    const greeting = [...sky.messages.values()].find(
      (m) => m.file?.name === 'Chick.gif',
    )
    assert.equal(greeting?.reply, sky.meta.welcomes[0].id)
    assert.equal(greeting.file.url, peer.greetings.Chick)
    const sticker = page.locator('.gifMessage img').last()
    await sticker.waitFor()
    assert.deepEqual(
      await sticker.evaluate((img) =>
        [img, img.closest('.imageThumb'), img.closest('.gifMessage')].map(
          (node) => getComputedStyle(node).backgroundColor,
        ),
      ),
      Array(3).fill('rgba(0, 0, 0, 0)'),
    )
    console.log(
      'PASS Android join notification sends a local Chick GIF to the new member',
    )
    await click('Members')
    const guestRow = page.locator('.memberRow .row').filter({ hasText: 'Sky' })
    await guestRow.dispatchEvent('pointerdown', {
      pointerType: 'touch',
      isPrimary: true,
      clientX: 180,
      clientY: 240,
    })
    await page.getByRole('menuitem', { name: 'Ban', exact: true }).waitFor()
    await page.getByRole('menuitem', { name: 'Send friend request' }).click()
    await page.waitForFunction(
      () => !document.querySelector('dialog.memberActions'),
    )
    for (let i = 0; i < 100 && !sky.meta.social?.length; i++)
      await page.waitForTimeout(35)
    assert.equal(sky.meta.social?.[0].from, c.me)
    await sky.request('friend', { action: 'accept', user: c.me })
    await page.waitForTimeout(800)
    await guestRow.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Remove friend' }).waitFor()
    await page.getByRole('menuitem', { name: 'View profile' }).click()
    console.log('PASS Android long press, friend request and member profile')
    await click('Edit roles')
    await click('Designer')
    await click('Studio')
    await page.screenshot({ path: 'test-output/android-role-selection.png' })
    await click('Save roles')
    await page.locator('.mrBadge').nth(1).waitFor()
    assert.deepEqual(await page.locator('.mrBadge').allTextContents(), [
      'Designer',
      'Studio',
    ])
    assert(
      await page
        .locator('.memberRoles')
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    )
    await page.screenshot({ path: 'test-output/android-role-profile.png' })
    await click('Close')
    const composer = page.getByLabel('Message', { exact: true })
    await composer.fill('See #')
    await page.locator('.tagMenu [role=option]').first().tap()
    assert.match(await composer.inputValue(), /^See #.+ /)
    console.log('PASS mobile channel mention picker and tap selection')
    await composer.fill('Hey @')
    const menu = page.getByRole('listbox', { name: 'Mentions' })
    await menu.waitFor()
    await page.screenshot({ path: 'test-output/android-mention-picker.png' })
    await menu.getByText('@here').waitFor()
    await menu.getByText('@everyone').waitFor()
    await menu.getByRole('option', { name: /Sky/ }).tap()
    assert.equal(await composer.inputValue(), 'Hey @Sky ')
    await click('Send')
    await page.locator('article .tagLink').waitFor()
    await click('Message actions')
    await click('Edit message')
    const edit = page.getByRole('textbox', {
      name: 'Edit message',
      exact: true,
    })
    await edit.fill('Hello @sk')
    await menu.getByRole('option', { name: /Sky/ }).tap()
    await click('Save changes')
    await page
      .locator('article')
      .filter({ hasText: 'Hello @Sky' })
      .locator('.tagLink')
      .waitFor()
    const channel = c.meta.channels[0].id
    sky.post(channel, {
      text: 'Thanks @River',
      mentions: [{ id: c.me, start: 7, end: 13 }],
    })
    const tagged = page.locator('article[data-mentioned=true] .tagLink')
    await tagged.waitFor()
    await page.screenshot({ path: 'test-output/android-mention-received.png' })
    const fromSky = page
      .locator('article[data-mentioned=true]')
      .filter({ hasText: 'Thanks' })
    const authorName = fromSky.locator('.authorName')
    await authorName.scrollIntoViewIfNeeded()
    const nameBox = await authorName.boundingBox()
    const press = await page.context().newCDPSession(page)
    await press.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: nameBox.x + nameBox.width / 2, y: nameBox.y + nameBox.height / 2 },
      ],
    })
    await page.waitForTimeout(680)
    await press.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await press.detach()
    await page.waitForTimeout(100)
    assert.equal(
      await page.locator('dialog.memberActions[open]').count(),
      1,
      'Lifting the opening finger must not activate a menu item',
    )
    await page.getByRole('menuitem', { name: 'Remove friend' }).waitFor()
    await page.getByRole('menuitem', { name: 'Ban', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog.memberActions').waitFor({ state: 'detached' })
    await fromSky.locator('.authorPhoto .avatar').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'View profile' }).tap()
    await page.getByText('Member profile', { exact: true }).waitFor()
    await click('Close')
    await authorName.tap()
    await page.getByText('Member profile', { exact: true }).waitFor()
    await click('Close')
    console.log(
      'PASS Android chat author long press, avatar menu and profile tap',
    )
    await tagged.tap()
    await page.getByText('Member profile', { exact: true }).waitFor()
    await click('Close')
    console.log(
      'PASS Android mention picker, tap selection, highlights and profile links',
    )
    await composer.fill('Studio time @des')
    await menu.getByText('@Designer').tap()
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@Designer' })
      .waitFor()
    await composer.fill('Welcome @everyone!')
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@everyone' })
      .waitFor()
    await composer.fill('Who is @he')
    await menu.getByText('@here').tap()
    await click('Send')
    await page
      .locator('article .tagAudience')
      .filter({ hasText: '@here' })
      .waitFor()
    await page.screenshot({ path: 'test-output/android-group-mentions.png' })
    await click('Direct messages')
    await click('New conversation')
    await page.locator('.dmChoices .dmItem').filter({ hasText: 'Sky' }).click()
    await click('Open conversation')
    await page.locator('.dmWarning').waitFor()
    await composer.fill('@')
    await menu.waitFor()
    assert.equal(await menu.getByRole('option').count(), 2)
    await composer.press('Escape')
    await post('First private note')
    await page.screenshot({ path: 'test-output/mobile-warning.png' })
    // Simulate an existing friendship made before direct offers were supported.
    await sky.request('friend', { action: 'remove', user: c.me })
    await sky.request('friend', { action: 'add', user: c.me })
    await click('Stay connected')
    const dmGuide = page.getByRole('dialog', { name: 'Stay connected' })
    await dmGuide.getByRole('button', { name: 'Accept friend request' }).tap()
    await dmGuide.getByLabel(/I trust this friend/).check()
    await dmGuide.getByRole('button', { name: 'Enable direct DMs' }).tap()
    await dmGuide.getByText(/Waiting for your friend to enable/).waitFor()
    await dmGuide.locator('summary').tap()
    console.log('PASS mobile Stay connected upgrades an existing friendship')
    await click('Create a Network')
    await page.getByLabel('Network name').fill('Quiet room')
    await click('Create and host')
    await page.getByText('Quiet room', { exact: true }).waitFor()
    const second = await addGuest([...peer.hosts.values()][1])
    await click('Networks')
    await page
      .locator('.mobileRail')
      .getByRole('button', { name: 'Mobile chat' })
      .click()
    await page.locator('.bar').getByText('Mobile chat').waitFor()
    await page.locator('.drawerBody').getByText('Lounge').waitFor()
    await page.screenshot({ path: 'test-output/mobile-rail.png' })
    const touch = await page.context().newCDPSession(page)
    const touchDrag = async (from, to, hold) => {
      const a = await from.boundingBox(),
        b = await to.boundingBox()
      const point = (type, x, y) =>
        touch.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
        })
      await point('touchStart', a.x + a.width / 2, a.y + a.height / 2)
      if (hold) await page.waitForTimeout(410)
      await point('touchMove', b.x + b.width / 2, b.y + b.height - 6)
      await point('touchEnd')
    }
    const bubbles = page.locator('.mobileRail [data-sort=network]')
    await touchDrag(bubbles.first(), bubbles.last(), true)
    await page.waitForFunction(
      () =>
        document.querySelector('.mobileRail [data-sort=network]')?.title ===
        'Quiet room',
    )
    assert.equal(peer.db.get('routes')[0].key, second.key)
    const grips = page.locator('.channelGrip')
    await touchDrag(grips.first(), grips.last(), false)
    await page.waitForFunction(() =>
      document.querySelector('.sortChannel')?.innerText.includes('Lounge'),
    )
    await touch.detach()
    // Channel drag suppresses synthetic clicks for 350ms.
    await page.waitForTimeout(375)
    console.log('PASS touch drag on Network bubbles and channel grips')
    const channelId = await c.request('channel', {
      channel: { name: 'second-chat', type: 'text' },
    })
    await page.locator('.drawerBody').getByText('second-chat').click()
    await page
      .locator('header')
      .getByText(/second-chat/)
      .waitFor()
    await click('Networks')
    const switchNetwork = async (name) => {
      await page
        .locator('.mobileRail')
        .getByRole('button', { name, exact: true })
        .click()
      await page.locator('.bar').getByText(name, { exact: true }).waitFor()
    }
    await switchNetwork('Quiet room')
    await switchNetwork('Mobile chat')
    await page
      .locator('button.chosen')
      .filter({ hasText: 'second-chat' })
      .waitFor()
    assert.equal(peer.db.get('lastChannels')[c.key], channelId)
    await page.locator('.mobileRail .dmBubble').click()
    await page.getByText('First private note').waitFor()
    await click('Direct messages')
    await page.locator('.dmList .dmItem').click()
    await page.locator('.dmPaths').getByText('Quiet room').click()
    await page.locator('.dmRoute').getByText('Sending via Quiet room').waitFor()
    assert.equal(await page.locator('.dmWarning').count(), 0)
    await post('Second private note')
    await page.getByText('First private note').waitFor()
    await page.screenshot({ path: 'test-output/mobile-shared.png' })
    const status = page
      .locator('article')
      .filter({ hasText: 'First private note' })
      .locator('.dmStatus')
    await status.scrollIntoViewIfNeeded()
    const rect = await status.boundingBox()
    const hold = await page.context().newCDPSession(page)
    assert.equal(await page.locator('article .dmSource:visible').count(), 0)
    await hold.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      ],
    })
    await page.waitForTimeout(625)
    await status.getByText('Via Mobile chat').waitFor()
    await page.screenshot({ path: 'test-output/mobile-dm-status.png' })
    await hold.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await hold.detach()
    await status.locator('.dmSource').waitFor({ state: 'hidden' })
    console.log('PASS long press shows the original DM Network only while held')
    simulateFailure = true
    peer.emit()
    await page
      .locator('.dmFailedVia')
      .filter({ hasText: 'via Mobile chat' })
      .waitFor()
    simulateFailure = false
    peer.emit()
    await page.locator('.dmFailedVia').waitFor({ state: 'detached' })
    console.log('PASS failed DM shows the original Network immediately')
    await page.locator('article .messageOptions').first().click()
    await click('Copy text')
    assert.equal(await page.evaluate(() => window.copied), 'First private note')
    console.log('PASS mobile copy from edited reply and cross-Network DM')
    const dm = 'dm:' + [sky.me, c.me].sort().join(',')
    const read = (client) =>
      [...client.messages.values()]
        .filter((m) => m.room === dm)
        .map((m) => m.text)
    assert.deepEqual(read(sky), ['First private note'])
    assert.deepEqual(read(second), ['Second private note'])
    await click('Networks')
    await page
      .locator('.mobileRail')
      .getByRole('button', { name: 'Mobile chat' })
      .click()
    await page
      .locator('button.chosen')
      .filter({ hasText: 'second-chat' })
      .waitFor()
    await c.request('remove', { id: channelId })
    await page.locator('button.chosen').filter({ hasText: 'general' }).waitFor()
    console.log(
      'PASS Android per-Network channels, removed-channel fallback and last DM',
    )
    sky.post(dm, { text: 'Check this out' })
    second.post(dm, { text: 'And this' })
    await page
      .getByRole('button', { name: 'Sky · 2 unread messages' })
      .waitFor()
    assert.equal(await page.locator('.mobileRail .unreadDM').count(), 1)
    await page.screenshot({ path: 'test-output/mobile-unread.png' })
    await page.locator('.mobileRail .unreadDM').click()
    await page.getByText('And this').waitFor()
    await click('Networks')
    await page.locator('.mobileRail').waitFor()
    await page
      .locator('.mobileRail .unreadDM')
      .waitFor({ state: 'detached', timeout: 3500 })
    assert.equal(
      require('../core/unread.cjs').counts(peer.clients)[dm],
      undefined,
    )
    await click('Close')
    console.log('PASS mobile unread bubble, aggregate count and clearing')
    console.log(
      'PASS mobile DM guide, Network rail, dual history and separate delivery',
    )
    await click('Search GIFs')
    await page.getByLabel('Search GifSnap').fill('hello')
    await click('Attach Gnode hello')
    await page.getByAltText('Selected GIF').waitFor()
    await click('Send')
    await page.locator('.gifMessage img').waitFor()
    await page.waitForFunction(
      () => document.querySelector('.gifMessage img')?.naturalWidth === 96,
    )
    await page
      .locator('article')
      .filter({ has: page.locator('.gifMessage') })
      .locator('.messageOptions')
      .waitFor()
    assert.ok(
      [sky, second].some((client) =>
        [...client.messages.values()].some(
          (m) => m.room === dm && m.file?.name === 'Gnode hello.gif',
        ),
      ),
    )
    console.log(
      'PASS mobile release banner, GIF search, DM send and inline image',
    )
    await page.locator('.gifMessage img').click()
    await click('Zoom in')
    await page.getByText('140%').waitFor()
    await click('Open in browser')
    await page.waitForFunction(() => window.browserLink)
    const url = await page.evaluate(() => window.browserLink)
    const external = await browser.newPage()
    await external.goto(url)
    await external.waitForFunction(
      () => document.querySelector('img')?.naturalWidth === 96,
    )
    await external.close()
    assert.equal(await page.evaluate(() => window.goBack()), true)
    await page.locator('dialog.imageViewer').waitFor({ state: 'detached' })
    console.log('PASS Android image viewer, zoom, browser display and Back')
    const audio = await page.evaluate(async () => {
      const context = new AudioContext()
      const dest = context.createMediaStreamDestination()
      const oscillator = context.createOscillator()
      oscillator.connect(dest)
      oscillator.start()
      await context.resume()
      const recorder = new MediaRecorder(dest.stream, {
        mimeType: 'audio/webm',
      })
      const clip = new Promise((resolve) => {
        recorder.ondataavailable = (event) => resolve(event.data)
      })
      recorder.start()
      await new Promise((resolve) => setTimeout(resolve, 500))
      recorder.stop()
      const blob = await clip
      await context.close()
      return new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.readAsDataURL(new Blob([blob], { type: 'audio/webm' }))
      })
    })
    sky.post(dm, { text: '', file: { name: 'Voice message.webm', url: audio } })
    const recording = page.locator('article audio[controls]').first()
    await recording.scrollIntoViewIfNeeded()
    await page.waitForFunction(
      () => document.querySelector('article audio')?.readyState >= 1,
    )
    await recording.evaluate(async (player) => {
      player.muted = true
      await player.play()
    })
    assert.equal(await page.getByText(/Voice message\.webm/).count(), 0)
    await page.screenshot({ path: 'test-output/mobile-recording.png' })
    console.log('PASS mobile voice playback without the filename')
    const Host = require('../core/host.cjs')
    const { id } = require('../core/crypto.cjs')
    const incoming = await new Host(
      new DesktopStore(':memory:', decode(newSeed())),
      {
        name: 'Catch up',
        seed: newSeed(),
        owner: id(guest),
        bind: '127.0.0.1',
      },
    ).start()
    try {
      const writer = await addGuest(incoming)
      for (let i = 0; i < 28; i++)
        writer.post(incoming.m.channels[0].id, { text: 'Context ' + i })
      for (let i = 0; i < 250 && writer.pending.length; i++)
        await page.waitForTimeout(30)
      assert.equal(writer.pending.length, 0)
      await peer.run({
        op: 'join',
        link: incoming.makeInvite(1, 1),
        internet: false,
      })
      await page.getByText('Context 27', { exact: true }).waitFor()
      await page.waitForTimeout(300)
      assert.equal(await page.locator('article').count(), 25)
      await page
        .locator('section')
        .filter({ hasText: 'Context 27' })
        .last()
        .evaluate((el) => (el.scrollTop = 1))
      await page.getByText('Context 0', { exact: true }).waitFor()
      assert.equal(await page.locator('article').count(), 28)
      console.log(
        'PASS Android new Network loads 25 posts and scrolls up to fetch the rest',
      )
    } finally {
      await incoming.stop()
    }
    const standbyTest = await new Host(
      new DesktopStore(':memory:', decode(newSeed())),
      {
        name: 'Offline join',
        seed: newSeed(),
        owner: id(newSeed()),
        hosting: 'community',
        bind: '127.0.0.1',
      },
    ).start()
    try {
      standbyTest.opts.advertise = [
        { host: '127.0.0.1', port: standbyTest.opts.port },
      ]
      const volunteer = await addGuest(standbyTest)
      await volunteer.pool.volunteer(true)
      const link = standbyTest.makeInvite(1, 1, 'member', true)
      standbyTest.broadcast()
      for (let i = 0; i < 100 && !volunteer.pool.proof?.data.admission; i++)
        await page.waitForTimeout(40)
      assert(volunteer.pool.proof?.data.admission)
      await standbyTest.stop()
      await peer.run({ op: 'join', link, internet: false })
      const fresh = peer.clients.get(standbyTest.key)
      for (let i = 0; i < 200 && fresh.status !== 'Connected'; i++)
        await page.waitForTimeout(50)
      assert(fresh.meta?.provisional)
      // The listener can accept before the volunteer's own chat client
      // reconnects. Reply only after it has received the member and message.
      const testRoom = standbyTest.m.channels[0].id
      const sent = fresh.post(testRoom, { text: 'Hello from the phone' })
      for (let i = 0; i < 250 && !volunteer.messages.has(sent); i++)
        await page.waitForTimeout(40)
      assert.equal(volunteer.messages.get(sent)?.text, 'Hello from the phone')
      assert(volunteer.meta.members[fresh.me])
      const reply = volunteer.post(testRoom, { text: 'Welcome while offline' })
      for (let i = 0; i < 250 && !fresh.messages.has(reply); i++)
        await page.waitForTimeout(40)
      assert.equal(fresh.messages.get(reply)?.text, 'Welcome while offline')
      await page.getByText('Welcome while offline', { exact: true }).waitFor()
      console.log(
        'PASS new Android account joins through volunteer with primary offline',
      )
    } finally {
      if (!standbyTest.stopping) await standbyTest.stop()
    }
    // Upgrade the original Network friendship. The test peer is offline
    // from the public DHT, so this also exercises the durable sender queue.
    const Friends = require('../core/friends.cjs')
    sky.friends = new Friends(
      sky.db,
      { seed: sky.seed, profile: sky.profile },
      () => {},
      { isolated: true },
    )
    await sky.request('friend', { action: 'link', user: c.me, trusted: true })
    for (let i = 0; i < 100 && !peer.friends.channels.size; i++)
      await page.waitForTimeout(40)
    const direct = [...peer.friends.channels.values()][0]
    assert(direct)
    await peer.run({ op: 'select', key: direct.key, room: dm })
    await page
      .locator('.dmFriend')
      .getByText(/Direct messages queue/)
      .waitFor()
    await composer.fill('Queued for my friend')
    await page.getByRole('button', { name: 'Send', exact: true }).last().click()
    await page.getByText('Queued for my friend', { exact: true }).waitFor()
    assert.equal(direct.pending.length, 1)
    await sky.friends.stop()
    console.log('PASS mobile direct friend route and offline queue')
    assert.deepEqual(errors, [])
    console.log(
      'PASS messages, reactions, replies, editing, deletion and voting',
    )
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    throw e
  } finally {
    await peer.friends?.stop()
    for (const client of guests) await client.stop()
    for (const c of peer.clients.values()) await c.stop()
    for (const h of peer.hosts.values()) await h.stop()
    clearTimeout(peer.timer)
    await browser.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
