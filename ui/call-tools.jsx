import { useEffect, useRef, useState } from 'react'
import { Activity } from 'lucide-react'
import { Sheet } from './community-tools'
import { notice } from './shared'
import './extras.css'
export function policyFor(m, id, room) {
  if (room.startsWith('dm:')) return {}
  const x = m?.studio || {},
    stage = x.stage?.[room],
    v = x.voice?.[id] || {}
  const listener =
    stage &&
    m.owner !== id &&
    m.members[id]?.role !== 'admin' &&
    !stage.speakers.includes(id)
  return {
    deaf: v.deaf,
    muted: listener || v.muted || v.deaf || x.afk === room,
    listener,
    stage,
  }
}
export function CallTools({
  pcs,
  tracks,
  ready,
  call,
  me,
  net,
  on,
  ask,
  mobile,
  move,
  muted,
  ptt,
}) {
  const [open, show] = useState(false),
    [info, set] = useState([]),
    [level, meter] = useState(0),
    [gate, threshold] = useState(0),
    [src, load] = useState(''),
    [prompt, offer] = useState(false),
    video = useRef(),
    [adaptive, enable] = useState(true)
  const { room, key } = call,
    m = net?.meta,
    x = m?.studio || {},
    rule = policyFor(m, me, room)
  const last = useRef(Date.now()),
    latest = useRef(move)
  latest.current = move
  useEffect(() => {
    if (!ready || room.startsWith('dm:') || !x.afk || room === x.afk) return
    const reset = () => (last.current = Date.now())
    reset()
    const timer = setInterval(() => {
      if (Date.now() - last.current > x.idle * 60000) {
        reset()
        latest.current(x.afk)
      }
    }, 10000)
    for (const event of ['pointerdown', 'keydown', 'wheel'])
      window.addEventListener(event, reset)
    return () => {
      clearInterval(timer)
      for (const event of ['pointerdown', 'keydown', 'wheel'])
        window.removeEventListener(event, reset)
    }
  }, [room, ready, x.afk, x.idle])
  useEffect(() => {
    if (!ready || !tracks.mic || (!open && !gate && !x.afk)) return
    const mic = tracks.mic.getAudioTracks()[0],
      ctx = new AudioContext(),
      an = ctx.createAnalyser(),
      source = ctx.createMediaStreamSource(tracks.mic)
    source.connect(an)
    ctx.resume().catch(() => {})
    const samples = new Uint8Array(an.fftSize)
    let until = 0
    const timer = setInterval(() => {
      an.getByteTimeDomainData(samples)
      const value = Math.min(100, Math.round(Math.max(...samples) - 128))
      if (open) meter(value)
      if (value > Math.max(8, gate)) last.current = Date.now()
      if (gate && !ptt && !muted) {
        if (value >= gate) until = Date.now() + 300
        // Keep the capture track active. Gate the outgoing sender only.
        const send = Date.now() < until
        for (const pc of pcs.values())
          for (const s of pc.getSenders())
            if (s.track === mic || s.gnodeMic === mic) {
              s.gnodeMic = mic
              if (!!s.track !== send)
                s.replaceTrack(send ? mic : null).catch(() => {})
            }
      }
    }, 90)
    return () => {
      clearInterval(timer)
      source.disconnect()
      ctx.close().catch(() => {})
      for (const pc of pcs.values())
        for (const s of pc.getSenders())
          if (s.gnodeMic === mic && !s.track)
            s.replaceTrack(mic).catch(() => {})
    }
  }, [open, ready, gate, ptt, muted, x.afk])
  useEffect(() => {
    if (!ready) return
    const previous = new Map()
    let done = false,
      running = false
    async function sample() {
      if (running) return
      running = true
      const rows = []
      for (const [id, pc] of pcs) {
        try {
          let rtt,
            loss = 0,
            total = 0,
            rx = 0,
            tx = 0,
            size = ''
          const stats = await pc.getStats()
          stats.forEach((r) => {
            if (
              r.type === 'candidate-pair' &&
              r.state === 'succeeded' &&
              r.nominated
            )
              rtt = r.currentRoundTripTime
            if (r.type === 'inbound-rtp') {
              loss += Math.max(0, r.packetsLost || 0)
              total += r.packetsReceived || 0
              rx += r.bytesReceived || 0
              if (r.frameWidth) size = r.frameWidth + ' × ' + r.frameHeight
            }
            if (r.type === 'outbound-rtp') tx += r.bytesSent || 0
          })
          const now = Date.now(),
            prev = previous.get(pc),
            lost = loss - (prev?.loss || 0)
          const rate = Math.max(
            0,
            lost / Math.max(1, total - (prev?.total || 0) + lost),
          )
          previous.set(pc, { loss, total, rx, tx, now })
          const speed = (k) =>
            prev
              ? Math.max(
                  0,
                  Math.round(
                    (({ rx, tx }[k] - prev[k]) * 8) / (now - prev.now),
                  ),
                )
              : '…'
          rows.push({
            id,
            detail:
              (rtt == null ? '…' : Math.round(rtt * 1000)) +
              ' ms · ' +
              (rate * 100).toFixed(1) +
              '% loss · ↓ ' +
              speed('rx') +
              ' ↑ ' +
              speed('tx') +
              ' kbps · ' +
              size,
          })
          if (!done)
            for (const sender of pc.getSenders()) {
              if (
                sender.track?.kind !== 'video' ||
                sender.track === tracks.screen?.getVideoTracks()[0]
              )
                continue
              const params = sender.getParameters(),
                enc = params.encodings?.[0]
              if (!enc) continue
              const low = rate > 0.06 || rtt > 0.35,
                medium = rate > 0.02 || rtt > 0.18
              const next = !adaptive
                ? null
                : low
                  ? 250000
                  : medium
                    ? 700000
                    : 2000000
              if (sender.gnodeCap === next) continue
              if (next) {
                enc.maxBitrate = next
                enc.scaleResolutionDownBy = low ? 2 : medium ? 1.5 : 1
              } else {
                delete enc.maxBitrate
                enc.scaleResolutionDownBy = 1
              }
              await sender.setParameters(params)
              sender.gnodeCap = next
            }
        } catch {}
      }
      if (!done) set(rows)
      running = false
    }
    sample()
    const timer = setInterval(sample, 3000)
    return () => {
      done = true
      clearInterval(timer)
    }
  }, [ready, adaptive])
  useEffect(
    () =>
      on('activity', ({ key: k, data: d }) => {
        if (k !== key || d.from === me) return
        if (d.type === 'move') {
          latest.current(d.room)
          return
        }
        if (d.type !== 'watch' || d.room !== room) return
        const el = video.current
        if (!el) {
          if (d.command === 'start') offer(true)
          return
        }
        if (d.command === 'stop') {
          el.pause()
          return
        }
        if (Number.isFinite(d.time)) el.currentTime = d.time
        if (d.command === 'play')
          el.play().catch(() => notice('Press play to allow video'))
        if (d.command === 'pause') el.pause()
      }),
    [room, key, me],
  )
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src)
    },
    [src],
  )
  const send = (command) => {
    const el = video.current
    if (command === 'play')
      el.play().catch(() => notice('Unable to play video'))
    if (command === 'pause') el.pause()
    ask('watch', { command, room, time: el?.currentTime || 0 }).catch((e) =>
      notice(e.message),
    )
  }
  return (
    <>
      <button
        aria-label="Call tools"
        title="Call tools"
        onClick={() => show(true)}
      >
        <Activity />
        {prompt ? ' •' : ''}
      </button>
      {rule.muted && (
        <small>{rule.listener ? 'Audience' : 'Server muted'}</small>
      )}
      {open && (
        <Sheet title="Call tools" close={() => show(false)}>
          <div className="gnTools">
            {rule.stage && (
              <button
                onClick={() =>
                  ask('studio', {
                    action: 'hand',
                    raise: !rule.stage.hands.includes(me),
                  }).catch((e) => notice(e.message))
                }
              >
                {rule.stage.hands.includes(me) ? 'Lower hand' : 'Raise hand'}
              </button>
            )}
            <details open>
              <summary>Connection quality</summary>
              {info.length ? (
                info.map((r) => (
                  <p key={r.id}>
                    <strong>{m?.members[r.id]?.name}</strong>
                    <br />
                    {r.detail}
                  </p>
                ))
              ) : (
                <p>Waiting for another participant</p>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={adaptive}
                  onChange={(e) => enable(e.target.checked)}
                />
                Adapt camera quality to the connection
              </label>
              {document.pictureInPictureEnabled && (
                <button
                  onClick={() => {
                    const el = [
                      ...document.querySelectorAll('.tiles video'),
                    ].find((v) => v.videoWidth && v.readyState >= 2)
                    if (el)
                      el.requestPictureInPicture().catch((e) =>
                        notice(e.message),
                      )
                    else notice('Start a video first')
                  }}
                >
                  Picture in picture
                </button>
              )}
            </details>
            <details open>
              <summary>Microphone test</summary>
              <meter
                min={0}
                max={100}
                value={level}
                style={{ width: '100%' }}
              />
              <p>
                Live input · {level}% ·{' '}
                {muted ? 'Muted' : ptt ? 'Push to talk' : 'Open mic'}
              </p>
              <label>
                Activation threshold · {gate}%
                <input
                  type="range"
                  min="0"
                  max="80"
                  disabled={ptt}
                  value={gate}
                  onChange={(e) => threshold(+e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  defaultChecked={
                    tracks.mic?.getAudioTracks()[0].getSettings()
                      .noiseSuppression
                  }
                  onChange={(e) =>
                    tracks.mic
                      ?.getAudioTracks()[0]
                      .applyConstraints({ noiseSuppression: e.target.checked })
                      .catch((e) => notice(e.message))
                  }
                />
                Noise suppression
              </label>
            </details>
            {!m?.standby && (
              <details open>
                <summary>Watch together</summary>
                <p>
                  {prompt ? 'Someone started a watch session. ' : ''}Choose your
                  own copy of the same video. Everyone in the call can control
                  playback while you have it open. Only playback commands travel
                  between participants.
                </p>
                <input
                  type="file"
                  accept="video/*"
                  multiple
                  onChange={(e) => {
                    const f = e.target.files[0]
                    if (f) {
                      offer(false)
                      load(URL.createObjectURL(f))
                      send('start')
                    }
                  }}
                />
                {src && (
                  <>
                    <video
                      style={{ width: '100%', maxHeight: '36vh' }}
                      ref={video}
                      src={src}
                      controls
                      playsInline
                    />
                    <button onClick={() => send('play')}>Play together</button>
                    <button onClick={() => send('pause')}>Pause all</button>
                    <button onClick={() => send('seek')}>Sync to me</button>
                    <button
                      onClick={() => {
                        send('stop')
                        load('')
                      }}
                    >
                      Stop watching
                    </button>
                  </>
                )}
              </details>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}
