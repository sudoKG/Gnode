import { useEffect, useRef, useState } from 'react'
import {
  FileVideo,
  FileLock2,
  Maximize2,
  Expand,
  Shrink,
  Pause,
  Play,
  RefreshCw,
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

// Keep the element mounted across tabs and minimization. Only explicit controls
// send commands. Native media events also fire for remote changes.
export function useWatch({
  on,
  ask,
  room,
  network,
  me,
  peers,
  people,
  enabled,
}) {
  const [file, load] = useState(null),
    [invite, offer] = useState(null),
    [error, fail] = useState(''),
    [playing, play] = useState(false),
    [duration, setDuration] = useState(0),
    [at, position] = useState(0),
    [theater, enlarge] = useState(false),
    [quiet, mute] = useState(false),
    [source, setSource] = useState(''),
    video = useRef(),
    picker = useRef(),
    active = useRef(null),
    members = useRef(new Set()),
    playId = useRef(0)
  const valid = enabled && peers.includes(invite)
  function reset() {
    ++playId.current
    enlarge(false)
    active.current = null
    video.current?.pause()
    setDuration(0)
    position(0)
    play(false)
    setSource('')
    fail('')
    offer(null)
  }
  function send(command, time = video.current?.currentTime || 0) {
    const current = active.current
    // Local preview is usable while waiting for someone to join the call.
    if (!current || !peers.length) return
    ask('watch', { command, room, time }).catch((e) => {
      if (active.current === current)
        fail(
          e.message || 'Playback could not sync. Check your call connection.',
        )
    })
  }
  function leave() {
    send('stop')
    reset()
    load(null)
  }
  function apply(command, time, local = false) {
    const el = video.current
    if (!el || !active.current || !Number.isFinite(time) || time < 0) return
    const id = ++playId.current
    fail('')
    if (time > el.duration + 0.5) {
      fail(
        'The playback position is outside this video. Check that everyone chose the same cut.',
      )
      return
    }
    if (command !== 'play' || Math.abs(el.currentTime - time) > 0.18)
      el.currentTime = Math.min(time, el.duration)
    if (command === 'play') {
      el.play()
        .then(() => {
          if (local && id === playId.current) send('play')
        })
        .catch(() => {
          if (id === playId.current)
            fail(
              'Playback blocked. Press Play together or choose a supported video.',
            )
        })
    } else {
      if (command === 'pause') el.pause()
      if (local) send(command, time)
    }
  }
  const receive = useRef()
  receive.current = ({ key, data: d }) => {
    if (
      !enabled ||
      key !== network ||
      d?.room !== room ||
      d.type !== 'watch' ||
      d.from === me ||
      !peers.includes(d.from)
    )
      return
    if (d.command === 'stop') {
      members.current.delete(d.from)
      offer((v) => (v === d.from ? null : v))
      if (!members.current.size) setSource('')
      return
    }
    const el = video.current
    members.current.add(d.from)
    if (!active.current || !el) {
      if (d.command === 'start') offer(d.from)
      return
    }
    if (d.command === 'start') {
      // A new participant announces readiness after metadata is available.
      // Choose one responder by member ID across existing viewers.
      if ([...members.current].every((id) => id === d.from || me < id))
        send(el.paused ? 'pause' : 'play')
    } else if (['seek', 'play', 'pause'].includes(d.command)) {
      apply(d.command, d.time)
    }
    setSource(d.from)
  }
  useEffect(() => on('activity', (payload) => receive.current(payload)), [on])
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.url)
    },
    [file],
  )
  const peerKey = peers.join(',')
  const previous = useRef(peers)
  useEffect(() => {
    for (const id of members.current)
      if (!peers.includes(id)) members.current.delete(id)
    if (!peers.includes(invite)) offer(null)
    if (!members.current.has(source)) setSource([...members.current][0] || '')
    if (
      enabled &&
      active.current &&
      peers.some((id) => !previous.current.includes(id))
    )
      send('start')
    previous.current = peers
    if (!enabled) {
      reset()
      load(null)
      members.current.clear()
    }
  }, [enabled, peerKey])
  function ready(e) {
    const el = e.currentTarget
    if (
      !Number.isFinite(el.duration) ||
      el.duration <= 0 ||
      el.duration > 604800
    ) {
      fail('Choose a playable video with a fixed duration.')
      load(null)
      return
    }
    active.current = file
    setDuration(el.duration)
    send('start')
  }
  const pick = (
    <input
      type="file"
      accept="video/*"
      ref={picker}
      hidden
      aria-label="Choose local video"
      onChange={(e) => {
        const f = e.target.files[0]
        e.target.value = ''
        if (!f) return
        if (active.current) send('stop')
        reset()
        load({ url: URL.createObjectURL(f), name: f.name })
      }}
    />
  )
  function player(mini, expand) {
    const toggle = () =>
      apply(
        playing ? 'pause' : 'play',
        !playing && video.current.ended ? 0 : video.current.currentTime,
        true,
      )
    return (
      <div className="gnWatch">
        {pick}
        {!file ? (
          <div className="gnChoose">
            <FileVideo />
            <strong>
              {valid
                ? (people[invite]?.name || 'A participant') +
                  ' invited you to watch'
                : 'Pick the same video on each device'}
            </strong>
            <p>
              Everyone who joins can play, pause and seek. Only playback
              commands are shared. Your file stays on this device.
            </p>
            <button className="primary" onClick={() => picker.current.click()}>
              <FileLock2 /> Choose video
            </button>
            <small>
              {peers.length
                ? 'Others will see an invitation in the call.'
                : 'You can set up a video before others join.'}
            </small>
          </div>
        ) : (
          <>
            <div className="gnFilm">
              <video
                key={file.url}
                src={file.url}
                ref={video}
                playsInline
                preload="auto"
                muted={quiet}
                onLoadedMetadata={ready}
                onTimeUpdate={(e) => position(e.currentTarget.currentTime)}
                onPlaying={() => play(true)}
                onPause={() => play(false)}
                onEnded={() => play(false)}
                onError={() => {
                  send('stop')
                  reset()
                  load(null)
                  fail(
                    'This video could not be opened. Try a WebM or MP4 supported by your device.',
                  )
                }}
              />
            </div>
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
                onPointerUp={() => send('seek')}
                onKeyUp={() => send('seek')}
              />
              <span>{stamp(duration)}</span>
            </div>
            <div className="gnButtons">
              <button
                className="primary"
                disabled={!duration}
                onClick={toggle}
                aria-label={playing ? 'Pause all' : 'Play together'}
              >
                {playing ? <Pause /> : <Play />}
                {!mini && (playing ? 'Pause all' : 'Play together')}
              </button>
              <button
                title={quiet ? 'Unmute movie' : 'Mute movie'}
                aria-label={quiet ? 'Unmute movie' : 'Mute movie'}
                onClick={() => mute(!quiet)}
              >
                {quiet ? <VolumeX /> : <Volume2 />}
              </button>
              {mini ? (
                <button aria-label="Expand player" onClick={expand}>
                  <Maximize2 />
                </button>
              ) : (
                <button
                  disabled={!duration}
                  onClick={() => send(video.current.paused ? 'pause' : 'play')}
                >
                  <RefreshCw />
                  Sync to me
                </button>
              )}
              {!mini && (
                <button
                  aria-label={theater ? 'Exit theater mode' : 'Theater mode'}
                  title={theater ? 'Exit theater mode' : 'Theater mode'}
                  onClick={() => enlarge(!theater)}
                >
                  {theater ? <Shrink /> : <Expand />}
                </button>
              )}
              <button
                aria-label="Stop watching"
                title="Stop watching"
                onClick={leave}
              >
                <X />
                {!mini && 'Leave'}
              </button>
            </div>
            {!mini && (
              <div className="gnFileInfo">
                <div>
                  <strong>{file.name}</strong>
                  <small>
                    {!duration
                      ? 'Opening video…'
                      : source
                        ? 'Watching with ' +
                          (people[source]?.name || 'another participant')
                        : 'Waiting for someone to open their copy'}
                  </small>
                </div>
                <button onClick={() => picker.current.click()}>
                  Change video
                </button>
              </div>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    )
  }
  return {
    player,
    theater,
    enlarge,
    leave,
    file,
    invited: valid && !file,
    inviter: people[invite]?.name || 'A participant',
    dismiss: () => offer(null),
  }
}
