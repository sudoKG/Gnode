const assert = require('node:assert/strict')
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).last().click()

// The fixture is red for 12 seconds and then green, with an Opus test tone.
// A local media clock advancing or a negotiated but silent track is not enough.
async function frame(page, green = false) {
  await page.waitForFunction(
    (green) => {
      const v = document.querySelector('.gnFilm video')
      if (!v?.srcObject || v.paused || !v.videoWidth || v.readyState < 2)
        return false
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(v, 0, 0, 1, 1)
      const [r, g] = ctx.getImageData(0, 0, 1, 1).data
      return green ? g > 80 && r < 50 : r > 150 && g < 50
    },
    green,
    { timeout: 12000 },
  )
}

async function join(page, shared = false) {
  const panel = page.locator('.tiles > .tile.gnWatch')
  await click(panel, 'Join stream')
  await panel.locator('.gnFilm video').waitFor()
  assert.equal(await page.locator('.gnCallWindow,.gnMini').count(), 0)
  assert.equal(await panel.locator('input[type=file]').count(), 0)
  assert.equal(
    await panel
      .getByRole('button', { name: /Pause all|Play together/ })
      .count(),
    shared ? 1 : 0,
  )
  await frame(page)
  const audible = await panel.locator('.gnFilm video').evaluate(async (el) => {
    const ctx = new AudioContext()
    try {
      await ctx.resume()
      const node = ctx.createMediaStreamSource(el.srcObject)
      const analyser = ctx.createAnalyser()
      node.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      for (let i = 0; i < 80; i++) {
        analyser.getByteFrequencyData(data)
        if (data[Math.round((440 * analyser.fftSize) / ctx.sampleRate)] > 70)
          return true
        await new Promise((r) => setTimeout(r, 50))
      }
      return false
    } finally {
      await ctx.close()
    }
  })
  assert(audible, 'viewer should receive the shared video audio')
  return panel
}
async function share(page) {
  const picker = page.waitForEvent('filechooser')
  await click(page.locator('.callbar'), 'Watch together')
  await (await picker).setFiles('test/watch-fixture.webm')
  const panel = page.locator('.tiles > .tile.gnWatch')
  assert.equal(await page.locator('.gnCallWindow,.gnMini').count(), 0)
  await click(panel, 'Play together')
  await page.waitForFunction(
    () => document.querySelector('.gnFilm video')?.currentTime > 0.5,
    null,
    { timeout: 9000 },
  )
  return panel
}
// Observe the decoded audio after Android's local gain stage. The analyser
// has no output connection, so the test never creates another playback path.
async function observeMix(phone) {
  await phone.evaluate(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...args) {
      const result = connect.call(this, destination, ...args)
      if (
        this instanceof MediaStreamAudioSourceNode &&
        destination instanceof GainNode
      ) {
        const analyser = this.context.createAnalyser()
        destination.connect(analyser)
        window.movieMeter = () => {
          const samples = new Float32Array(analyser.fftSize)
          analyser.getFloatTimeDomainData(samples)
          return Math.max(...samples)
        }
      }
      return result
    }
  })
}
async function checkMix(phone, panel) {
  await phone.waitForFunction(() => window.movieMeter?.() > 0.03, null, {
    timeout: 5000,
  })
  const peak = await phone.evaluate(() => window.movieMeter())
  const slider = panel.getByLabel('Movie volume')
  await slider.fill('25')
  await phone.waitForFunction(
    (original) => {
      const ratio = window.movieMeter() / original
      return ratio > 0.16 && ratio < 0.34
    },
    peak,
    { timeout: 5000 },
  )
  await click(panel, 'Mute movie')
  await phone.waitForFunction(() => window.movieMeter() === 0, null, {
    timeout: 5000,
  })
  await click(panel, 'Unmute movie')
  assert.equal(await slider.inputValue(), '25')
  await phone.waitForFunction(() => window.movieMeter() > 0.005, null, {
    timeout: 5000,
  })
  console.log(
    'PASS Android movie playback measured at full volume, 25 percent, mute and unmute',
  )
}
module.exports = { frame, join, share, observeMix, checkMix }
