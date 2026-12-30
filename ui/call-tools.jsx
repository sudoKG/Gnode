import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  Mic,
  Video,
  MonitorUp,
  Users,
  Clapperboard,
  Signal,
  ArrowDown,
  ArrowUp,
  PictureInPicture2,
  Hand,
} from 'lucide-react'
import { ToolWindow, Toggle } from './tool-window'
import { MediaTools } from './media-tools'
import { useWatch } from './watch-together'
import { createPortal } from 'react-dom'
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
  media,
}) {
  const [open, show] = useState(false),
    [info, set] = useState([]),
    [level, meter] = useState(0),
    [gate, threshold] = useState(0),
    [panel, select] = useState('mic'),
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
  const metering = useRef(false)
  metering.current = open && panel === 'mic'
  const analyze = !!(metering.current || gate || x.afk)
  useEffect(() => {
    if (!ready || !tracks.mic || !analyze) return
    const ctx = new AudioContext(),
      an = ctx.createAnalyser(),
      source = ctx.createMediaStreamSource(tracks.mic)
    source.connect(an)
    ctx.resume().catch(() => {})
    const samples = new Uint8Array(an.fftSize)
    let until = 0
    const timer = setInterval(() => {
      an.getByteTimeDomainData(samples)
      const value = Math.min(
        100,
        Math.round(
          Math.max(0, Math.max(...samples) - 128, 128 - Math.min(...samples)),
        ),
      )
      if (metering.current) meter(value)
      if (value > Math.max(8, gate)) last.current = Date.now()
      if (gate && !ptt && !muted) {
        if (value >= gate) until = Date.now() + 300
        // Keep the capture track active. Gate the outgoing sender only.
        const send = Date.now() < until
        tracks.gated = !send
        const active = (tracks.filtered || tracks.mic).getAudioTracks()[0]
        for (const pc of pcs.values()) {
          const sender = pc.getTransceivers()[0]?.sender
          if (sender && !!sender.track !== send)
            sender.replaceTrack(send ? active : null).catch(() => {})
        }
      }
    }, 90)
    return () => {
      clearInterval(timer)
      source.disconnect()
      ctx.close().catch(() => {})
      if (tracks.gated) {
        tracks.gated = false
        for (const pc of pcs.values())
          pc.getTransceivers()[0]
            ?.sender.replaceTrack(
              (tracks.filtered || tracks.mic).getAudioTracks()[0],
            )
            .catch(() => {})
      }
    }
  }, [analyze, ready, gate, ptt, muted])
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
            size,
            rtt: rtt == null ? '—' : Math.round(rtt * 1000) + ' ms',
            loss: (rate * 100).toFixed(1) + '%',
            down: speed('rx'),
            up: speed('tx'),
            quality:
              rate > 0.06 || rtt > 0.35
                ? 'Poor'
                : rate > 0.02 || rtt > 0.18
                  ? 'Fair'
                  : rtt == null
                    ? 'Measuring'
                    : 'Good',
          })
          if (!done)
            for (const sender of pc.getSenders()) {
              if (
                sender.track?.kind !== 'video' ||
                sender.track === tracks.screen?.getVideoTracks()[0] ||
                sender.track === tracks.movie?.stream.getVideoTracks()[0]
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
      }),
    [room, key, me, on],
  )
  const watch = useWatch({
    on,
    room,
    network: key,
    me,
    tracks,
    media,
    mutedByHost: (id) => policyFor(m, id, room).muted,
    enabled: ready && !m?.standby && net?.status === 'Connected',
  })
  const mini = watch.active && !open
  const theater = watch.theater && open && panel === 'watch' && watch.active
  const sections = [
    ['mic', 'Microphone', Mic],
    ['camera', 'Camera', Video],
    ['screen', 'Screen share', MonitorUp],
    ['people', 'People', Users],
    ['quality', 'Connection', Signal],
    ['watch', 'Watch together', Clapperboard],
  ]
  function expand() {
    select('watch')
    show(true)
  }
  return (
    <>
      <button
        aria-label="Call tools"
        title="Call tools"
        className="icon gnToolTrigger"
        onClick={() => {
          if (panel === 'watch') select('mic')
          show(true)
        }}
      >
        <Activity size={19} />
      </button>
      <button
        type="button"
        aria-label="Watch together"
        title="Watch together"
        aria-haspopup="dialog"
        aria-expanded={open && panel === 'watch'}
        className={'icon gnWatchShortcut' + (watch.active ? ' active' : '')}
        onClick={expand}
      >
        <Clapperboard size={19} />
        {watch.invited && <i />}
      </button>
      {watch.invited &&
        !open &&
        createPortal(
          <aside className="gnRinging gnWatchInvite" role="status">
            <strong>{watch.inviter} invited you to watch</strong>
            <div>
              <button
                className="primary"
                onClick={() => {
                  watch.join()
                  expand()
                }}
              >
                Watch together
              </button>
              <button onClick={watch.dismiss}>Dismiss</button>
            </div>
          </aside>,
          document.body,
        )}
      {(open || mini) && (
        <ToolWindow
          title="Call tools"
          icon={Activity}
          mini={mini}
          kind={theater ? 'gnCallWindow gnTheater' : 'gnCallWindow'}
          close={() => {
            watch.enlarge(false)
            show(false)
          }}
          actions={
            rule.stage && (
              <button
                onClick={() =>
                  ask('studio', {
                    action: 'hand',
                    raise: !rule.stage.hands.includes(me),
                  }).catch((e) => notice(e.message))
                }
              >
                <Hand />
                {rule.stage.hands.includes(me) ? 'Lower hand' : 'Raise hand'}
              </button>
            )
          }
        >
          <div className="gnCallLayout">
            <nav aria-label="Call settings" hidden={mini || theater}>
              {sections.map(([id, name, Icon]) => (
                <button
                  key={id}
                  aria-pressed={panel === id}
                  onClick={() => select(id)}
                >
                  <Icon />
                  {name}
                  {id === 'watch' && watch.invited && <i />}
                </button>
              ))}
            </nav>
            <div className="gnCallBody">
              {!mini && (
                <h3>
                  {
                    {
                      mic: 'Microphone test',
                      quality: 'Connection quality',
                      watch: 'Watch together',
                      camera: 'Camera',
                      people: 'People',
                      screen: 'Screen share',
                    }[panel]
                  }
                </h3>
              )}
              <div hidden={!mini && panel !== 'watch'}>
                {!ready || m?.standby ? (
                  <p>
                    {m?.standby
                      ? 'Watch together needs the primary network host.'
                      : 'Waiting for your call to connect…'}
                  </p>
                ) : (
                  watch.player(mini, expand)
                )}
              </div>
              {!mini && (
                <>
                  {panel === 'mic' && (
                    <section className="gnSection">
                      <div className="gnMeterTitle">
                        <b>
                          {muted
                            ? 'Muted'
                            : ptt
                              ? 'Push to talk'
                              : 'Live input'}
                        </b>
                        <output>{level}%</output>
                      </div>
                      <div
                        className="gnInputMeter"
                        role="meter"
                        aria-label="Live input"
                        aria-valuenow={level}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          style={{
                            clipPath: 'inset(0 ' + (100 - level) + '% 0 0)',
                          }}
                        />
                        {gate > 0 && !ptt && <i style={{ left: gate + '%' }} />}
                      </div>
                      <p>
                        {muted
                          ? 'Unmute in the call to check your level.'
                          : ptt
                            ? 'Hold your talk key to check your level.'
                            : 'Speak normally and watch the input level above.'}
                      </p>
                      <label className="gnThreshold">
                        <span>
                          Activation threshold{' '}
                          <output>{gate ? gate + '%' : 'Off'}</output>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="80"
                          disabled={ptt}
                          value={gate}
                          onChange={(e) => threshold(+e.target.value)}
                        />
                      </label>
                      <p>
                        {ptt
                          ? 'Threshold is disabled during push to talk.'
                          : 'Raise the threshold to keep quiet sounds out of the call.'}
                      </p>
                    </section>
                  )}
                  <MediaTools {...media} panel={panel} />
                  {panel === 'mic' &&
                    tracks.mic &&
                    navigator.mediaDevices?.getSupportedConstraints?.()
                      .noiseSuppression && (
                      <Toggle
                        defaultChecked={
                          tracks.mic.getAudioTracks()[0]?.getSettings()
                            .noiseSuppression
                        }
                        onChange={(e) => {
                          const track = tracks.mic.getAudioTracks()[0],
                            input = e.target
                          track
                            .applyConstraints({
                              ...track.getConstraints(),
                              noiseSuppression: input.checked,
                            })
                            .catch((e) => {
                              input.checked = !input.checked
                              notice(e.message)
                            })
                        }}
                      >
                        Device noise suppression
                      </Toggle>
                    )}
                  {panel === 'quality' && (
                    <>
                      <Toggle
                        checked={adaptive}
                        onChange={(e) => enable(e.target.checked)}
                      >
                        Adapt camera quality to the connection
                      </Toggle>
                      {info.length ? (
                        info.map((r) => (
                          <section className="gnSection" key={r.id}>
                            <div className="gnMeterTitle">
                              <b>{m?.members[r.id]?.name || 'Participant'}</b>
                              <small data-quality={r.quality}>
                                {r.quality}
                              </small>
                            </div>
                            <dl className="gnStats">
                              {[
                                [Activity, 'Latency', r.rtt],
                                [Signal, 'Packet loss', r.loss],
                                [ArrowDown, 'Download', r.down + ' kbps'],
                                [ArrowUp, 'Upload', r.up + ' kbps'],
                              ].map(([Icon, title, value]) => (
                                <div key={title}>
                                  <dt>
                                    <Icon />
                                    {title}
                                  </dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                            {r.size && <p>Incoming video · {r.size}</p>}
                          </section>
                        ))
                      ) : (
                        <div className="gnChoose">
                          <Signal />
                          <strong>Waiting for another participant</strong>
                          <p>
                            Latency, packet loss and traffic appear here once
                            you connect.
                          </p>
                        </div>
                      )}
                    </>
                  )}
                  {panel === 'camera' && document.pictureInPictureEnabled && (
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
                      <PictureInPicture2 />
                      Picture in picture
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </ToolWindow>
      )}
    </>
  )
}
