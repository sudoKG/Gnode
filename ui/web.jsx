import { connection, code, parseCode, match, wire } from './pairing'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import {
  ArrowRight,
  Copy,
  Monitor,
  ShieldCheck,
  Eye,
  EyeOff,
  UserRound,
  LockKeyhole,
} from 'lucide-react'
import './style.css'
import './web.css'
import { account, saved, exportData } from '../web/account'
import { member } from '../web/member'
import publicPage from '../core/public-page.cjs'
import { PublicLanding } from './public-landing'
let link
let pendingJoin = /^#join\/[\w-]{1,4080}$/.test(location.hash)
  ? 'gnode://join/' + location.hash.slice(6)
  : ''
const root = createRoot(document.getElementById('root'))
function disconnect() {
  link?.end()
  link = null
  location.replace(location.pathname + '#ended')
  location.reload()
}
function openChat(send, info) {
  const handlers = new Map(),
    pending = new Map(),
    drafts = {},
    reading = new Map()
  let seq = 0
  const rpc = info
    ? member(info, (type, data) => dispatch({ type, data }))
    : (op, args) =>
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
    ...(pendingJoin ? { deepLink: pendingJoin } : {}),
    prefs: {
      ...s.prefs,
      drafts,
      ice: info ? s.prefs.ice || '' : '',
    },
  })
  window.gnode = {
    web: true,
    member: !!info,
    backup: info?.backup,
    disconnect: info ? () => location.reload() : disconnect,
    on(type, cb) {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(cb)
      return () => handlers.get(type).delete(cb)
    },
    async call(op, args = {}) {
      if (
        op === 'checkUpdate' ||
        (!info && op === 'rememberChannel') ||
        op === 'pick'
      )
        return
      if (op === 'consume') {
        pendingJoin = ''
        history.replaceState(null, '', location.pathname + location.search)
        return
      }
      if (op === 'stats') return {}
      // Handle recovery locally. A paired page must never forward passwords
      // or recovery requests to the desktop over the session.
      if (op === 'recovery') {
        if (args.action === 'export') {
          const snapshot = await rpc('state')
          if (snapshot.me !== args.account)
            throw Error('Account changed. Reopen Settings.')
          exportData(
            snapshot,
            info && args.includeMessages ? await rpc('ownMessages') : undefined,
          )
          return true
        }
        if (!info) throw Error('Open Account & recovery on the paired desktop.')
        return info.recovery(args)
      }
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
  return dispatch
  function dispatch({ type, data, id, result, error }) {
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
function Start() {
  const [known] = useState(saved)
  const [visible, setVisible] = useState(false)
  const [mode, change] = useState(known ? 'unlock' : 'create')
  const [error, E] = useState(''),
    [busy, B] = useState(false)
  if (mode === 'pair') return <Pair />
  const create = mode === 'create',
    phrase = mode === 'words',
    restore = mode === 'restore' || phrase
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const data = new FormData(e.currentTarget)
    B(true)
    E('')
    try {
      if (phrase && data.get('password') !== data.get('confirm'))
        throw Error('Your new passwords don’t match. Enter them again.')
      const info = await account({
        create,
        name: data.get('name')?.trim(),
        file: data.get('file'),
        phrase: phrase ? data.get('words') : undefined,
        password: data.get('password'),
        join: data.has('join'),
      })
      openChat(null, info)
    } catch (err) {
      E(err.message)
      B(false)
    }
  }
  return (
    <main className="shell pairPage">
      <form className="pairBox" method="post" onSubmit={submit}>
        <a href="/" className="pairBrand">
          <img src="mark.svg" alt="" />
          gnode <span>WEB</span>
        </a>
        {location.hash === '#ended' && (
          <div role="status">Session ended. Pair again to reconnect.</div>
        )}
        <div className="joinIntro">
          <h1>
            {known
              ? 'Welcome back'
              : restore
                ? 'Restore your web account'
                : 'Join from your browser'}
          </h1>
          <p>
            {known
              ? 'Unlock the account saved in this browser.'
              : restore
                ? phrase
                  ? 'Recover your ID and choose a new browser password. Rejoin Networks by invite.'
                  : 'Use a Gnode Web file or an account backup from Android, Windows or Linux.'
                : 'Chat and call here. Use the desktop app to host a Network.'}
          </p>
        </div>
        {restore && (
          <div className="restoreChoice">
            <button
              type="button"
              disabled={busy}
              aria-pressed={!phrase}
              onClick={() => {
                change('restore')
                E('')
                setVisible(false)
              }}
            >
              Account file
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={phrase}
              onClick={() => {
                change('words')
                E('')
                setVisible(false)
              }}
            >
              24 words
            </button>
          </div>
        )}
        {(create || phrase) && (
          <label>
            Display name
            <span className="joinField">
              <UserRound size={17} aria-hidden="true" />
              <input
                name="name"
                required
                maxLength={32}
                autoComplete="nickname"
                placeholder="Your name"
              />
            </span>
          </label>
        )}
        {restore &&
          (phrase ? (
            <label>
              24 recovery words
              <textarea
                name="words"
                rows={4}
                required
                maxLength={320}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="Enter your Gnode words in order"
              />
            </label>
          ) : (
            <label>
              Account file
              <input name="file" type="file" accept=".gnode" required />
            </label>
          ))}
        <div className="joinPassword">
          <label htmlFor="webPassword">
            {phrase ? 'New web password' : 'Password'}
          </label>
          <div className="joinField">
            <LockKeyhole size={17} aria-hidden="true" />
            <input
              key={mode}
              id="webPassword"
              name="password"
              type={visible ? 'text' : 'password'}
              autoComplete={
                create || phrase ? 'new-password' : 'current-password'
              }
              required
              minLength={10}
              placeholder="At least 10 characters"
            />
            <button
              type="button"
              aria-label={visible ? 'Hide password' : 'Show password'}
              aria-controls="webPassword"
              onClick={() => setVisible((value) => !value)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {phrase && (
          <label>
            Confirm new web password
            <span className="joinField">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                placeholder="Re-enter your new password"
              />
            </span>
          </label>
        )}
        {create && (
          <label className="pairCheck">
            <input type="checkbox" name="join" defaultChecked />
            Join Gnode Community
          </label>
        )}
        {!known && (
          <div className="pairInfo joinBackup">
            <ShieldCheck size={18} aria-hidden="true" />
            <small>
              {restore && !phrase
                ? 'Your file password unlocks this browser. Only your identity, preferences and enabled Internet Networks are restored. History and hosting stay on your devices.'
                : phrase
                  ? 'Only enter your words on a trusted device at gnode.chat. Never share them.'
                  : 'Save a backup or your recovery words before clearing browser data. There is no central password reset.'}
            </small>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="joinActions">
          <button className="primary" disabled={busy}>
            {busy
              ? 'Opening account...'
              : create
                ? 'Create account'
                : restore
                  ? 'Restore account'
                  : 'Unlock account'}
            <ArrowRight size={17} />
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => change('pair')}
          >
            <Monitor size={17} />
            Pair existing desktop
          </button>
          {!known && (
            <button
              type="button"
              className="joinRestore"
              disabled={busy}
              onClick={() => {
                setVisible(false)
                change(restore ? 'create' : 'restore')
                E('')
              }}
            >
              {restore ? 'Create a new account' : 'Restore a web account'}
            </button>
          )}
        </div>
        <small className="joinPrivacy">
          {location.host} sees your IP and the Network ID when you connect.
          Google STUN helps find a direct route. Hosts and call participants may
          see your IP.
        </small>
      </form>
    </main>
  )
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
            <button onClick={() => location.reload()}>
              Back to web accounts
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {offer && <button onClick={disconnect}>Cancel session</button>}
      </div>
    </main>
  )
}
if (window.top === window) {
  const hosted = document.getElementById('root').dataset.network
  const page = publicPage.read(hosted || location.hash)
  if (page)
    root.render(
      <PublicLanding
        page={page}
        web={location.origin + (hosted ? '/app/' : location.pathname)}
        join={
          hosted
            ? undefined
            : () => {
                pendingJoin = publicPage.link(page)
                history.replaceState(
                  null,
                  '',
                  location.pathname + '#join/' + pendingJoin.slice(13),
                )
                root.render(<Start />)
              }
        }
      />,
    )
  else if (hosted || location.hash.startsWith('#network/'))
    root.render(
      <main className="gnLanding">
        <p>Invalid or incomplete Network page. Ask the owner for a new link.</p>
      </main>,
    )
  else root.render(<Start />)
} else root.render(<p>Open Gnode Web in its own tab to pair.</p>)
window.addEventListener('pagehide', () => link?.end())
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
