import { connection, code, parseCode, match, wire } from './pairing'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { ArrowRight, Copy, Monitor, ShieldCheck } from 'lucide-react'
import './style.css'
import './web.css'
let link
const root = createRoot(document.getElementById('root'))
function disconnect() {
  link?.end()
  link = null
  location.replace(location.pathname + '#ended')
  location.reload()
}
function openChat(send) {
  const handlers = new Map(),
    pending = new Map(),
    drafts = {},
    reading = new Map()
  let seq = 0
  const rpc = (op, args) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(Error('Desktop did not respond.'))
      }, 60000)
      pending.set(id, { resolve, reject, timer })
      send({ op, args, id })
    })
  const state = (s) => ({
    ...s,
    prefs: {
      ...s.prefs,
      drafts,
      ice: link.internet ? 'stun:stun.l.google.com:19302' : '',
    },
  })
  window.gnode = {
    web: true,
    disconnect,
    on(type, cb) {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(cb)
      return () => handlers.get(type).delete(cb)
    },
    async call(op, args = {}) {
      if (op === 'checkUpdate' || op === 'rememberChannel' || op === 'pick')
        return
      if (op === 'stats') return {}
      if (op === 'draft') {
        drafts[args.scope] = { text: args.text, mentions: args.mentions }
        return
      }
      if (op === 'reading') {
        reading.set(
          args.room.startsWith('dm:') ? args.room : args.key + args.room,
          args.value,
        )
        return
      }
      if (op === 'copy') return navigator.clipboard.writeText(args.text)
      if (op === 'reload') return location.reload()
      if (op === 'open' && /^https?:\/\//i.test(args.url)) {
        window.open(args.url, '_blank', 'noopener,noreferrer')
        return
      }
      if (op === 'download' || op === 'openImage') {
        if (!/^data:[^,]*;base64,/.test(args.url)) throw Error('Invalid file')
        const [header, data] = args.url.split(',')
        const type = header.slice(5).split(';')[0]
        if (op === 'openImage' && !/^image\/(jpeg|png|gif|webp)$/.test(type))
          throw Error('Invalid image')
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
            type: op === 'download' ? 'application/octet-stream' : type,
          }),
        )
        if (op === 'download') {
          const a = document.createElement('a')
          a.href = url
          a.download = args.name || 'attachment'
          a.click()
        } else window.open(url, '_blank', 'noopener,noreferrer')
        setTimeout(() => URL.revokeObjectURL(url), 60000)
        return
      }
      const result = await rpc(op, args)
      if (op === 'messages')
        result.anchor = reading.get(
          args.room.startsWith('dm:') ? args.room : args.key + args.room,
        )
      return op === 'state' ? state(result) : result
    },
  }
  root.unmount()
  require('./app.jsx')
  return ({ type, data, id, result, error }) => {
    if (type)
      handlers
        .get(type)
        ?.forEach((f) => f(type === 'state' ? state(data) : data))
    if (!pending.has(id)) return
    const task = pending.get(id)
    pending.delete(id)
    clearTimeout(task.timer)
    if (error) task.reject(Error(error))
    else task.resolve(result)
  }
}
function Pair() {
  const [offer, set] = useState(''),
    [reply, input] = useState(''),
    [verify, show] = useState(''),
    [internet, toggle] = useState(false),
    [busy, B] = useState(false),
    [error, E] = useState(''),
    [copied, C] = useState(false)
  async function begin() {
    B(true)
    E('')
    try {
      const session = (link = connection(internet, disconnect))
      session.internet = internet
      const channel = session.pc.createDataChannel('gnode-web')
      let receive
      const send = wire(
        channel,
        (packet) => {
          if (packet.approved && !receive) receive = openChat(send)
          else receive?.(packet)
        },
        disconnect,
      )
      set(await code(session.pc, internet))
    } catch {
      E('Could not create a peer connection. Try a current desktop browser.')
    }
    B(false)
  }
  async function finish() {
    B(true)
    E('')
    try {
      await link.pc.setRemoteDescription(parseCode(reply, 'answer'))
      show(await match(link.pc))
    } catch {
      E('Paste the complete desktop reply for this session.')
    }
    B(false)
  }
  return (
    <main className="shell pairPage">
      <div className="pairBox">
        <a href="/" className="pairBrand">
          <img src="mark.svg" alt="" />
          gnode <span>WEB</span>
        </a>
        <h1>
          {verify
            ? 'Check both screens'
            : offer
              ? 'Connect to desktop'
              : 'Bring your chats here'}
        </h1>
        {verify ? (
          <>
            <p>
              Confirm this code in Gnode on your desktop. If the codes differ,
              cancel the session.
            </p>
            <strong className="matchCode">{verify}</strong>
            <p role="status">Waiting for desktop approval…</p>
          </>
        ) : offer ? (
          <>
            <p>
              In the desktop app, open <b>Settings → Profile → Gnode Web</b>.
              Paste this code and generate a reply.
            </p>
            <textarea
              readOnly
              aria-label="Browser pairing code"
              onFocus={(e) => e.target.select()}
              value={offer}
            />
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(offer)
                  C(true)
                } catch {
                  E('Select and copy the code above.')
                }
              }}
            >
              <Copy size={16} />
              {copied ? 'Copied' : 'Copy pairing code'}
            </button>
            <label>
              Desktop reply
              <textarea
                placeholder="Paste the reply from Gnode"
                value={reply}
                onChange={(e) => input(e.target.value.trim())}
              />
            </label>
            <button
              className="primary"
              disabled={busy || !reply}
              onClick={finish}
            >
              Connect <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <>
            {location.hash === '#ended' && (
              <div role="status">Session ended. Pair again to reconnect.</div>
            )}
            <p>
              Pair this browser with Gnode 0.4.11 or later on Windows or Linux.
              Your desktop stays online while you chat, call and manage
              Networks.
            </p>
            <div className="pairInfo">
              <Monitor />
              Use a trusted browser and keep the desktop app open.
            </div>
            <div className="pairInfo">
              <ShieldCheck />
              Your session ends when you close or reload this tab.
            </div>
            <label className="pairCheck">
              <input
                type="checkbox"
                checked={internet}
                onChange={(e) => toggle(e.target.checked)}
              />
              Different networks? Use Google STUN for direct connection
              discovery.
            </label>
            <button className="primary" disabled={busy} onClick={begin}>
              {busy ? 'Preparing…' : 'Create pairing code'}
              <ArrowRight size={17} />
            </button>
            <a href="/#download">Get Gnode for desktop</a>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {offer && <button onClick={disconnect}>Cancel session</button>}
      </div>
    </main>
  )
}
if (window.top === window) root.render(<Pair />)
else root.render(<p>Open Gnode Web in its own tab to pair.</p>)
window.addEventListener('pagehide', () => link?.end())
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
