import { useEffect, useRef, useState } from 'react'
import {
  Clapperboard,
  Expand,
  Shrink,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import './watch-together.css'

const stamp = (n) =>
  [
    ...(n >= 3600 ? [Math.floor(n / 3600)] : []),
    Math.floor(n / 60) % 60,
    Math.floor(n) % 60,
  ]
    .map((v, i) => (i ? String(v).padStart(2, '0') : v))
    .join(':')

// Draw just the decoded video. Keep sending a still while paused so that
// someone joining mid-pause also receives a frame. The local volume control
// sits after the audio split, leaving the outgoing mix untouched.
function capture(el) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1280 / Math.max(el.videoWidth, el.videoHeight))
  canvas.width = Math.max(2, 2 * Math.round((el.videoWidth * scale) / 2))
  canvas.height = Math.max(2, 2 * Math.round((el.videoHeight * scale) / 2))
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Video canvas unavailable')
  const stream = canvas.captureStream(30)
  let timer, audio
  function close() {
    clearTimeout(timer)
    stream.getTracks().forEach((t) => t.stop())
    audio?.close().catch(() => {})
  }
  try {
    audio = new AudioContext()
    const source = audio.createMediaElementSource(el)
    const output = audio.createMediaStreamDestination()
    const gain = audio.createGain()
    gain.gain.value = 0
    source.connect(output)
    source.connect(gain).connect(audio.destination)
    stream.addTrack(output.stream.getAudioTracks()[0])
    function draw() {
      if (el.readyState >= 2)
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
      timer = setTimeout(draw, el.paused ? 250 : 1000 / 30)
    }
    draw()
    return { stream, audio, gain, close }
  } catch (e) {
    close()
    throw e
  }
}

// On Android, mix the received audio in Web Audio so the range control
// doesn't depend on WebView honoring HTMLMediaElement.volume for WebRTC.
function phoneMixer(stream) {
  if (!stream.getAudioTracks().length) return null
  let audio
  try {
    audio = new AudioContext()
    const gain = audio.createGain()
    gain.gain.value = 0
    audio
      .createMediaStreamSource(stream)
      .connect(gain)
      .connect(audio.destination)
    return { audio, gain }
  } catch {
    audio?.close().catch(() => {})
    return null
  }
}

