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
  await click(page, 'Choose local video')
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

// Offline guest only. Feed HLS.js a synthetic MPEG transport stream and
// simulate the provider's iframe API. The Gnode call and signaling are real.
module.exports.links = async function (a, b) {
  const panel = a.locator('.tiles > .tile.gnWatch')
  const other = b.locator('.tiles > .tile.gnWatch')
  async function start(link) {
    await click(a.locator('.callbar'), 'Watch together')
    const input = panel.getByLabel('Video link')
    await input.waitFor()
    assert.equal(
      await panel
        .getByRole('button', { name: 'YouTube', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    )
    const layout = await panel.evaluate((el) => {
      const widths = [290, 355, 580]
      const original = el.style.width
      const ok = widths.every((w) => {
        el.style.width = w + 'px'
        return [
          el,
          ...el.querySelectorAll(
            'button,.gnSourcePanel,.gnSourceEntry,.gnSourceButtons,.gnSourceHint',
          ),
        ].every(
          (n) =>
            n.scrollWidth <= n.clientWidth + 1 &&
            n.scrollHeight <= n.clientHeight + 1,
        )
      })
      el.style.width = original
      return ok
    })
    assert(layout, 'Watch Together controls fit narrow and wide tiles')
    await input.fill(link)
    assert.equal(
      await panel
        .getByRole('button', {
          name: link.includes('m3u8') ? 'Live IPTV' : 'YouTube',
          exact: true,
        })
        .getAttribute('aria-pressed'),
      'true',
    )
    await click(panel, 'Share')
  }
  await a.evaluate((ts) => {
    const original = window.fetch
    window.fixtureRequests = []
    window.fetch = async function (request, ...args) {
      if (!request.url?.startsWith('https://video.invalid/'))
        return original(request, ...args)
      window.fixtureRequests.push([
        request.credentials,
        request.redirect,
        request.referrerPolicy,
      ])
      const playlist =
        '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:6,\n0.ts\n#EXTINF:6,\n1.ts\n#EXTINF:6,\n2.ts\n#EXT-X-ENDLIST\n'
      const resp = new Response(
        request.url.includes('.m3u8')
          ? playlist
          : Uint8Array.from(atob(ts), (x) => x.charCodeAt(0)),
      )
      Object.defineProperty(resp, 'url', { value: request.url })
      return resp
    }
    window.undoFixture = () => {
      window.fetch = original
    }
  }, require('node:fs').readFileSync('test/watch-fixture.mpegts').toString('base64'))
  await start('https://video.invalid/live.m3u8?key=private-token')
  await other.getByText(/is sharing live IPTV/).waitFor()
  assert(!(await other.innerText()).includes('private-token'))
  await join(b, false)
  const requests = await a.evaluate(() => {
    window.undoFixture()
    return window.fixtureRequests
  })
  assert(requests.length >= 2)
  for (const r of requests)
    assert.deepEqual(r, ['omit', 'error', 'no-referrer'])
  await click(panel, 'Stop sharing')
  await other.waitFor({ state: 'detached' })
  console.log(
    'PASS sender-only HLS fetch, video and audio in second call participant',
  )
  // Serve the real bootstrap when explicitly staged for the offline guest.
  // Replace only the remote video endpoint with a cross-origin test document.
  const fs = require('node:fs')
  const file = '.cache/youtube-api-lab.json'
  const widget =
    fs.existsSync(file) &&
    JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  const apiURL = 'https://www.youtube.com/iframe_api'
  const embed = 'https://www.youtube-nocookie.com/embed/abcdefghijk*'
  const prepare = async (page) => {
    const serve = (body) => (route) =>
      route.fulfill({ contentType: 'application/javascript', body })
    await page.route(
      apiURL,
      serve(
        widget
          ? widget.api
          : '// Offline stub installed when the wrapper loads',
      ),
    )
    if (!widget) return
    await page.route(widget.src, serve(widget.widget))
    await page.route(embed, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><script>let playing=1;window.addEventListener("message",e=>{' +
          'if(e.source!==parent)return;const m=JSON.parse(e.data);' +
          'function send(event,info){parent.postMessage(JSON.stringify({channel:m.channel,id:m.id,event,info}),"*")}' +
          'if(m.event==="listening"){send("initialDelivery",{apiInterface:["getPlayerState","getCurrentTime","getDuration","playVideo","pauseVideo","seekTo","mute","unMute"],duration:100,currentTime:10,playerState:playing});send("onReady",null)}' +
          'if(m.func==="playVideo"||m.func==="pauseVideo"){playing=m.func==="playVideo"?1:2;send("infoDelivery",{playerState:playing,currentTime:10})}' +
          '});</script>',
      }),
    )
  }
  await prepare(a)
  await prepare(b)
  const mock = async (page) => {
    await page.locator('.gnYTPanel').waitFor()
    const frm = await (
      await page.locator('.gnYTPanel').elementHandle()
    ).contentFrame()
    await frm.waitForFunction(() => typeof window.control === 'function')
    if (widget) {
      const isolation = await frm.evaluate(() => {
        let isolated = false
        try {
          void top.document
        } catch {
          isolated = true
        }
        return { origin: window.origin, isolated, bridge: !!window.gnode }
      })
      console.log('PASS YouTube wrapper ' + JSON.stringify(isolation))
      assert.equal(isolation.origin, 'gnode-player://org.gnode.desktop')
      assert(isolation.isolated && !isolation.bridge)
      await frm.locator('iframe').waitFor()
      const inner = await (
        await frm.locator('iframe').elementHandle()
      ).contentFrame()
      await inner.waitForFunction(
        () => location.hostname === 'www.youtube-nocookie.com',
      )
      const state = await inner.evaluate(() => {
        let storage = false,
          isolated = false
        try {
          storage = !!window.localStorage
        } catch {}
        try {
          void top.document
        } catch {
          isolated = true
        }
        return {
          origin: window.origin,
          storage,
          isolated,
          bridge: !!window.gnode,
        }
      })
      console.log('PASS YouTube nested frame ' + JSON.stringify(state))
      assert.equal(state.origin, 'https://www.youtube-nocookie.com')
      assert(state.storage && state.isolated && !state.bridge)
      await frm.waitForFunction(
        () => typeof player?.getPlayerState === 'function',
      )
      await frm.evaluate(() => {
        Object.defineProperty(window, 'playing', {
          get: () => player.getPlayerState(),
        })
      })
      return frm
    }
    await frm.evaluate(() => {
      window.YT = {
        Player: class {
          constructor(_, options) {
            window.playing = options.videoId === 'abcdefghijk' ? 1 : -1
            options.events.onReady()
          }
          getCurrentTime() {
            return 10
          }
          getDuration() {
            return 100
          }
          getPlayerState() {
            return window.playing
          }
          playVideo() {
            window.playing = 1
          }
          pauseVideo() {
            window.playing = 2
          }
          seekTo() {}
          mute() {}
          unMute() {}
        },
      }
      window.onYouTubeIframeAPIReady()
    })
    return frm
  }
  await a.route(apiURL, (route) => route.abort(), { times: 1 })
  await start('https://youtu.be/abcdefghijk?si=private-token')
  await panel.getByText(/Could not load the YouTube player scripts/).waitFor()
  await click(panel, 'Retry')
  const leader = await mock(a)
  await other.getByText(/invited you to YouTube/).waitFor()
  assert.equal(await b.locator('.gnYTPanel').count(), 0)
  await click(other, 'Join stream')
  const viewer = await mock(b)
  await click(other, 'Pause all')
  await leader.waitForFunction(() => window.playing === 2)
  await viewer.waitForFunction(() => window.playing === 2)
  await click(other, 'Play together')
  await leader.waitForFunction(() => window.playing === 1)
  await viewer.waitForFunction(() => window.playing === 1)
  await click(panel, 'Stop sharing')
  await other.waitFor({ state: 'detached' })
  console.log(
    'PASS YouTube consent and two-way sync using isolated player fixtures',
  )
}
