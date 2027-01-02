import { useEffect, useRef, useState } from 'react'

const desktop = location.protocol === 'file:' && !window.Phone
const playerOrigin = 'gnode-player://org.gnode.desktop'
const problems = {
  2: 'YouTube rejected the video ID. Check the link.',
  5: 'YouTube could not decode this video.',
  100: 'This YouTube video is private or unavailable.',
  101: 'The owner has disabled embedded playback.',
  150: 'The owner has disabled embedded playback.',
  153: 'YouTube could not verify the app identity.',
  api: 'Could not load the YouTube player scripts. Check your connection or content filters.',
  player: 'The embedded YouTube player could not start.',
  frame: 'Gnode could not open the YouTube panel.',
}
function explain(code) {
  const message = problems[code] || problems.player
  return typeof code === 'number'
    ? message + ' (YouTube ' + code + ')'
    : message
}

// Each participant runs their own official player. Sync only playback state.
export function YouTubePlayer({
  id,
  leader,
  movie,
  share,
  command,
  muted,
  canControl,
  send,
}) {
  const target = useRef(),
    latest = useRef(),
    [status, setStatus] = useState('Connecting to YouTube…'),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0)
  latest.current = { movie, share, muted, canControl, send }
  const native = !!window.Phone?.youtube
  useEffect(() => {
    setStatus('Connecting to YouTube…')
    setFailed(false)
    let loading = 'frame'
    let active = true,
      last,
      lastPause = 0,
      posted = 0,
      muting = false,
      loaded = false,
      previousState,
      previousTime = 0
    const issue = (params = {}) => {
      const el = target.current
      if (!el || !active) return
      const value = { id, ...params }
      if (native) {
        const b = el.getBoundingClientRect()
        const hidden =
          document.hidden ||
          !!document.querySelector('dialog[open], .modalBackdrop') ||
          b.top < 0 ||
          b.bottom > innerHeight ||
          b.left < 0 ||
          b.right > innerWidth
        window.Phone.youtube(
          JSON.stringify(value),
          Math.round(b.left * devicePixelRatio),
          Math.round(b.top * devicePixelRatio),
          Math.round(b.width * devicePixelRatio),
          Math.round(b.height * devicePixelRatio),
          hidden,
        )
      } else el.contentWindow?.postMessage(value, desktop ? playerOrigin : '*')
    }
    function receive(data) {
      if (!active || !data || data.id !== id) return
      if (data.loading) loading = data.loading
      if (data.problem) {
        loaded = true
        setFailed(true)
        setStatus(explain(data.problem))
        return
      }
      if (
        !data.ready ||
        !Number.isFinite(data.time) ||
        !Number.isFinite(data.duration)
      )
        return
      const { movie, share, muted } = latest.current
      const now = performance.now()
      if (!loaded) {
        loaded = true
        setFailed(false)
        setStatus('Press play in the YouTube player to start.')
      }
      if (!!muted !== muting) {
        muting = !!muted
        issue({ muted: muting })
      }
      if (data.state === 1) setStatus('')
      if (leader) {
        const changed =
          previousState !== data.state ||
          Math.abs(previousTime - data.time) > 1.8
        previousState = data.state
        previousTime = data.time
        if (
          data.duration > 0 &&
          [0, 1, 2, 5].includes(data.state) &&
          (changed || now - posted > 4000)
        ) {
          posted = now
          share(data)
        }
      } else if (
        movie &&
        Number.isFinite(movie.at) &&
        movie.at >= 0 &&
        data.duration > 0
      ) {
        if (movie !== last) {
          last = movie
          if (Math.abs(data.time - movie.at) > 1.5)
            issue({ action: 'seek', time: Math.min(movie.at, data.duration) })
          if (movie.playing && data.state !== 1) issue({ action: 'play' })
          else if (!movie.playing && data.state === 1)
            issue({ action: 'pause' })
        }
        if (!movie.playing && data.state === 1 && now - lastPause > 1000) {
          lastPause = now
          issue({ action: 'pause' })
        }
      }
    }
    const message = (e) => {
      if (
        !native &&
        (!desktop || e.origin === playerOrigin) &&
        target.current?.contentWindow === e.source
      )
        receive(e.data)
    }
    if (native) window.gnodeYoutubeUpdate = receive
    window.addEventListener('message', message)
    command.current = issue
    const timer = setInterval(() => issue(), 450)
    const timeout = setTimeout(() => {
      if (!loaded) {
        setFailed(true)
        setStatus(explain(loading))
      }
    }, 18000)
    return () => {
      active = false
      clearInterval(timer)
      clearTimeout(timeout)
      command.current = null
      window.removeEventListener('message', message)
      if (native) {
        delete window.gnodeYoutubeUpdate
        window.Phone.youtube('', 0, 0, 0, 0, true)
      }
    }
  }, [id, leader, native, attempt])
  return (
    <div className="gnYouTube">
      {native ? (
        <div className="gnYTPanel" ref={target} />
      ) : (
        <iframe
          className="gnYTPanel"
          title="YouTube video"
          key={id + ':' + attempt}
          src={desktop ? playerOrigin + '/youtube.html' : './youtube.html'}
          sandbox={
            desktop
              ? 'allow-scripts allow-presentation allow-same-origin'
              : 'allow-scripts allow-presentation'
          }
          allow="autoplay; encrypted-media; fullscreen"
          ref={target}
        />
      )}
      <div className="gnYTInfo">
        <span aria-live="polite">{status || 'YouTube'}</span>
        {failed && (
          <button type="button" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        )}
        {!leader && canControl && (
          <button onClick={() => send(movie?.playing ? 'pause' : 'play')}>
            {movie?.playing ? 'Pause all' : 'Play together'}
          </button>
        )}
      </div>
    </div>
  )
}
