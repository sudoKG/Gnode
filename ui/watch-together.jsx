import { useEffect, useRef, useState } from 'react'
import {
  FileVideo,
  Maximize2,
  Expand,
  Shrink,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'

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
}) {
  const { peers, people, remotes, signal, setMovie, deaf, level, output } =
    media
  const { movieVolume, setMovieVolume } = media
  const [file, load] = useState(null),
    [accepted, accept] = useState(null),
    [dismissed, dismiss] = useState(null),
    [legacy, legacyFrom] = useState(null),
    [error, fail] = useState(''),
    [blocked, block] = useState(false),
    [delayed, delay] = useState(false),
    [playing, play] = useState(false),
    [duration, setDuration] = useState(0),
    [at, position] = useState(0),
    [theater, enlarge] = useState(false),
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
    enlarge(false)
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
    if (joined) dismiss(offer)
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
      (file && (tracks.screen || (host && host < me))) ||
      (accepted && !joined)
    )
      leave()
    if (!peers.includes(legacy)) legacyFrom(null)
  }, [enabled, offer, accepted, file, tracks.screen, peers.join(), legacy])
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
  async function toggle() {
    const el = video.current
    if (!el.paused) return el.pause()
    fail('')
    try {
      await Promise.all([source.current.audio.resume(), el.play()])
    } catch {
      if (video.current === el)
        fail('Playback blocked. Press Play together to retry.')
    }
  }
  function player(mini, expand) {
    return (
      <div className="gnWatch">
        {!active ? (
          <div className="gnChoose">
            <FileVideo />
            {offer ? (
              <>
                <strong>{inviter} invited you to watch</strong>
                <p>
                  Join the live video and audio in this call. {inviter} controls
                  playback.
                </p>
                <button className="primary" disabled={!enabled} onClick={join}>
                  <Play /> Join stream
                </button>
              </>
            ) : legacy && peers.includes(legacy) ? (
              <>
                <strong>Update needed</strong>
                <p>
                  {people[legacy]?.name || 'A participant'} is using an older
                  version of Watch Together. Ask them to update Gnode and share
                  again.
                </p>
                <button onClick={() => legacyFrom(null)}>Dismiss</button>
              </>
            ) : (
              <>
                <strong>Share one video with the call</strong>
                <p>
                  Everyone who joins will see and hear your video. You control
                  playback. Your screen and other apps stay private.
                </p>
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
                      tracks.screen ||
                      offer ||
                      !picker.current
                    )
                      return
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
                <button
                  className="primary"
                  disabled={!enabled || !!tracks.screen}
                  onClick={() => picker.current.click()}
                >
                  <FileVideo /> Share a video
                </button>
                <small>
                  {tracks.screen
                    ? 'Stop screen sharing to share a video.'
                    : peers.length
                      ? 'Viewers need an updated version of Gnode.'
                      : 'You can set up a video before others join.'}
                </small>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="gnFilm">
              {file ? (
                <video
                  key={file.url}
                  src={file.url}
                  ref={video}
                  playsInline
                  preload="auto"
                  onLoadedData={ready}
                  onTimeUpdate={(e) => position(e.currentTarget.currentTime)}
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
            {file && (
              <div className="gnScrub">
                <span>{stamp(at)}</span>
                <input
                  type="range"
                  aria-label="Seek together"
                  disabled={!duration}
                  min={0}
                  max={duration}
                  step=".1"
                  value={at}
                  onChange={(e) => {
                    const value = +e.target.value
                    position(value)
                    video.current.currentTime = value
                  }}
                />
                <span>{stamp(duration)}</span>
              </div>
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
            <div className="gnButtons">
              {file ? (
                <button
                  className="primary"
                  disabled={!duration}
                  onClick={toggle}
                  aria-label={playing ? 'Pause all' : 'Play together'}
                >
                  {playing ? <Pause /> : <Play />}
                  {!mini && (playing ? 'Pause all' : 'Play together')}
                </button>
              ) : blocked ? (
                <button
                  className="primary"
                  onClick={() => startViewer(video.current)}
                >
                  <Play /> Tap to play
                </button>
              ) : (
                <small>
                  {!playing || !remote.connected
                    ? 'Connecting…'
                    : remote.state.movie.playing
                      ? 'Live'
                      : 'Paused'}
                </small>
              )}
              {mini ? (
                <button aria-label="Expand player" onClick={expand}>
                  <Maximize2 />
                </button>
              ) : (
                <button
                  aria-label={theater ? 'Exit theater mode' : 'Theater mode'}
                  title={theater ? 'Exit theater mode' : 'Theater mode'}
                  onClick={() => enlarge(!theater)}
                >
                  {theater ? <Shrink /> : <Expand />}
                </button>
              )}
              <button
                aria-label={file ? 'Stop sharing' : 'Stop watching'}
                title={file ? 'Stop sharing for everyone' : 'Leave stream'}
                onClick={leave}
              >
                <X />
                {!mini && (file ? 'Stop sharing' : 'Leave')}
              </button>
            </div>
            {!mini && (
              <div className="gnFileInfo">
                <div>
                  <strong>{file ? file.name : inviter + ' is sharing'}</strong>
                  <small>
                    {!file
                      ? 'Playback controlled by ' + inviter
                      : !duration
                        ? 'Opening video…'
                        : viewers
                          ? viewers + ' watching · You control playback'
                          : remotes.some((p) => p.state.watchVersion !== 1)
                            ? 'Waiting for viewers · Older apps need an update'
                            : 'Waiting for viewers'}
                  </small>
                </div>
              </div>
            )}
          </>
        )}
        {joined && delayed && !mini && (
          <p role="status">
            {remote.connected
              ? 'Waiting for video. Leave and rejoin the stream if playback does not start.'
              : 'The call media connection is unavailable. For web calls, check TURN settings or use a one-time direct call with a trusted friend.'}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    )
  }
  return {
    player,
    theater,
    enlarge,
    active,
    join,
    invited: enabled && !!offer && !active && dismissed !== offer,
    inviter,
    dismiss: () => dismiss(offer),
  }
}
