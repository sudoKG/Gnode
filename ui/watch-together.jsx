import { useEffect, useRef, useState } from 'react'
import {
  Clapperboard,
  FolderOpen,
  Link2,
  Radio,
  MonitorPlay,
  Globe,
  LockKeyhole,
  CircleAlert,
  Expand,
  Shrink,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import './watch-together.css'
import links from '../core/watch-links.cjs'
import { YouTubePlayer } from './youtube-player'
import { playLive } from './live-stream'
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')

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
  online,
  canShare,
}) {
  const { peers, people, remotes, signal, setMovie, deaf, level, output } =
    media
  const { movieVolume, setMovieVolume } = media
  const [choosing, choose] = useState(false)
  const [url, enter] = useState('')
  const [iptv, selectIPTV] = useState(false)
  const linkInput = useRef()
  const [inputError, warn] = useState('')
  const player = useRef()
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
  const incoming = remote?.state.movie?.youtube
  const external =
    typeof incoming === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(incoming)
  // An accepted local stream must never become consent to a third-party player.
  const offer = host && host + ':' + id + (external ? ':' + incoming : '')
  const joined =
    enabled && !!offer && accepted === offer && (!external || online)
  const youtube = file?.youtube || (joined && external ? incoming : null)
  const liveStream = file?.hls || (joined && remote?.state.movie?.live === true)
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
    if (!enabled || !offer || file || (external && !online)) return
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
        if (file.url?.startsWith('blob:')) URL.revokeObjectURL(file.url)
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
    if (youtube || !joined || blocked || (remote.connected && playing)) return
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
    if (!joined || youtube) return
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
  }, [joined, remote?.screen, youtube])
  useEffect(() => {
    const mix = joined ? receiver.current : source.current
    if (mix) {
      mix.gain.gain.value = volume
    } else if (joined && !youtube) {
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

  useEffect(() => {
    if (!file?.hls) return
    const el = video.current
    let open = true
    const close = playLive(el, file.url, (message) => {
      if (open && video.current === el) {
        leave()
        fail(message)
      }
    })
    return () => {
      open = false
      close?.()
    }
  }, [file])
  useEffect(() => {
    if (!online) {
      if (file?.hls || youtube) leave()
      enter('')
    }
    if (!enabled || !canShare || offer || tracks.screen) {
      choose(false)
      enter('')
    }
  }, [online, enabled, canShare, offer, tracks.screen])
  function selectSource(live) {
    if (live !== iptv) enter('')
    selectIPTV(live)
    warn('')
    linkInput.current?.focus()
  }
  function changeLink(value) {
    if (links.youtubeId(value.trim())) selectIPTV(false)
    else if (!window.Phone && /\.m3u8(?:[?#]|$)/i.test(value)) selectIPTV(true)
    enter(value)
    warn('')
  }
  function shareLink() {
    try {
      const value = url.trim()
      const videoId = links.youtubeId(value)
      if (!online) throw Error('Use Standard mode with Internet enabled.')
      const fileId = newId()
      if (videoId) {
        const item = {
          id: fileId,
          youtube: videoId,
          playing: false,
          duration: 0,
          position: () => 0,
          control: ({ action, time }) => player.current?.({ action, time }),
        }
        if (!setMovie(item)) throw Error('Stop screen sharing first.')
        load({ id: fileId, youtube: videoId, name: 'YouTube' })
      } else {
        if (!iptv && !/\.m3u8(?:[?#]|$)/i.test(value))
          throw Error('Paste a YouTube video link, such as https://youtu.be/…')
        if (window.Phone)
          throw Error(
            'Start live IPTV on desktop or web. You can join from Android.',
          )
        load({
          id: fileId,
          url: links.streamURL(value, true),
          name: 'Live IPTV',
          hls: true,
        })
      }
      choose(false)
      enter('')
      warn('')
      reset()
    } catch (err) {
      warn(err.message)
    }
  }
  function ready(e) {
    const el = e.currentTarget
    if (source.current || !file) return
    if (
      !el.videoWidth ||
      (!file.hls && (!Number.isFinite(el.duration) || el.duration <= 0))
    ) {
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
          duration: file.hls ? 0 : el.duration,
          live: !!file.hls,
          position: () => (file.hls ? 0 : el.currentTime),
          control: ({ action, time }) => {
            if (video.current !== el || tracks.movie?.id !== file.id) return
            if (file.hls) return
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
      setDuration(file.hls ? 0 : el.duration)
      if (file.hls) {
        source.current.gain.gain.value = volume
        start(el)
      }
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
    } else if (invited && !external) join()
    else if (picker.current) {
      warn('')
      selectIPTV(false)
      enter('')
      choose(!choosing)
    } else tile.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const status = file
    ? file.hls
      ? 'Live IPTV'
      : !duration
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
          {youtube ? (
            <>
              <YouTubePlayer
                id={youtube}
                leader={!!file}
                movie={movie}
                command={player}
                muted={!volume}
                canControl={!!control}
                send={send}
                share={(data) => {
                  if (tracks.movie?.id === file?.id && file) {
                    setMovie({
                      ...tracks.movie,
                      position: () => data.time,
                      duration: data.duration,
                      playing: data.state === 1,
                    })
                  }
                }}
              />
              <button type="button" className="gnStopYoutube" onClick={leave}>
                {stopLabel}
              </button>
            </>
          ) : !active ? (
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
                  <span>
                    {external
                      ? inviter +
                        ' invited you to YouTube. Joining connects to YouTube and shares your IP with it.'
                      : inviter +
                        (remote?.state.movie?.live
                          ? ' is sharing live IPTV'
                          : ' is sharing a video')}
                  </span>
                  <button disabled={external && !online} onClick={join}>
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
                    src={file.hls ? undefined : file.url}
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
                        file.hls
                          ? 'Cannot decode this stream. Try a compatible HLS source.'
                          : 'This video could not be opened. Try a WebM or MP4 supported by your device.',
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
                  {liveStream ? 'Live IPTV' : 'Watch Together'}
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
                  {control && !liveStream && (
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
        <>
          {choosing && (
            <div
              className="tile gnWatch gnChooser"
              role="region"
              aria-label="Watch Together sources"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  choose(false)
                  enter('')
                }
              }}
            >
              <div className="gnSourcePanel">
                <div className="gnSourceHeader">
                  <Clapperboard aria-hidden="true" />
                  <strong>Watch Together</strong>
                  <button
                    type="button"
                    aria-label="Close source picker"
                    onClick={() => {
                      choose(false)
                      enter('')
                    }}
                  >
                    <X />
                  </button>
                </div>
                <div
                  role="group"
                  aria-label="Video source"
                  className="gnSourceButtons"
                >
                  {online && (
                    <>
                      <button
                        type="button"
                        aria-pressed={!iptv}
                        onClick={() => selectSource(false)}
                      >
                        <MonitorPlay /> YouTube
                      </button>
                      {!window.Phone && (
                        <button
                          type="button"
                          aria-pressed={iptv}
                          onClick={() => selectSource(true)}
                        >
                          <Radio /> Live IPTV
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Choose local video"
                    onClick={() => picker.current.click()}
                  >
                    <FolderOpen /> Local file
                  </button>
                </div>
                {online && (
                  <div className="gnSourceEntry">
                    <div>
                      <Link2 aria-hidden="true" />
                      <input
                        ref={linkInput}
                        aria-label="Video link"
                        aria-invalid={!!inputError}
                        autoComplete="off"
                        spellCheck={false}
                        value={url}
                        type="url"
                        placeholder={
                          iptv
                            ? 'Paste an HTTPS .m3u8 link'
                            : 'Paste a YouTube link'
                        }
                        onChange={(e) => changeLink(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && url.trim()) shareLink()
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!url.trim()}
                      onClick={shareLink}
                    >
                      <Play fill="currentColor" /> Share
                    </button>
                  </div>
                )}
                <div
                  className="gnSourceHint"
                  role={inputError ? 'alert' : undefined}
                >
                  {inputError ? (
                    <CircleAlert />
                  ) : online && !iptv ? (
                    <Globe />
                  ) : (
                    <LockKeyhole />
                  )}
                  <span>
                    {inputError ||
                      (!online
                        ? 'Stream a video from this device to the call.'
                        : iptv
                          ? 'Your link stays on this device. Only share streams you have permission to broadcast.'
                          : 'Each viewer connects to YouTube when they join.')}
                  </span>
                </div>
              </div>
            </div>
          )}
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
              choose(false)
              enter('')
              reset()
              load({
                url: URL.createObjectURL(f),
                name: f.name,
                id: Array.from(
                  crypto.getRandomValues(new Uint8Array(16)),
                  (n) => n.toString(16).padStart(2, '0'),
                ).join(''),
              })
            }}
          />
        </>
      ) : null,
  }
}
