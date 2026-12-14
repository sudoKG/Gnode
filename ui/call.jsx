import { useState, useEffect, useRef } from 'react'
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
} from 'lucide-react'
import { api, on, Icon, Modal, Toggle, notice, safe, Avatar } from './shared'
function Tile({ stream, name, user, video, quiet, self, output }) {
  const ref = useRef(),
    [talk, setTalk] = useState(false)
  useEffect(() => {
    const el = ref.current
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
  return (
    <div className={'tile ' + (talk ? 'talk' : '')}>
      <video
        ref={ref}
        muted={self || quiet}
        playsInline
        autoPlay
        style={{ opacity: video ? 1 : 0 }}
      />
      {!video && <Avatar user={user} size={54} />}
      <div className="tiletools">
        <span>{name}</span>
        {!self && (
          <input
            type="range"
            min="0"
            max="1"
            step=".05"
            defaultValue="1"
            aria-label={'Volume for ' + name}
            onChange={(e) => (ref.current.volume = +e.target.value)}
          />
        )}
        {video && (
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
export function Call({ call, exit, net, me, prefs }) {
  const { key, room } = call,
    people = net?.meta?.members || {}
  const pcs = useRef(new Map()).current
  const tracks = useRef({}).current
  const [local, setLocal] = useState({}),
    [remotes, change] = useState([]),
    [ready, start] = useState(false),
    [mute, M] = useState(false),
    [deaf, D] = useState(false),
    [pick, P] = useState(null),
    [audio, A] = useState(false)
  const recovery = useRef({ needed: false, timer: null, joined: false })
  const relay = prefs.mode !== 'standard'
  const ask = (op, args) => api('request', { key, op, args })
  const signal = (to, value) =>
    api('signal', { key, room, to, value, turnOnly: relay })
  const peers = Object.keys(people).filter(
    (u) => people[u].voice === room && u !== me && !prefs.blocked?.includes(u),
  )
  function refresh() {
    change(
      [...pcs].map(([user, p]) => ({
        user,
        cam: p.cam,
        screen: p.screen,
        state: p.state,
        connected: p.connectionState === 'connected',
      })),
    )
  }
  function state() {
    return { camera: !!tracks.camera, screen: !!tracks.screen }
  }
  function streams() {
    return [
      tracks.mic?.getAudioTracks()[0],
      tracks.camera?.getVideoTracks()[0],
      tracks.screen?.getVideoTracks()[0],
      tracks.screen?.getAudioTracks()[0],
    ]
  }
  function update() {
    setLocal({ ...tracks })
    for (const [u, p] of pcs) {
      p.getTransceivers().forEach((t, i) =>
        t.sender
          .replaceTrack(streams()[i] || null)
          .catch(() => notice('Could not switch media track')),
      )
      signal(u, { state: state() }).catch(() => {})
    }
  }
  function remove(u) {
    const p = pcs.get(u)
    pcs.delete(u)
    if (p) {
      p.close()
      refresh()
    }
  }
  function make(u) {
    if (pcs.has(u)) return pcs.get(u)
    const iceServers = prefs.ice
      ? [
          {
            urls: prefs.ice,
            username: prefs.turnUser || '',
            credential: prefs.turnPass || '',
          },
        ]
      : []
    const p = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: relay ? 'relay' : 'all',
    })
    pcs.set(u, p)
    p.state = {}
    p.cam = new MediaStream()
    p.screen = new MediaStream()
    p.queue = []
    if (me < u)
      ['audio', 'video', 'video', 'audio'].forEach((kind, i) => {
        const tx = p.addTransceiver(kind, { direction: 'sendrecv' })
        if (streams()[i]) tx.sender.replaceTrack(streams()[i])
      })
    p.ontrack = (e) => {
      const pos = p.getTransceivers().indexOf(e.transceiver)
      const name = pos >= 2 ? 'screen' : 'cam'
      p[name] = new MediaStream([...p[name].getTracks(), e.track])
      refresh()
    }
    p.onicecandidate = (e) => {
      if (e.candidate) signal(u, { ice: e.candidate.toJSON() }).catch(() => {})
    }
    p.onconnectionstatechange = () => {
      refresh()
      if (p.connectionState === 'failed' && me < u)
        offer(u, true).catch(() => notice('Call connection failed'))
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
    let alive = true
    ;(async () => {
      if (relay && (prefs.mode === 'tor' || !/^turns?:/.test(prefs.ice)))
        throw Error(
          'Calls are disabled in this mode without an allowed TURN relay.',
        )
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: prefs.mic ? { exact: prefs.mic } : undefined,
          echoCancellation: !prefs.raw,
          noiseSuppression: !prefs.raw,
          autoGainControl: !prefs.raw,
        },
      })
      if (!alive) return stop(mic)
      tracks.mic = mic
      update()
      await ask('voice', { room })
      if (alive) start(true)
    })().catch((e) => {
      notice(e.message)
      exit()
    })
    return () => {
      alive = false
      clearTimeout(recovery.current.timer)
      for (const p of pcs.values()) p.close()
      pcs.clear()
      Object.values(tracks).forEach(stop)
      ask('voice', {}).catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (!ready) return
    const session = recovery.current
    if (!net || net.status === 'Denied') {
      exit()
      return
    }
    if (net.status !== 'Connected') {
      if (!session.needed) {
        session.needed = true
        session.joined = false
        session.timer = setTimeout(() => {
          notice('Could not reconnect the call')
          exit()
        }, 30000)
        for (const u of pcs.keys()) remove(u)
        if (tracks.screen) {
          stop(tracks.screen)
          delete tracks.screen
          setLocal({ ...tracks })
          notice('Sharing stopped while reconnecting')
        }
        P(null)
      }
      return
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
    for (const u of pcs.keys()) if (!peers.includes(u)) remove(u)
    for (const u of peers)
      if (me < u && !pcs.has(u)) offer(u).catch((e) => notice(e.message))
  }, [peers.join(), people[me]?.voice, net?.status, ready])
  useEffect(
    () =>
      on('signal', ({ key: k, data: { from, room: r, value: v } }) => {
        if (
          net?.status !== 'Connected' ||
          k !== key ||
          r !== room ||
          !tracks.mic ||
          prefs.blocked?.includes(from) ||
          !people[from]
        )
          return
        safe(async () => {
          const p = make(from)
          if (v.state) {
            p.state = v.state
            refresh()
          }
          if (v.ice) {
            if (p.remoteDescription) await p.addIceCandidate(v.ice)
            else p.queue.push(v.ice)
          }
          if (v.sdp) {
            await p.setRemoteDescription(v.sdp)
            for (const ice of p.queue.splice(0)) await p.addIceCandidate(ice)
            if (v.sdp.type === 'offer') {
              await Promise.all(
                p.getTransceivers().map((t, i) => {
                  t.direction = 'sendrecv'
                  return t.sender.replaceTrack(streams()[i] || null)
                }),
              )
              await p.setLocalDescription(await p.createAnswer())
              await signal(from, {
                sdp: p.localDescription.toJSON(),
                state: state(),
              })
            }
          }
        })()
      }),
    [net, ready],
  )
  useEffect(() => {
    const mic = tracks.mic?.getAudioTracks()[0]
    if (!mic) return
    mic.enabled = !(mute || deaf || prefs.ptt)
    if (!prefs.ptt) return
    const down = (e) => {
      if (e.code === 'ControlRight' && !mute && !deaf) mic.enabled = true
    }
    const up = (e) => {
      if (!e.code || e.code === 'ControlRight') mic.enabled = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [ready, mute, deaf, prefs.ptt])
  const off = (key) => {
    stop(tracks[key])
    delete tracks[key]
    update()
  }
  const camera = safe(async () => {
    if (local.camera) return off('camera')
    tracks.camera = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: prefs.camera ? { exact: prefs.camera } : undefined,
        width: { ideal: 1280 },
      },
    })
    tracks.camera.getVideoTracks()[0].onended = () => off('camera')
    update()
  })
  const share = safe(async (src) => {
    P(null)
    await api('pick', { id: src.id, audio })
    tracks.screen = await navigator.mediaDevices.getDisplayMedia({
      video: {
        width: { ideal: Number(prefs.width) || 1920 },
        frameRate: { ideal: Number(prefs.fps) || 30 },
      },
      audio,
    })
    tracks.screen.getVideoTracks()[0].onended = () => off('screen')
    update()
  })
  return (
    <section className="call">
      <div className="tiles">
        {local.mic && (
          <Tile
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
            key={p.user}
            stream={p.cam}
            quiet={deaf}
            output={prefs.output}
            user={people[p.user]}
            name={
              (people[p.user]?.name || 'Peer') +
              (p.connected ? '' : ' · Connecting')
            }
            video={p.state.camera}
          />,
          p.state.screen && (
            <Tile
              key={p.user + 'screen'}
              stream={p.screen}
              video
              quiet={deaf}
              output={prefs.output}
              name="Shared screen"
            />
          ),
        ])}
      </div>
      <div className="line callbar">
        <Radio size={16} />
        {net?.status !== 'Connected'
          ? 'Reconnecting call…'
          : ready
            ? prefs.ptt
              ? 'Hold right Ctrl'
              : 'Voice connected'
            : 'Connecting'}
        <div className="grow" />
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
          icon={local.camera ? VideoOff : Video}
          active={!!local.camera}
          onClick={camera}
        />
        <Icon
          disabled={net?.status !== 'Connected'}
          label="Share screen"
          icon={local.screen ? ScreenShareOff : ScreenShare}
          active={!!local.screen}
          onClick={safe(async () =>
            local.screen ? off('screen') : P(await api('sources')),
          )}
        />
        <Icon label="Disconnect" icon={PhoneOff} onClick={exit} />
      </div>
      {pick && (
        <Modal wide title="Share a screen or window" close={() => P(null)}>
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
