import Hls, { FetchLoader } from 'hls.js'
import links from '../core/watch-links.cjs'

export function playLive(video, url, fail) {
  if (!Hls.isSupported()) {
    fail('HLS playback is unavailable here. Try a current desktop browser.')
    return
  }
  // Anonymous, CORS-restricted fetches for the playlist and every media segment.
  const live = new Hls({
    loader: FetchLoader,
    enableWorker: false,
    emeEnabled: false,
    maxBufferLength: 15,
    async fetchSetup(ctx, init) {
      return new Request(links.streamURL(ctx.url), {
        ...init,
        mode: 'cors',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      })
    },
  })
  live.on(Hls.Events.ERROR, (_, err) => {
    if (err.fatal)
      fail(
        'Stream unavailable. Check the link, browser playback permissions, CORS and codec support.',
      )
  })
  live.on(Hls.Events.MANIFEST_PARSED, () =>
    video
      .play()
      .catch(() => fail('Playback was blocked. Start the stream again.')),
  )
  live.attachMedia(video)
  live.loadSource(url)
  return () => live.destroy()
}