export function useWatch({
  on,
  room,
  network,
  me,
  tracks,
  media,
  mutedByHost,
  enabled,
  canShare,
}) {
  const { peers, people, remotes, signal, setMovie, deaf, level, output } =
    media
  const { movieVolume, setMovieVolume } = media
  const [file, load] = useState(null),
    [accepted, accept] = useState(null),
    [legacy, legacyFrom] = useState(null),
    [error, fail] = useState(''),
    [blocked, block] = useState(false),
    [delayed, delay] = useState(false),
    [playing, play] = useState(false),
    [duration, setDuration] = useState(0),
    [at, position] = useState(0),
    [full, fullscreen] = useState(false),
    [hidden, hideControls] = useState(false),
    [preview, setPreview] = useState(null),
    seekTimer = useRef(),
    tile = useRef(),
    lastVolume = useRef(movieVolume || 100),
    receiver = useRef(null),
    video = useRef(),
    picker = useRef(),
    source = useRef()
  // Resolve competing offers consistently, including simultaneous file picks.
  const remote = remotes
    .filter(
      (p) =>
        peers.includes(p.user) &&
        !p.state.screen &&
        typeof p.state.movie?.id === 'string' &&
        /^[a-f0-9]{32}$/.test(p.state.movie.id),
    )
    .sort((a, b) => (a.user < b.user ? -1 : 1))[0]
  const host = remote?.user,
    id = remote?.state.movie.id
  const offer = host && host + ':' + id
  const joined = enabled && !!offer && accepted === offer
  const inviter = people[host]?.name || 'A participant'
  const viewers = remotes.filter(
    (p) => p.watching && p.watching === file?.id,
  ).length
  const active = !!file || joined
  const volume =
    deaf || (joined && mutedByHost(host))
      ? 0
      : (movieVolume / 100) * (joined ? level(host) : 1)
  function adjustVolume(percent) {
    if (percent > 0) lastVolume.current = percent
    setMovieVolume(percent)
  }

  function reset() {
    fullscreen(false)
    hideControls(false)
    setPreview(null)
    setDuration(0)
    position(0)
    play(false)
    block(false)
    fail('')
  }
  function leave() {
    if (file) {
      video.current?.pause()
      setMovie(null)
      load(null)
    }
    if (tile.current && document.fullscreenElement === tile.current)
      document.exitFullscreen().catch(() => {})
    accept(null)
    reset()
  }
  function join() {
    if (!enabled || !offer || file) return
    reset()
    accept(offer)
  }
  // Older builds only send playback commands. Never apply them to a file.
  useEffect(
    () =>
      on('activity', ({ key, data: d }) => {
        if (
          key !== network ||
          d?.room !== room ||
          d.type !== 'watch' ||
          d.from === me
        )
          return
        if (d.command === 'start') legacyFrom(d.from)
        if (d.command === 'stop') legacyFrom((v) => (v === d.from ? null : v))
      }),
    [on, network, room, me],
  )
  useEffect(() => {
    if (
      !enabled ||
      (file && (!canShare || tracks.screen || (host && host < me))) ||
      (accepted && !joined)
    )
      leave()
    if (!peers.includes(legacy)) legacyFrom(null)
  }, [
    enabled,
    canShare,
    offer,
    accepted,
    file,
    tracks.screen,
    peers.join(),
    legacy,
  ])
  useEffect(
    () => () => {
      if (file) {
        source.current?.close()
        source.current = null
        URL.revokeObjectURL(file.url)
      }
    },
    [file],
  )

  useEffect(() => {
    // An invitation can arrive over signaling before the media route is usable.
    if (!joined || !remote.connected) return
    let live = true
    signal(host, { watch: { id, join: true } }).catch(() => {
      if (!live) return
      leave()
      fail(
        'Could not join the stream. Check your call connection and try again.',
      )
    })
    return () => {
      live = false
      signal(host, { watch: { id, join: false } }).catch(() => {})
    }
  }, [joined, offer, remote?.connected])
  useEffect(() => {
    delay(false)
    if (!joined || blocked || (remote.connected && playing)) return
    const timer = setTimeout(() => delay(true), 10000)
    return () => clearTimeout(timer)
  }, [joined, remote?.connected, playing, blocked])
  function startViewer(el) {
    const audio = receiver.current?.audio
    Promise.all([el.play(), audio?.resume()])
      .then(() => {
        if (video.current === el) block(false)
      })
      .catch(() => {
        if (video.current === el && el.srcObject) block(true)
      })
  }
  useEffect(() => {
    if (!joined) return
    const el = video.current
    play(false)
    const mix = media.mobile ? phoneMixer(remote.screen) : null
    receiver.current = mix
    el.muted = !!mix || !volume
    el.srcObject = remote.screen
    startViewer(el)
    return () => {
      el.srcObject = null
      receiver.current = null
      mix?.audio.close().catch(() => {})
    }
  }, [joined, remote?.screen])
  useEffect(() => {
    const mix = joined ? receiver.current : source.current
    if (mix) {
      mix.gain.gain.value = volume
    } else if (joined) {
      video.current.muted = !volume
      video.current.volume = volume
    }
  }, [volume, joined, duration, remote?.screen])
  useEffect(() => {
    const target = joined
      ? receiver.current?.audio || video.current
      : source.current?.audio
    if (target?.setSinkId) target.setSinkId(output || '').catch(() => {})
  }, [output, joined, duration, remote?.screen])

  function ready(e) {
    const el = e.currentTarget
    if (source.current || !file) return
    if (!el.videoWidth || !Number.isFinite(el.duration) || el.duration <= 0) {
      leave()
      fail('Choose a playable video with a fixed duration.')
      return
    }
    try {
      source.current = capture(el)
      if (
        !setMovie({
          id: file.id,
          stream: source.current.stream,
          duration: el.duration,
          position: () => el.currentTime,
          control: ({ action, time }) => {
            if (video.current !== el || tracks.movie?.id !== file.id) return
            if (action === 'seek') el.currentTime = time
            if (action === 'pause') el.pause()
            if (action === 'play' && el.paused) start(el)
          },
          playing: false,
        })
      ) {
        leave()
        fail('Stop sharing your screen before starting a video.')
        return
      }
      setDuration(el.duration)
    } catch {
      leave()
      fail(
        'Video sharing is unavailable on this device. Try sharing from an updated desktop or browser.',
      )
    }
  }
  function playback(value) {
    if (!file || tracks.movie?.id !== file.id || tracks.movie.playing === value)
      return
    play(value)
    setMovie({ ...tracks.movie, playing: value })
  }
  async function start(el) {
    fail('')
    try {
      await Promise.all([source.current.audio.resume(), el.play()])
    } catch {
      if (video.current === el && el.paused && !el.ended)
        fail('Playback blocked. Press Play together to retry.')
    }
  }

  const movie = joined ? remote.state.movie : null
  const shared =
    movie?.controls === true &&
    Number.isFinite(movie.duration) &&
    movie.duration > 0 &&
    Number.isFinite(movie.at) &&
    movie.at >= 0 &&
    movie.at <= movie.duration
  const control =
    canShare &&
    (file || (shared && remote.connected && !room.startsWith('dm:')))
  const running = file ? playing : movie?.playing
  const length = file ? duration : shared ? movie.duration : 0
  // The receiver plays a live MediaStream even when the source is paused.
  // Advance its display clock from the sharer's play, pause, seek and join updates.
  useEffect(() => {
    if (!shared) return
    const then = performance.now()
    position(movie.at)
    if (!movie.playing) return
    const timer = setInterval(
      () =>
        position(
          Math.min(
            movie.duration,
            movie.at + (performance.now() - then) / 1000,
          ),
        ),
      500,
    )
    return () => clearInterval(timer)
  }, [movie, shared])
  useEffect(() => {
    setPreview(null)
    return () => clearTimeout(seekTimer.current)
  }, [file, offer, joined, control])
  useEffect(() => {
    if (!active) return
    const changed = () =>
      fullscreen(!!tile.current && document.fullscreenElement === tile.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [active])
  function send(action, time) {
    if (!joined || !control) return
    signal(host, { watchControl: { id, action, time } }).catch(() =>
      fail('Playback request failed. Try again.'),
    )
  }
  function seek(value) {
    setPreview(value)
    clearTimeout(seekTimer.current)
    seekTimer.current = setTimeout(() => {
      setPreview(null)
      if (file) {
        if (video.current) video.current.currentTime = value
      } else send('seek', value)
    }, 100)
  }
  const invited = enabled && !!offer && !active
  const disabled =
    !enabled || (!active && !offer && (!canShare || !!tracks.screen))
  const title = !enabled
    ? 'Watch Together requires a connected primary host'
    : active
      ? 'Show Watch Together in call'
      : invited
        ? 'Join Watch Together'
        : !canShare
          ? 'Your role can watch but cannot share a video'
          : tracks.screen
            ? 'Stop sharing your screen first'
            : 'Share a video with this call'
  function open() {
    if (active) {
      hideControls(false)
      tile.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } else if (invited) join()
    else if (picker.current) picker.current.click()
    else tile.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const status = file
    ? !duration
      ? 'Opening video…'
      : viewers
        ? viewers + ' watching'
        : 'Waiting for viewers'
    : !playing || !remote?.connected
      ? 'Connecting…'
      : running
        ? 'Live'
        : 'Paused'
  const nativeFull = document.fullscreenEnabled
  const sizeLabel = nativeFull
    ? full
      ? 'Exit full screen'
      : 'Full screen'
    : full
      ? 'Restore video tile'
      : 'Expand video tile'
  function resize() {
    if (!nativeFull) {
      fullscreen(!full)
      return
    }
    const action = full
      ? document.exitFullscreen()
      : tile.current.requestFullscreen()
    action.catch(() => fail('Full screen unavailable.'))
  }
  const playbackLabel = running ? 'Pause all' : 'Play together'
  const stopLabel = file ? 'Stop sharing' : 'Stop watching'
  return {
    active,
    invited,
    disabled,
    title,
    open,
    tile:
      active || invited || error || legacy ? (
        <div
          className={
            'tile gnWatch' +
            (full && !nativeFull ? ' gnWide' : '') +
            (hidden && running ? ' gnClean' : '')
          }
          role="region"
          aria-label="Watch Together"
          ref={tile}
        >
          {!active ? (
            <div className="gnWatchOffer">
              <Clapperboard />
              <strong>Watch Together</strong>
              {error ? (
                <>
                  <span role="alert">{error}</span>
                  <button onClick={() => fail('')}>Dismiss</button>
                </>
              ) : invited ? (
                <>
                  <span>{inviter} is sharing a video</span>
                  <button onClick={join}>
                    <Play /> Join stream
                  </button>
                </>
              ) : (
                <>
                  <span>
                    Ask {people[legacy]?.name || 'the sharer'} to update Gnode
                    and share again.
                  </span>
                  <button onClick={() => legacyFrom(null)}>Dismiss</button>
                </>
              )}
            </div>
          ) : (
            <>
              <div
                className="gnFilm"
                onClick={() => hideControls(running && !hidden)}
              >
                {file ? (
                  <video
                    key={file.url}
                    src={file.url}
                    ref={video}
                    playsInline
                    preload="auto"
                    onLoadedData={ready}
                    onTimeUpdate={(e) => position(e.currentTarget.currentTime)}
                    onSeeked={() => {
                      if (tracks.movie?.id === file.id) setMovie(tracks.movie)
                    }}
                    onPlaying={() => playback(true)}
                    onPause={() => playback(false)}
                    onEnded={() => playback(false)}
                    onError={() => {
                      leave()
                      fail(
                        'This video could not be opened. Try a WebM or MP4 supported by your device.',
                      )
                    }}
                  />
                ) : (
                  <video
                    key={offer}
                    ref={video}
                    playsInline
                    autoPlay
                    onPlaying={() => {
                      block(false)
                      play(true)
                    }}
                    onPause={() => block(true)}
                  />
                )}
              </div>

              <div className="gnWatchHeading">
                <Clapperboard />
                <strong title={file ? file.name : inviter}>
                  Watch Together
                </strong>
                <span>{status}</span>
              </div>
              <div className="gnWatchControls">
                {length > 0 && (
                  <div className="gnScrub">
                    <span>{stamp(preview ?? at)}</span>
                    <input
                      type="range"
                      aria-label="Seek together"
                      disabled={!control}
                      min={0}
                      max={length}
                      step="any"
                      value={preview ?? at}
                      onChange={(e) => seek(+e.target.value)}
                    />
                    <span>{stamp(length)}</span>
                  </div>
                )}
                <div className="gnWatchActions">
                  {control && (
                    <button
                      disabled={!length}
                      aria-label={playbackLabel}
                      title={playbackLabel}
                      onClick={() =>
                        file
                          ? running
                            ? video.current.pause()
                            : start(video.current)
                          : send(running ? 'pause' : 'play')
                      }
                    >
                      {running ? <Pause /> : <Play />}
                    </button>
                  )}
                  <div className="gnMovieVolume">
                    <button
                      type="button"
                      title={movieVolume ? 'Mute movie' : 'Unmute movie'}
                      aria-label={movieVolume ? 'Mute movie' : 'Unmute movie'}
                      onClick={() =>
                        adjustVolume(movieVolume ? 0 : lastVolume.current)
                      }
                    >
                      {movieVolume ? <Volume2 /> : <VolumeX />}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      aria-label="Movie volume"
                      aria-valuetext={movieVolume + '%'}
                      value={movieVolume}
                      onChange={(e) => adjustVolume(+e.target.value)}
                    />
                    <span>{movieVolume}%</span>
                  </div>

                  <button
                    aria-label={sizeLabel}
                    title={sizeLabel}
                    onClick={resize}
                  >
                    {full ? <Shrink /> : <Expand />}
                  </button>
                  <button
                    aria-label={stopLabel}
                    title={file ? 'Stop sharing for everyone' : 'Leave stream'}
                    onClick={leave}
                  >
                    <X />
                  </button>
                </div>
              </div>
              {joined && blocked && (
                <button
                  className="gnWatchRetry"
                  onClick={() => startViewer(video.current)}
                >
                  Tap to play
                </button>
              )}
              {joined && delayed && (
                <span role="status">
                  Waiting for video. Check the call connection or rejoin.
                </span>
              )}
              {error && (
                <button className="gnWatchRetry" onClick={() => fail('')}>
                  {error} ×
                </button>
              )}
            </>
          )}
        </div>
      ) : !disabled ? (
        <input
          type="file"
          accept="video/*"
          ref={picker}
          hidden
          aria-label="Choose local video"
          onChange={(e) => {
            const f = e.target.files[0]
            e.target.value = ''
            if (
              !f ||
              !enabled ||
              !canShare ||
              tracks.screen ||
              offer ||
              !picker.current
            )
              return
            reset()
            load({
              url: URL.createObjectURL(f),
              name: f.name,
              id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
                n.toString(16).padStart(2, '0'),
              ).join(''),
            })
          }}
        />
      ) : null,
  }
}
