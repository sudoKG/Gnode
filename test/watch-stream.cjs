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

async function join(page) {
  await click(page.locator('.gnWatchInvite'), 'Watch together')
  const panel = page.locator('.gnCallWindow')
  await panel.locator('.gnFilm video').waitFor()
  assert.equal(await panel.locator('input[type=file],.gnScrub').count(), 0)
  assert.equal(
    await panel
      .getByRole('button', { name: /Pause all|Play together/ })
      .count(),
    0,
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
  await click(page, 'Call tools')
  const panel = page.locator('.gnCallWindow')
  await click(panel, 'Watch together')
  await panel
    .getByLabel('Choose local video')
    .setInputFiles('test/watch-fixture.webm')
  await click(panel, 'Play together')
  await page.waitForFunction(
    () => document.querySelector('.gnFilm video')?.currentTime > 0.5,
    null,
    { timeout: 9000 },
  )
  return panel
}
module.exports = { frame, join, share }
