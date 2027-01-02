import { useMix, QualityControls } from './media-tools'
import media from '../core/call-media.cjs'
import { useWatch } from './watch-together'
import { acceptsControl, canControl } from '../core/watch.cjs'
import { CallTools, policyFor } from './call-tools'
import { useState, useEffect, useRef } from 'react'
import { capturePhone } from '../android/screen'
import { Privacy } from './insights'
import policy from '../core/call-policy.cjs'
import VoiceCues from '../core/voice-cues.cjs'
import { clips, playVoiceCue } from './tones'
import { Soundboard, playClip, effects } from './soundboard'
import {
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  Video,
  VideoOff,
  ScreenShare,
  ScreenShareOff,
  PhoneOff,
  Maximize,
  PictureInPicture2,
  Radio,
  AudioLines,
} from 'lucide-react'
import {
  api as desktopApi,
  on as desktopOn,
  Icon,
  Modal,
  Toggle,
  notice,
  safe,
  Avatar,
} from './shared'
function Tile({
  level,
  changeLevel,
  stream,
  name,
  user,
  video,
  quiet,
  self,
  output,
  mobile,
}) {
  const ref = useRef(),
    [playing, setPlaying] = useState(false),
    [talk, setTalk] = useState(false)
  useEffect(() => {
    const el = ref.current
    setPlaying(false)
    el.srcObject = stream
    if (output && el.setSinkId)
      el.setSinkId(output).catch(() => notice('Speaker unavailable'))
    if (!stream.getAudioTracks().length) return
    const context = new AudioContext(),
      meter = context.createAnalyser()
    context.createMediaStreamSource(stream).connect(meter)
    const data = new Uint8Array(meter.frequencyBinCount)
    const timer = setInterval(() => {
      meter.getByteFrequencyData(data)
      setTalk(data.some((x) => x > 100))
    }, 180)
    return () => {
      clearInterval(timer)
      context.close()
    }
  }, [stream, output])
  useEffect(() => {
    ref.current.volume = level ?? 1
  }, [level])
  return (
    <div className={'tile ' + (talk ? 'talk' : '')}>
      <video
        ref={ref}
        muted={self || quiet}
        playsInline
        autoPlay
        onPlaying={() => setPlaying(true)}
        onResize={(e) => setPlaying(e.target.videoWidth > 0)}
        style={{ opacity: video && playing ? 1 : 0 }}
      />
      {(!video || !playing) && <Avatar user={user} size={54} />}
      <div className="tiletools">
        <span>{name}</span>
        {!self && !mobile && (
          <input
            type="range"
            min="0"
            max="1"
            step=".05"
            value={level ?? 1}
            aria-label={'Volume for ' + name}
            onChange={(e) => changeLevel(+e.target.value)}
          />
        )}
        {video && !mobile && (
          <>
            <Icon
              icon={Maximize}
              label="Fullscreen"
              onClick={safe(() => ref.current.requestFullscreen())}
            />
            <Icon
              icon={PictureInPicture2}
              label="Picture in picture"
              onClick={safe(() => ref.current.requestPictureInPicture())}
            />
          </>
        )}
      </div>
    </div>
  )
}
const stop = (s) => s?.getTracks().forEach((t) => t.stop())
export function Call(props) {
  const { prefs, net, exit } = props
  const [path, choose] = useState(() =>
    policy.route({
      web: !!window.gnode?.web,
      independent: net?.meta?.independent,
      approvedPeer: props.call.approvedPeer,
      me: props.me,
      room: props.call.room,
      prefs,
    }),
  )
  const [server, setServer] = useState(() => ({
    ice: /^turns?:/i.test(prefs.ice) ? prefs.ice : '',
    turnUser: prefs.turnUser || '',
    turnPass: prefs.turnPass || '',
  }))
  if (path === 'ask')
    return (
      <Modal title="Call privacy" close={exit}>
        <div className="peerTools">
          <div className="peerCard">
            <strong>Use a TURN relay</strong>
            <p>
              Your browser can’t use the native Network call tunnel. A TURN
              relay sees your IP and hides it from call participants. If the
              relay fails the call stops.
            </p>
            <label>
              TURN server
              <input
                placeholder="turns:relay.example.org:5349"
                value={server.ice}
                onChange={(e) =>
                  setServer({ ...server, ice: e.target.value.trim() })
                }
              />
            </label>
            <label>
              Username
              <input
                autoComplete="off"
                value={server.turnUser}
                onChange={(e) =>
                  setServer({ ...server, turnUser: e.target.value })
                }
              />
            </label>
            <label>
              Credential
              <input
                type="password"
                autoComplete="off"
                value={server.turnPass}
                onChange={(e) =>
                  setServer({ ...server, turnPass: e.target.value })
                }
              />
            </label>
            <button
              className="primary"
              disabled={!/^turns?:[^\s/]+$/i.test(server.ice)}
              onClick={() => choose('turn')}
            >
              Join using TURN only
            </button>
          </div>
          <div className="peerCard">
            <strong>Direct call · trusted participants only</strong>
            <p>
              Everyone in this call, including people who join later, may see
              your IP address. This permission ends when you leave. The active
              Network host can already see your connection. For a one-to-one
              call without TURN, your friend on desktop or Android can use Stay
              connected → Start one-time direct call.
            </p>
            <button className="secondary" onClick={() => choose('approved')}>
              Allow direct access for this call
            </button>
          </div>
          <button className="secondary" onClick={exit}>
            Cancel
          </button>
        </div>
      </Modal>
    )
  return (
    <ConnectedCall
      {...props}
      path={path}
      prefs={
        path === 'turn'
          ? { ...prefs, ...server }
          : path === 'approved'
            ? {
                ...prefs,
                ice: 'stun:stun.l.google.com:19302',
                turnUser: '',
                turnPass: '',
              }
            : prefs
      }
    />
  )
}
function ConnectedCall({
  move,
  call,
  exit,
  net,
  me,
  prefs,
  mobile,
  path,
  saveMedia,
}) {
  const { api, on } = mobile || { api: desktopApi, on: desktopOn }
  const { key, room } = call,
    people = net?.meta?.members || {}
  const rule = policyFor(net?.meta, me, room)
  const [localDeaf, D] = useState(false),
    deaf = !!(localDeaf || rule.deaf)
  const [board, showBoard] = useState(false),
    [mode, setMode] = useState('none'),
    [filter, setFilter] = useState(false),
    [working, setWorking] = useState(false),
    [sounds, enable] = useState(true),
    [previewOnly, setPreviewOnly] = useState(false),
    [boardVolume, setBoardVolume] = useState(55)
  const playing = useRef(new Map()).current
  const library = room.startsWith('dm:')
    ? []
    : (net?.meta?.community?.assets || []).filter(
        (x) => x.kind === 'sound' && /^data:audio\//.test(x.src),
      )
  const {
    levels: volume,
    movieVolume,
    setMovieVolume,
    setLevel,
    quality,
    setQuality,
  } = useMix({ me, prefs, mobile, api, saveMedia })
  const level = (u) => volume[u] ?? 1
  const fx = useRef({ version: 0, mode: 'none' }).current
  const qualityRef = useRef(quality)
  qualityRef.current = quality
  function play(from, id) {
    // Earlier clients send the old tone IDs. Keep those playable on receipt.
    const clip =
      effects.find((x) => x.id === id) ||
      library.find((x) => x.id === id) ||
      (Object.hasOwn(clips, id) && { src: clips[id] })
    if (
      !clip ||
      policyFor(net?.meta, from, room).muted ||
      deaf ||
      !sounds ||
      !level(from)
    )
      return false
    // Always play the newest tap. Retire the oldest voice in a dense overlap
    // so a burst cannot leave unbounded audio players on a phone.
    if (playing.size >= 10) {
      const oldest = playing.keys().next().value
      oldest.pause()
      playing.delete(oldest)
    }
    const audio = playClip(
      clip,
      prefs.output,
      (boardVolume / 100) * level(from),
      (a) => playing.delete(a),
    )
    playing.set(audio, from)
    return true
  }
  useEffect(() => {
    return () => {
      for (const audio of playing.keys()) audio.pause()
      playing.clear()
    }
  }, [deaf, sounds, room, key])
  useEffect(() => {
    for (const [audio, sender] of playing)
      audio.volume = (boardVolume / 100) * (volume[sender] ?? 1)
  }, [boardVolume, volume])
  const pcs = useRef(new Map()).current
  const tracks = useRef({}).current
  const projection = useRef()
  const [local, setLocal] = useState({}),
    [remotes, change] = useState([]),
    [ready, start] = useState(false),
    [localMute, M] = useState(!!call.moved),
    mute = !!(localMute || rule.muted),
    [pick, P] = useState(null),
    [audio, A] = useState(false)
  const [cues] = useState(() => new VoiceCues(playVoiceCue))
  const recovery = useRef({
    needed: false,
    timer: null,
    joined: false,
    connectedAt: net?.connectedAt,
  })
  const alive = useRef(false)
  const [opening, setOpening] = useState(false)
  const independent = net?.meta?.independent
  const relay = path === 'turn'
  const tunnel = path === 'host'
  const [holdUntil, hold] = useState(0)
  useEffect(() => {
    if (!holdUntil) return
    const timer = setTimeout(() => hold(0), Math.max(1, holdUntil - Date.now()))
    return () => clearTimeout(timer)
  }, [holdUntil])
  const ask = (op, args) => api('request', { key, op, args })
  const signal = (to, value) =>
    api('signal', {
      key,
      room,
      to,
      value:
        tunnel && value.sdp
          ? { ...value, sdp: policy.description(value.sdp) }
          : value,
      turnOnly: relay,
    })
  const peers = Object.keys(people).filter(
    (u) =>
      (!room.startsWith('dm:') || room.slice(3).split(',').includes(u)) &&
      people[u].voice === room &&
      u !== me &&
      !prefs.blocked?.includes(u),
  )
  function refresh() {
    change(
      [...pcs].map(([user, p]) => ({
        user,
        cam: p.cam,
        screen: p.screen,
        watching: p.watching,
        state: p.state,
        connected: p.connectionState === 'connected',
        route: p.route,
      })),
    )
  }
  function state() {
    const movie = tracks.movie
    return {
      camera: !!tracks.camera,
      screen: !!tracks.screen,
      watchVersion: 1,
      movie: movie
        ? {
            id: movie.id,
            ...(movie.youtube && {
              youtube: movie.youtube,
              at: movie.position(),
              duration: movie.duration,
            }),
            ...(movie.live && { live: true }),
            playing: movie.playing,
            ...(!room.startsWith('dm:') && {
              controls: !movie.live,
              duration: movie.duration,
              at: movie.position(),
            }),
          }
        : null,
    }
  }
  // The call already has a second video/audio pair for presentation media.
  // Never attach a film to a peer until they accept this particular invitation.
  function presentation(p) {
    return (
      tracks.screen ||
      (tracks.movie && p.watching === tracks.movie.id
        ? tracks.movie.stream
        : null)
    )
  }
  function streams(p) {
    return [
      tracks.gated
        ? null
        : (tracks.filtered || tracks.mic)?.getAudioTracks()[0],
      tracks.camera?.getVideoTracks()[0],
      presentation(p)?.getVideoTracks()[0],
      presentation(p)?.getAudioTracks()[0],
    ]
  }
  function cap(p) {
    const sender = p.getTransceivers()[2]?.sender,
      track = presentation(p)?.getVideoTracks()[0]
    if (!sender || !track || p.connectionState !== 'connected') return
    sender.limiting = (sender.limiting || Promise.resolve())
      .then(() =>
        media.limitScreen(
          sender,
          presentation(p)?.getVideoTracks()[0],
          qualityRef.current,
        ),
      )
      .catch(() => {
        if (!sender.warned && alive.current && presentation(p)) {
          sender.warned = true
          notice('This device could not apply the screen share limit.')
        }
      })
  }
  useEffect(() => {
    let disposed = false
    const track = tracks.screen?.getVideoTracks()[0]
    async function apply() {
      if (track && !mobile && track.applyConstraints) {
        try {
          await track.applyConstraints({
            frameRate: { ideal: quality.fps },
            width: { ideal: quality.width },
          })
        } catch {
          /* Capture constraints are optional. The sender caps still apply. */
        }
      }
      if (!disposed) for (const p of pcs.values()) cap(p)
    }
    apply()
    return () => {
      disposed = true
    }
  }, [quality, local.screen])
  function replace(p, presentationOnly = false) {
    const next = streams(p)
    p.getTransceivers().forEach((t, i) => {
      if (presentationOnly && i < 2) return
      t.sender
        .replaceTrack(next[i] || null)
        .then(() => {
          if (i === 2) cap(p)
        })
        .catch(() => notice('Could not switch media track'))
    })
  }
  function update() {
    setLocal({ ...tracks })
    for (const [u, p] of pcs) {
      replace(p)
      signal(u, { state: state() }).catch(() => {})
    }
  }
  function setMovie(movie) {
    if (!alive.current || (movie && (tracks.screen || recovery.current.needed)))
      return false
    const changed = tracks.movie?.id !== movie?.id
    tracks.movie = movie
    if (changed) setLocal({ ...tracks })
    for (const [u, p] of pcs) {
      if (changed) {
        p.watching = null
        replace(p, true)
      }
      signal(u, { state: state() }).catch(() => {})
    }
    if (changed) refresh()
    return true
  }
  function remove(u) {
    const p = pcs.get(u)
    pcs.delete(u)
    if (p) {
      clearTimeout(p.fallback)
      p.close()
      refresh()
    }
  }
  function armFallback(p, user) {
    if (
      window.gnode?.web ||
      relay ||
      p.fallback ||
      p.connectionState === 'connected'
    )
      return
    p.fallback = setTimeout(
      async () => {
        if (pcs.get(user) !== p || p.connectionState === 'connected') return
        p.route = independent ? 'Trying peer link' : 'Trying host'
        refresh()
        try {
          await api('media', { key, room, to: user, localIce: p.localIce })
        } catch {
          if (pcs.get(user) === p)
            notice(
              independent
                ? 'Could not use the peer connection.'
                : 'Could not start the host connection.',
            )
        }
      },
      tunnel ? 500 : 3500,
    )
  }
  async function showRoute(p) {
    const stats = await p.getStats()
    const transport = [...stats.values()].find(
      (s) => s.type === 'transport' && s.selectedCandidatePairId,
    )
    const pair = stats.get(transport?.selectedCandidatePairId)
    const remote = stats.get(pair?.remoteCandidateId)
    if (remote && p.hostPorts.has(remote.port))
      p.route = independent ? 'Via peer link' : 'Via host'
    else
      p.route = relay
        ? 'Via TURN'
        : tunnel
          ? 'Via host'
          : path === 'approved'
            ? 'Direct · this call'
            : ''
    refresh()
  }
  function make(u) {
    if (pcs.has(u)) return pcs.get(u)
    const p = new RTCPeerConnection(policy.config(path, prefs))
    pcs.set(u, p)
    p.state = {}
    p.cam = new MediaStream()
    p.screen = new MediaStream()
    p.queue = []
    p.localIce = []
    p.hostPorts = new Set()
    if (me < u)
      ['audio', 'video', 'video', 'audio'].forEach((kind, i) => {
        const tx = p.addTransceiver(kind, { direction: 'sendrecv' })
        if (streams(p)[i]) tx.sender.replaceTrack(streams(p)[i])
      })
    p.ontrack = (e) => {
      const pos = p.getTransceivers().indexOf(e.transceiver)
      const name = pos >= 2 ? 'screen' : 'cam'
      p[name] = new MediaStream([...p[name].getTracks(), e.track])
      refresh()
    }
    p.onicecandidate = (e) => {
      if (e.candidate?.type === 'host' && e.candidate.protocol === 'udp')
        p.localIce.push({
          address: e.candidate.address,
          port: e.candidate.port,
        })
      if (tunnel || (relay && e.candidate?.type !== 'relay')) return
      if (e.candidate) signal(u, { ice: e.candidate.toJSON() }).catch(() => {})
    }
    p.onconnectionstatechange = () => {
      if (pcs.get(u) !== p) return
      if (p.connectionState === 'connected') {
        clearTimeout(p.fallback)
        p.fallback = null
        p.route = ''
        cap(p)
        showRoute(p).catch(() => {})
      } else if (p.connectionState === 'disconnected') armFallback(p, u)
      refresh()
      if (p.connectionState === 'failed') {
        if (p.retried) {
          p.route = 'Failed'
          refresh()
          notice(
            relay
              ? 'Check your TURN settings.'
              : independent
                ? 'Direct call failed. Check your connection and try again.'
                : 'Host tunnel unavailable. For browser calls, configure TURN in Voice settings.',
          )
          return
        }
        p.retried = true
        clearTimeout(p.fallback)
        p.fallback = null
        p.route = 'Retrying'
        if (me < u) offer(u, true).catch(() => notice('Call connection failed'))
      }
    }
    refresh()
    return p
  }
  async function offer(u, restart = false) {
    const p = make(u)
    await p.setLocalDescription(await p.createOffer({ iceRestart: restart }))
    await signal(u, { sdp: p.localDescription.toJSON(), state: state() })
  }
  useEffect(() => {
    alive.current = true
    ;(async () => {
      policy.config(path, prefs)
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
        throw Error(
          mobile
            ? 'Calls unavailable. Update Android System WebView and try again.'
            : 'Media capture is unavailable.',
        )
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: prefs.mic ? { exact: prefs.mic } : undefined,
          echoCancellation: !prefs.raw,
          noiseSuppression: !prefs.raw,
          autoGainControl: !prefs.raw,
        },
      })
      if (!alive.current) return stop(mic)
      mic.getAudioTracks()[0].enabled = !(mute || deaf || prefs.ptt)
      tracks.mic = mic
      mobile?.calling(true)
      mic.getAudioTracks()[0].onended = () => {
        notice('Microphone disconnected')
        exit()
      }
      update()
      await ask('voice', { room, takeover: call.takeover === true })
      if (!alive.current) return
      start(true)
      if (call.video) camera()
    })().catch((e) => {
      if (!alive.current) return
      notice(
        e.name === 'NotAllowedError'
          ? 'Allow microphone access to join a call.'
          : e.message,
      )
      exit()
    })
    return () => {
      alive.current = false
      cues.finish()
      clearTimeout(recovery.current.timer)
      for (const p of pcs.values()) {
        clearTimeout(p.fallback)
        p.close()
      }
      pcs.clear()
      projection.current?.close()
      fx.version++
      fx.effect?.close()
      fx.audio?.close()
      stop(fx.raw)
      for (const t of [tracks.mic, tracks.camera, tracks.screen]) stop(t)
      mobile?.calling(false)
      ask('voice', {}).catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (ready) cues.sync(net, me, room, prefs, deaf)
  }, [ready, net, me, room, prefs, deaf, cues])
  useEffect(() => {
    if (!ready) return
    const session = recovery.current
    if (
      !net ||
      net.status === 'Denied' ||
      (independent && net.status !== 'Connected')
    ) {
      exit()
      return
    }
    // A quick handoff can fit entirely between two batched UI snapshots.
    // Treat a new authenticated connection as a reconnect even if the
    // renderer never saw the intermediate Offline state.
    const connected = net.status === 'Connected'
    const switched =
      connected &&
      !independent &&
      session.connectedAt &&
      net.connectedAt &&
      session.connectedAt !== net.connectedAt
    if (connected) session.connectedAt = net.connectedAt
    if (!connected && net.pool?.mesh?.migrating) return
    if (
      switched &&
      net.meta?.standby &&
      net.pool?.mesh?.migrations &&
      people[me]?.voice === room
    ) {
      clearTimeout(session.timer)
      session.needed = false
      session.joined = true
      hold(Date.now() + 3000)
      return
    }
    if (!connected || switched) {
      if (!session.needed) {
        session.needed = true
        session.joined = false
        session.timer = setTimeout(() => {
          notice('Could not reconnect the call')
          exit()
        }, 30000)
        for (const u of pcs.keys()) remove(u)
        if (tracks.screen) {
          projection.current?.close()
          stop(tracks.screen)
          delete tracks.screen
          setLocal({ ...tracks })
          notice('Sharing stopped while reconnecting')
        }
        P(null)
      }
      if (!connected) return
    }
    if (session.needed) {
      clearTimeout(session.timer)
      session.needed = false
      ask('voice', { room }).catch((e) => {
        notice(e.message)
        exit()
      })
      return
    }
    if (people[me]?.voice === room) session.joined = true
    if (!session.joined) return
    if (
      people[me]?.voice !== room ||
      (!room.startsWith('dm:') &&
        !net.meta?.channels.some((c) => c.id === room))
    ) {
      exit()
      return
    }
    for (const u of pcs.keys())
      if (!peers.includes(u) && (!holdUntil || !people[u] || people[u].voice))
        remove(u)
    for (const u of peers)
      if (me < u && !pcs.has(u)) offer(u).catch((e) => notice(e.message))
  }, [
    peers.join(),
    people[me]?.voice,
    net?.status,
    net?.connectedAt,
    ready,
    holdUntil,
    net?.pool?.mesh?.migrating,
  ])
  useEffect(() =>
    on('voiceSwitch', ({ key: k, data }) => {
      if (k !== key || data.room !== room || !alive.current) return
      if (data.user === me) {
        notice('Call moved to your other device')
        exit()
        return
      }
      remove(data.user)
      if (me < data.user && peers.includes(data.user))
        offer(data.user).catch((e) => notice(e.message))
    }),
  )
  useEffect(
    () =>
      on(
        'signal',
        ({ key: k, data: { from, room: r, value: v, localTunnel } }) => {
          if (
            net?.status !== 'Connected' ||
            k !== key ||
            r !== room ||
            (room.startsWith('dm:') &&
              !room.slice(3).split(',').includes(from)) ||
            !tracks.mic ||
            prefs.blocked?.includes(from) ||
            !people[from]
          )
            return
          safe(async () => {
            if (v?.board) {
              if (people[from].voice === room && typeof v.board === 'string')
                play(from, v.board)
              return
            }
            if (v?.watchControl) {
              const peer = pcs.get(from)
              if (
                !acceptsControl(
                  net.meta,
                  room,
                  from,
                  peer,
                  tracks.movie,
                  v.watchControl,
                )
              )
                return
              tracks.movie.control(v.watchControl)
              return
            }
            if (v?.watch) {
              const peer = pcs.get(from)
              if (
                !peer ||
                !tracks.movie ||
                people[from].voice !== room ||
                v.watch.id !== tracks.movie.id
              )
                return
              peer.watching = v.watch.join === true ? tracks.movie.id : null
              replace(peer, true)
              if (peer.watching)
                signal(from, { state: state() }).catch(() => {})
              refresh()
              return
            }
            const p = make(from)
            if (v.state) {
              p.state = v.state
              refresh()
            }
            if (v.ice) {
              if (tunnel && localTunnel !== true) return
              if (v.ice.candidate?.startsWith('candidate:731105 '))
                p.hostPorts.add(Number(v.ice.candidate.split(' ')[5]))
              if (p.remoteDescription) await p.addIceCandidate(v.ice)
              else p.queue.push(v.ice)
            }
            if (v.sdp) {
              await p.setRemoteDescription(
                tunnel ? policy.description(v.sdp) : v.sdp,
              )
              for (const ice of p.queue.splice(0)) await p.addIceCandidate(ice)
              if (v.sdp.type === 'offer') {
                await Promise.all(
                  p.getTransceivers().map((t, i) => {
                    t.direction = 'sendrecv'
                    return t.sender.replaceTrack(streams(p)[i] || null)
                  }),
                )
                await p.setLocalDescription(await p.createAnswer())
                cap(p)
                await signal(from, {
                  sdp: p.localDescription.toJSON(),
                  state: state(),
                })
              }
              armFallback(p, from)
            }
          })()
        },
      ),
    [net, ready, sounds, deaf, volume, boardVolume],
  )
  useEffect(() => {
    const mic = tracks.mic?.getAudioTracks()[0]
    if (!mic) return
    mic.enabled = !(mute || deaf || prefs.ptt)
    if (!prefs.ptt) return
    let timer,
      held = false,
      repeating = false
    const global = !mobile && !window.gnode?.web && prefs.talkKey
    const off = global
      ? on('talkPulse', () => {
          if (mute || deaf) return
          mic.enabled = true
          clearTimeout(timer)
          timer = setTimeout(
            () => {
              if (!held) mic.enabled = false
              repeating = false
            },
            repeating ? 145 : 600,
          )
          repeating = true
        })
      : null
    if (global)
      api('talkKey', { keyName: global }).catch((e) => notice(e.message))
    const down = (e) => {
      if (e.code === 'ControlRight') held = true
      if (e.code === 'ControlRight' && !mute && !deaf) mic.enabled = true
    }
    const up = (e) => {
      if (!e.code || e.code === 'ControlRight') {
        held = false
        mic.enabled = false
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      clearTimeout(timer)
      off?.()
      if (global) api('talkKey', {}).catch(() => {})
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [ready, mute, deaf, prefs.ptt, prefs.talkKey])
  const off = (key) => {
    if (key === 'camera') {
      fx.version++
      fx.effect?.close()
      fx.effect = null
      stop(fx.raw)
      fx.raw = null
    }
    if (key === 'screen') projection.current?.close()
    stop(tracks[key])
    delete tracks[key]
    update()
  }
  useEffect(() => {
    if (!mobile) return
    const background = () => {
      if (fx.raw) off('camera')
    }
    window.addEventListener('background', background)
    return () => window.removeEventListener('background', background)
  }, [])
  async function setCameraTrack() {
    const raw = fx.raw
    if (!raw) return
    const version = ++fx.version
    fx.effect?.close()
    fx.effect = null
    if (fx.mode === 'none') {
      tracks.camera = raw
      update()
      return
    }
    // Detach the unprocessed feed while preparing a replacement.
    delete tracks.camera
    update()
    try {
      const { cameraEffect } = await import('./media-effects')
      if (!alive.current || fx.version !== version) return
      fx.effect = cameraEffect(raw, fx.mode, fx.image, () => {
        if (alive.current && version === fx.version) {
          off('camera')
          notice('Camera effect stopped. Video is off.')
        }
      })
      const output = await fx.effect.ready
      if (!alive.current || fx.version !== version) return stop(output)
      tracks.camera = output
      update()
    } catch {
      if (alive.current && version === fx.version) {
        off('camera')
        notice('Camera effect unavailable. Video is off.')
      }
    }
  }
  const changeMode = safe(async (id, file) => {
    setWorking(true)
    try {
      if (file) {
        if (
          file.size > 10 * 1024 * 1024 ||
          !/^image\/(jpeg|png|webp)$/.test(file.type)
        )
          throw Error('Select a JPEG, PNG or WebP up to 10 MB.')
        const img = new Image(),
          url = URL.createObjectURL(file)
        try {
          img.src = url
          await img.decode()
        } finally {
          URL.revokeObjectURL(url)
        }
        fx.image = img
      } else fx.image = null
      fx.mode = id
      setMode(id)
      await setCameraTrack()
    } finally {
      setWorking(false)
    }
  })
  function clearFilter() {
    fx.audio?.close()
    fx.audio = null
    delete tracks.filtered
    setFilter(false)
    update()
  }
  const toggleFilter = safe(async (on) => {
    if (!on) return clearFilter()
    setWorking(true)
    try {
      const { voiceFilter } = await import('./media-effects')
      if (!alive.current) return
      const audio = await voiceFilter(tracks.mic, () => {
        if (alive.current && fx.audio === audio) {
          clearFilter()
          notice('Voice isolation stopped. Using the regular microphone.')
        }
      })
      if (!alive.current) return audio.close()
      fx.audio = audio
      tracks.filtered = audio.stream
      setFilter(true)
      update()
    } catch {
      notice('Voice isolation unavailable. Using the regular microphone.')
    } finally {
      setWorking(false)
    }
  })
  const camera = safe(async () => {
    if (tracks.camera) return off('camera')
    setOpening(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: prefs.camera ? { exact: prefs.camera } : undefined,
          facingMode: mobile ? { ideal: prefs.facing || 'user' } : undefined,
          width: {
            ideal:
              peers.length >= 8
                ? 480
                : mobile
                  ? Number(prefs.width) || 640
                  : 1280,
          },
          ...(peers.length >= 8 && { frameRate: { ideal: 15, max: 20 } }),
        },
      })
      if (!alive.current || (mobile && document.hidden)) return stop(stream)
      fx.raw = stream
      stream.getVideoTracks()[0].onended = () => off('camera')
      await setCameraTrack()
    } catch (e) {
      if (alive.current)
        notice(
          e.name === 'NotAllowedError'
            ? 'Allow camera access to enable video. Voice is still on.'
            : 'Camera unavailable. Voice is still on.',
        )
    } finally {
      setOpening(false)
    }
  })
  const shareMobile = safe(async () => {
    setOpening(true)
    const capture = capturePhone(() => {
      if (alive.current && tracks.screen) off('screen')
    }, qualityRef)
    projection.current = capture
    try {
      const stream = await capture.ready
      if (!alive.current || tracks.movie || projection.current !== capture)
        return capture.close()
      tracks.screen = stream
      stream.getVideoTracks()[0].onended = () => off('screen')
      update()
    } catch (e) {
      capture.close()
      if (alive.current) notice(e.message)
    } finally {
      if (alive.current) setOpening(false)
    }
  })
  const share = safe(async (src) => {
    P(null)
    await api('pick', { id: src.id, audio })
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        width: { ideal: quality.width },
        frameRate: { ideal: quality.fps },
      },
      audio,
    })
    if (!alive.current || tracks.movie || recovery.current.needed)
      return stop(stream)
    tracks.screen = stream
    tracks.screen.getVideoTracks()[0].onended = () => off('screen')
    update()
  })
  const watch = useWatch({
    on,
    room,
    network: key,
    me,
    tracks,
    media: {
      mobile,
      peers,
      people,
      remotes,
      signal,
      setMovie,
      output: prefs.output,
      deaf,
      level,
      movieVolume,
      setMovieVolume,
    },
    mutedByHost: (id) => policyFor(net?.meta, id, room).muted,
    enabled: ready && !net?.meta?.standby && net?.status === 'Connected',
    online:
      (!prefs.mode || prefs.mode === 'standard') && prefs.internet !== false,
    canShare: room.startsWith('dm:') || canControl(net?.meta, me),
  })
  return (
    <section className="call">
      <div className="tiles">
        {watch.tile}
        {local.mic && (
          <Tile
            mobile={mobile}
            self
            user={people[me]}
            name="You"
            stream={local.camera || local.mic}
            video={!!local.camera}
          />
        )}
        {local.screen && (
          <Tile self stream={local.screen} video name="Your screen" />
        )}
        {remotes.flatMap((p) => [
          <Tile
            mobile={mobile}
            key={p.user}
            level={level(p.user)}
            changeLevel={setLevel(p.user)}
            stream={p.cam}
            quiet={deaf || policyFor(net?.meta, p.user, room).muted}
            output={prefs.output}
            user={people[p.user]}
            name={
              (people[p.user]?.name || 'Peer') +
              (p.route ? ' · ' + p.route : p.connected ? '' : ' · Connecting')
            }
            video={p.state.camera}
          />,
          p.state.screen && (
            <Tile
              mobile={mobile}
              key={p.user + 'screen'}
              level={level(p.user)}
              changeLevel={setLevel(p.user)}
              stream={p.screen}
              video
              quiet={deaf || policyFor(net?.meta, p.user, room).muted}
              output={prefs.output}
              name="Shared screen"
            />
          ),
        ])}
      </div>
      {board && (
        <Soundboard
          close={() => showBoard(false)}
          {...{
            library,
            sounds,
            enable,
            previewOnly,
            setPreviewOnly,
            boardVolume,
            setBoardVolume,
            mute,
            deaf,
            peers,
            people,
            level,
            setLevel,
          }}
          ready={ready && net?.status === 'Connected'}
          mic={tracks.mic?.getAudioTracks()[0]}
          output={prefs.output}
          send={(id) => {
            if (!play(me, id)) return false
            for (const u of peers) signal(u, { board: id }).catch(() => {})
            return true
          }}
        />
      )}
      <div className="line callbar">
        <Privacy net={net} route={path} call />
        <span className="callStatus">
          {net?.status !== 'Connected'
            ? 'Reconnecting call…'
            : ready
              ? prefs.ptt
                ? 'Hold ' + (prefs.talkKey || 'right Ctrl')
                : mobile
                  ? call.name
                  : 'Voice connected'
              : 'Connecting'}
          {rule.muted && (
            <small> · {rule.listener ? 'Audience' : 'Server muted'}</small>
          )}
        </span>
        <CallTools
          key={key + ':' + room}
          {...{ pcs, tracks, ready, call, me, net, on, ask, mobile, move }}
          muted={mute || deaf}
          ptt={prefs.ptt}
          watch={watch}
          media={{
            quality,
            setQuality,
            mobile,
            peers,
            level,
            setLevel,
            people,
            mode,
            changeMode,
            filter,
            toggleFilter,
            busy: opening || working,
            camera: local.camera,
          }}
        />
        <Icon
          icon={AudioLines}
          label="Soundboard and voice levels"
          active={board}
          aria-expanded={board}
          aria-haspopup="dialog"
          onClick={() => showBoard(!board)}
        />
        <Icon
          label={mute ? 'Unmute' : 'Mute'}
          icon={mute ? MicOff : Mic}
          active={mute}
          onClick={() => M(!mute)}
        />
        <Icon
          label="Deafen"
          icon={deaf ? HeadphoneOff : Headphones}
          active={deaf}
          onClick={() => D(!deaf)}
        />
        <Icon
          label="Camera"
          disabled={opening || working || !ready}
          aria-pressed={!!local.camera}
          icon={local.camera ? VideoOff : Video}
          active={!!local.camera}
          onClick={camera}
        />
        {mobile ? (
          <Icon
            label={local.screen ? 'Stop sharing screen' : 'Share screen'}
            active={!!local.screen}
            disabled={!ready || opening || !!local.movie}
            icon={local.screen ? ScreenShareOff : ScreenShare}
            onClick={() => (local.screen ? off('screen') : shareMobile())}
          />
        ) : (
          (!window.gnode?.web || navigator.mediaDevices?.getDisplayMedia) && (
            <Icon
              disabled={net?.status !== 'Connected' || !!local.movie}
              label={local.screen ? 'Stop sharing screen' : 'Share screen'}
              icon={local.screen ? ScreenShareOff : ScreenShare}
              active={!!local.screen}
              onClick={safe(async () =>
                local.screen
                  ? off('screen')
                  : window.gnode?.web
                    ? share({})
                    : P(await api('sources')),
              )}
            />
          )
        )}
        <Icon label="Disconnect" icon={PhoneOff} onClick={exit} />
      </div>
      {pick && (
        <Modal wide title="Share a screen or window" close={() => P(null)}>
          <QualityControls {...{ quality, setQuality }} />
          <Toggle checked={audio} onChange={A}>
            Include system audio on Windows
          </Toggle>
          <div className="picks">
            {pick.map((s) => (
              <button key={s.id} onClick={() => share(s)}>
                <img src={s.thumb} alt="" />
                {s.name}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </section>
  )
}
