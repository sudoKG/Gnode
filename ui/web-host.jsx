import { useState, useEffect } from 'react'
import { Globe } from 'lucide-react'
import { connection, parseCode, code, match, wire } from './pairing'
import { api, on, notice, safe, Modal } from './shared'

let current,
  view = {}
function show(next) {
  view = next
  window.dispatchEvent(new Event('web-session'))
}
function stop() {
  const prev = current
  current = null
  prev?.end()
  prev?.cleanup?.()
  show({})
}
function snapshot(s) {
  const { me, profile, networks, inbox, version, lastDM, prefs } = s
  const publicPrefs = { alerts: prefs.alerts, internet: prefs.internet }
  for (const key of [
    'theme',
    'size',
    'accent',
    'compact',
    'reduced',
    'mode',
    'fps',
    'width',
    'blocked',
    'muted',
    'folders',
    'streamer',
    'mutedUntil',
    'missed',
    'networkAlerts',
    'channelAlerts',
    'dmAlerts',
    'saved',
    'favorites',
    'friends',
    'messageTone',
    'mentionTone',
    'voiceSounds',
  ])
    publicPrefs[key] = prefs[key]
  return {
    unread: s.unread,
    activity: s.activity,
    me,
    profile,
    networks,
    inbox,
    version,
    lastDM,
    prefs: publicPrefs,
  }
}
async function pair(text, account) {
  const offer = parseCode(text, 'offer')
  const s = await api('state')
  if (
    s.me !== account ||
    s.prefs.mode !== 'standard' ||
    (offer.internet && s.prefs.internet === false)
  )
    throw Error('Check your connection settings.')
  stop()
  show({ busy: true })
  const close = () => {
    if (current === link) stop()
  }
  const link = (current = connection(offer.internet, close))
  link.account = account
  link.internet = offer.internet
  const { pc } = link
  pc.ondatachannel = ({ channel }) => {
    if (link.channel || channel.label !== 'gnode-web') return close()
    link.channel = channel
    const ready = () => {
      if (current === link) show({ ...view, ready: true })
    }
    channel.onopen = ready
    if (channel.readyState === 'open') ready()
  }
  try {
    await pc.setRemoteDescription(offer)
    const answer = await code(pc, offer.internet)
    const verify = await match(pc)
    if (current === link) show({ ...view, busy: false, answer, verify })
  } catch {
    close()
    throw Error('Could not pair. Generate a fresh browser code.')
  }
}
function approve() {
  const link = current
  if (!link?.channel || !view.ready || !view.verify) return
  const close = () => {
    if (link === current) stop()
  }
  const allowed = [
    'messages',
    'searchNetwork',
    'markRead',
    'earlier',
    'send',
    'gif',
    'signal',
    'pending',
    'qr',
    'directory',
    'join',
    'joinPublic',
    'create',
    'invite',
    'orderNetworks',
    'profile',
    'reach',
    'volunteer',
  ]
  let voice
  const send = wire(
    link.channel,
    async ({ id, op, args }) => {
      try {
        if (!Number.isSafeInteger(id) || !current || current !== link) return
        if (
          !allowed.includes(op) &&
          !['request', 'state', 'prefs'].includes(op)
        )
          throw Error('Use the desktop app for this action.')
        if (op === 'prefs') {
          const next = {}
          for (const k of [
            'theme',
            'size',
            'accent',
            'compact',
            'reduced',
            'fps',
            'width',
            'blocked',
            'muted',
            'folders',
            'streamer',
            'mutedUntil',
            'missed',
            'networkAlerts',
            'channelAlerts',
            'dmAlerts',
            'alerts',
            'saved',
            'favorites',
            'friends',
            'messageTone',
            'mentionTone',
            'voiceSounds',
          ])
            if (Object.hasOwn(args, k)) next[k] = args[k]
          args = next
        }
        if (op === 'messages')
          args.limit = Math.min(500, Math.max(1, Number(args.limit) || 80))
        if (
          op === 'request' &&
          args.op === 'friend' &&
          args.args?.action === 'link'
        )
          throw Error('Approve direct access on the desktop.')
        if (
          op === 'request' &&
          args.op === 'transferPart' &&
          ['cache', 'saveDownload', 'clearDownload'].includes(args.args?.action)
        )
          throw Error('Manage hosting on desktop.')
        if (
          op === 'request' &&
          ['devices', 'syncDevice', 'deviceProof'].includes(args.op)
        )
          throw Error('Manage devices on desktop.')
        if (op === 'request' && args.op === 'voice')
          voice = args.args.room ? args.key : null
        const result = await api(op, args)
        send({ id, result: op === 'state' ? snapshot(result) : result })
      } catch (e) {
        send({ id, error: e.message })
      }
    },
    close,
  )
  const offs = [
    'state',
    'activity',
    'signal',
    'voiceSwitch',
    'incoming',
    'typing',
    'warning',
  ].map((type) =>
    on(type, (data) => {
      if (
        type === 'state' &&
        (data.me !== link.account ||
          data.prefs.mode !== 'standard' ||
          (link.internet && data.prefs.internet === false))
      )
        return close()
      send({ type, data: type === 'state' ? snapshot(data) : data })
    }),
  )
  link.cleanup = () => {
    offs.forEach((f) => f())
    if (voice)
      api('request', { key: voice, op: 'voice', args: {} }).catch(() => {})
  }
  show({ connected: true })
  send({ approved: true })
}
export function WebStatus({ me, mode, open }) {
  const [status, set] = useState(view)
  useEffect(() => {
    const change = () => set(view)
    window.addEventListener('web-session', change)
    return () => {
      window.removeEventListener('web-session', change)
      stop()
    }
  }, [me, mode])
  if (window.gnode.member)
    return (
      <div className="webStatus">
        <Globe size={15} />
        Gnode Web <button onClick={() => open('recovery')}>Back up</button>
        <button onClick={() => open('webExport')}>Link desktop</button>
        <button onClick={() => window.gnode.disconnect()}>Lock</button>
      </div>
    )
  if (window.gnode.web)
    return (
      <div className="webStatus">
        <Globe size={15} />
        Gnode Web
        <button onClick={() => open('recovery')}>Export data</button>
        <button onClick={() => window.gnode.disconnect()}>Disconnect</button>
      </div>
    )
  if (!status.connected) return null
  return (
    <div className="webStatus">
      <Globe size={15} />
      Browser connected<button onClick={stop}>Disconnect</button>
    </div>
  )
}
export function WebHost({ me, close }) {
  const [status, set] = useState(view),
    [offer, input] = useState('')
  useEffect(() => {
    const update = () => set(view)
    window.addEventListener('web-session', update)
    return () => {
      window.removeEventListener('web-session', update)
      if (!view.connected) stop()
    }
  }, [])
  return (
    <Modal title="Gnode Web" close={close}>
      <div className="stack">
        {status.connected ? (
          <button onClick={stop}>Disconnect browser</button>
        ) : status.answer ? (
          <>
            <p>
              Paste this reply in your browser. Compare the code on both screens
              before allowing access.
            </p>
            <textarea
              readOnly
              aria-label="Desktop reply"
              value={status.answer}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="secondary"
              onClick={safe(async () => {
                await api('copy', { text: status.answer })
                notice('Desktop reply copied')
              })}
            >
              Copy reply
            </button>
            <h2>{status.verify}</h2>
            <p>
              This browser can read and send messages, join calls, and manage
              Networks as you. Only approve your own browser.
            </p>
            <button
              className="primary"
              disabled={!status.ready}
              onClick={() => {
                approve()
                close()
              }}
            >
              {status.ready
                ? 'Codes match · Allow browser'
                : 'Waiting for browser…'}
            </button>
          </>
        ) : (
          <>
            <p>
              Open gnode.chat/app on a trusted browser. Paste its pairing code
              here. Keep this desktop online for the session.
            </p>
            <textarea
              placeholder="gnode-web-…"
              aria-label="Browser pairing code"
              value={offer}
              onChange={(e) => input(e.target.value.trim())}
            />
            <button
              className="primary"
              disabled={!offer || status.busy}
              onClick={safe(() => pair(offer, me))}
            >
              Generate reply
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
