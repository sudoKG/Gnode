import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowRight,
  ScanLine,
  Link2,
  Plus,
  Hash,
  Users,
  X,
  LockKeyhole,
  Network,
  Menu,
  Server,
  ChevronRight,
  Copy,
  Wifi,
  Check,
  MessageSquare,
} from 'lucide-react'
import { Scan } from './scan'
import { inviteInfo } from '../ui/invite-info'
import './style.css'
const waiting = new Map()
let seq = 0
function ask(op, data = {}) {
  const rid = ++seq
  return new Promise((resolve, reject) => {
    waiting.set(rid, { resolve, reject })
    Phone.send(JSON.stringify({ ...data, op, rid }))
  })
}
const mark = (
  <div className="brand">
    <img src="mark.svg" />
    gnode
  </div>
)
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
const clock = (n) =>
  new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
function Avatar({ name, online }) {
  return (
    <span className={'avatar tint' + (name.charCodeAt(0) % 5)}>
      {initials(name)}
      {online && <i />}
    </span>
  )
}
function MapArt() {
  return (
    <div className="art" aria-hidden="true">
      <svg viewBox="0 0 330 160" fill="none">
        <g stroke="#2c4957" strokeDasharray="4 6">
          <ellipse cx="165" cy="80" rx="145" ry="66" />
          <ellipse cx="165" cy="80" rx="102" ry="48" />
        </g>
        <g stroke="#35768a" strokeWidth="1.4">
          <path d="M36 56L165 80L288 114L260 30L165 80L77 132L36 56" />
          <path d="M77 132L288 114" opacity=".4" />
        </g>
        <g fill="#63e0fc" stroke="#173745" strokeWidth="5">
          <circle cx="36" cy="56" r="8" />
          <circle cx="288" cy="114" r="8" />
          <circle cx="260" cy="30" r="7" />
          <circle cx="77" cy="132" r="6" />
        </g>
        <circle cx="165" cy="80" r="44" fill="#12323e" stroke="#24718a" />
        <circle cx="165" cy="80" r="36" fill="#10212d" />
      </svg>
      <img src="mark.svg" />
    </div>
  )
}
function App() {
  const [s, S] = useState({}),
    [panel, P] = useState(''),
    [name, N] = useState(''),
    [link, L] = useState(''),
    [allow, allowInternet] = useState(true),
    [remote, setRemote] = useState(false),
    [bridge, setBridge] = useState(''),
    [network, T] = useState(''),
    [invite, I] = useState(''),
    [drafts, D] = useState({}),
    [busy, B] = useState(false),
    [note, A] = useState(''),
    [fatal, F] = useState('')
  const scroller = useRef(),
    toast = useRef(),
    pin = useRef(true),
    before = useRef(0)
  function notify(msg) {
    A(msg)
    clearTimeout(toast.current)
    toast.current = setTimeout(() => A(''), 4600)
  }
  const close = () => P('')
  function join(link) {
    L(link)
    P('join')
  }
  useEffect(() => {
    window.receive = (d) => {
      if (d.state) {
        S(d.state)
        Phone.hosting(!!d.state.serving)
      }
      if (d.link) join(d.link)
      if (d.invite) {
        I(d.invite)
        P('invite')
      }
      if (d.fatal) F(d.fatal)
      if (d.notice) notify(d.notice)
      const id = d.ok || d.failed
      if (id) {
        const promise = waiting.get(id)
        waiting.delete(id)
        if (d.failed) promise?.reject(Error(d.notice))
        else promise?.resolve()
      }
    }
    Phone.send('{"op":"refresh"}')
  }, [])
  window.goBack = () => {
    if (!panel) return false
    P(panel === 'scan' ? 'join' : panel === 'consent' ? 'hosting' : '')
    return true
  }
  const {
    key,
    me,
    room,
    people = [],
    channels = [],
    messages = [],
    networks = [],
    pool = {},
  } = s
  const current = key + '-' + room
  const draft = drafts[current] || ''
  const who = (id) => people.find((x) => x.id === id)?.name || 'Former member'
  const dmTitle = (id) =>
    id
      .slice(3)
      .split(',')
      .filter((x) => x !== me)
      .map(who)
      .join(', ')
  const title = room?.startsWith('dm:')
    ? dmTitle(room)
    : channels.find((x) => x.id === room)?.name
  const connected = s.status === 'Connected'
  const info = inviteInfo(link)
  const active = s.standby === me && !!me && connected
  const status = s.paused
    ? 'Hosting paused'
    : !connected
      ? s.status
      : active
        ? 'Hosting here'
        : s.standby
          ? 'Hosted by ' + who(s.standby)
          : s.local
            ? 'Primary host'
            : pool.ready
              ? 'Ready to host'
              : pool.syncing
                ? 'Synchronizing…'
                : 'Connected'
  const last = messages.at(-1)
  useLayoutEffect(() => {
    pin.current = true
    before.current = 0
  }, [current])
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (before.current) {
      el.scrollTop += el.scrollHeight - before.current
      before.current = 0
    } else if (pin.current || last?.author === me)
      el.scrollTop = el.scrollHeight
  }, [current, last?.id, last?.pending, messages.length])
  const doIt = async (op, args = {}, next) => {
    if (busy) return
    B(true)
    try {
      await ask(op, { key, ...args })
      next?.()
    } catch (e) {
      notify(e.message)
    } finally {
      B(false)
    }
  }
  const select = (room, k = key) => doIt('select', { room, key: k }, close)
  const submit = (e) => {
    e.preventDefault()
    if (!draft.trim() || busy) return
    pin.current = true
    doIt('post', { room, text: draft }, () =>
      D((old) => (old[current] === draft ? { ...old, [current]: '' } : old)),
    )
  }
  const primary = (label, click, disabled = false) => (
    <button className="primary" disabled={disabled || busy} onClick={click}>
      {busy ? 'Working…' : label}
      <ArrowRight />
    </button>
  )
  const add = (
    <div className="stack">
      <button className="primary" onClick={() => P('scan')}>
        <ScanLine />
        Scan desktop QR
      </button>
      <button className="secondary" onClick={() => join('')}>
        <Link2 />
        Join with a link
      </button>
      <button className="plain" onClick={() => P('create')}>
        <Plus />
        Create a Network
      </button>
    </div>
  )
  const toastNode = note && (
    <div className="notice" role="status">
      {note}
    </div>
  )
  if (fatal)
    return (
      <main className="start">
        {mark}
        <h1>Couldn’t load chat</h1>
        <p>{fatal}</p>
      </main>
    )
  if (!s.networks)
    return (
      <main className="start">
        {mark}
        <p>Opening your local profile…</p>
      </main>
    )
  if (!me)
    return (
      <main className="start">
        {mark}
        <MapArt />
        <h1>
          Meet on your
          <br />
          own Network.
        </h1>
        <p>
          Choose a name for this phone. Your desktop and phone will appear as
          separate members.
        </p>
        <label>
          Display name
          <input
            value={name}
            placeholder="Your name"
            maxLength={32}
            onChange={(e) => N(e.target.value)}
          />
        </label>
        {primary(
          'Create identity',
          () => doIt('identity', { name }),
          !name.trim(),
        )}
        <small>
          <LockKeyhole />
          Your identity stays on this phone.
        </small>
        {toastNode}
      </main>
    )
  if (panel === 'scan')
    return (
      <>
        <Scan back={() => P('join')} accept={join} />
        {toastNode}
      </>
    )
  const access = (
    <>
      <label className="switch">
        <input
          type="checkbox"
          checked={remote}
          onChange={(e) => setRemote(e.target.checked)}
        />
        Internet invites
      </label>
      <p>
        Let people join over mobile data or other Wi-Fi. Public discovery peers
        can see your IP.
      </p>
      {remote && (
        <>
          <label>
            Optional gnode relay
            <input
              value={bridge}
              onChange={(e) => setBridge(e.target.value)}
              placeholder="relay.example.org:45821"
              autoCapitalize="none"
              spellCheck="false"
            />
          </label>
          <p>
            Leave blank for direct connections and discovery. A relay can help
            on restrictive networks and sees addresses and traffic sizes.
          </p>
        </>
      )}
    </>
  )
  const hosting = (
    <>
      <div className="host">
        <div className="hicon">
          <Server />
        </div>
        <div>
          <b>{status}</b>
          <p>
            {s.standby ? who(s.standby) : s.network || 'Looking for a host'}
          </p>
        </div>
      </div>
      {connected && !s.local && (
        <small>Connection · {s.via === 'TCP' ? 'Direct' : s.via}</small>
      )}
      {(s.local || pool.enabled) && s.internet && (
        <small>
          {(s.local ? s.announced : pool.announced)
            ? 'Internet discovery active'
            : s.discoveryError
              ? 'Discovery unavailable · retrying'
              : 'Starting Internet discovery…'}
          {s.bridge &&
            ((s.local ? s.relayReady : pool.relayReady)
              ? ' · Relay ready'
              : ' · Relay pending')}
        </small>
      )}
      <h3>
        {s.mode === 'community'
          ? 'Community hosting'
          : s.mode === 'trusted'
            ? 'Trusted members'
            : 'Primary only'}
      </h3>
      {pool.problem && <p className="warn">{pool.problem}</p>}
      {s.local ? (
        s.paused ? (
          <>
            <p>
              Hosting on this phone is paused. Reconnect to sync messages from
              other hosts.
            </p>
            {primary('Resume hosting', () => doIt('primary', { on: true }))}
          </>
        ) : (
          <>
            <p>
              This phone is the primary. Members can volunteer once they join.{' '}
              {s.ready} ready to host.
            </p>
            {primary('Generate invite', () => doIt('invite'), !connected)}
            <button
              className="secondary"
              onClick={() => {
                setRemote(!!s.internet)
                setBridge(s.bridge || '')
                P('reach')
              }}
            >
              Internet invites · {s.internet ? 'On' : 'Off'}
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => doIt('primary', { on: false })}
            >
              Pause hosting
            </button>
            <small>
              Pausing disconnects members without another reachable host.
            </small>
          </>
        )
      ) : pool.enabled ? (
        <>
          <p>
            {pool.ready
              ? 'This phone can keep chat online for existing members.'
              : 'Keep gnode open while the encrypted history syncs.'}
          </p>
          {pool.expires && (
            <p>
              Authorization expires {new Date(pool.expires).toLocaleString()}
              <br />
              TCP port {pool.port}
            </p>
          )}
          <button
            className="secondary danger"
            disabled={busy}
            onClick={() => doIt('volunteer', { on: false })}
          >
            Stop sharing
          </button>
        </>
      ) : s.canHost ? (
        <>
          <p>
            Keep this Network online when the primary goes offline. Your role
            stays the same.
          </p>
          {primary(
            'Host on this phone',
            () => P('consent'),
            !connected || !!s.standby,
          )}
        </>
      ) : (
        <p>
          {s.standby
            ? 'The primary must return before a new host can volunteer.'
            : 'Ask the owner to enable Community hosting or add you as a trusted member on desktop.'}
        </p>
      )}
      <small>
        <Wifi />
        {s.internet
          ? 'Direct and Internet connections enabled.'
          : 'Direct connections only.'}
      </small>
    </>
  )
  const panels = {
    reach: [
      'Internet invites',
      <>
        {access}
        <p>
          After changing access, send a fresh invitation to members, including
          volunteers. Their history stays on the device.
        </p>
        {primary('Save access', () =>
          doIt('reach', { on: remote, bridge }, () => P('hosting')),
        )}
      </>,
    ],
    add: ['Add a Network', add],
    join: [
      'Join a Network',
      <>
        <p>
          Use a trusted invitation. Internet invites work over mobile data or
          Wi-Fi.
        </p>
        <label>
          Invite link
          <textarea
            rows={3}
            value={link}
            onChange={(e) => L(e.target.value)}
            placeholder="gnode://join/…"
            maxLength={4096}
          />
        </label>
        {info?.internet ? (
          <>
            <label className="switch">
              <input
                type="checkbox"
                checked={allow}
                onChange={(e) => allowInternet(e.target.checked)}
              />
              Use Internet discovery
            </label>
            <p>
              Discovery peers can see your IP.
              {info.bridge ? ' Fallback relay · ' + info.bridge : ''}
            </p>
          </>
        ) : (
          info && (
            <p>
              Direct invite. For remote access, ask the host for a new link with
              Internet invites enabled.
            </p>
          )
        )}
        {primary(
          'Join Network',
          () =>
            doIt('join', { link, internet: allow }, () => {
              L('')
              close()
            }),
          !link.trim(),
        )}
        <button className="plain" onClick={() => P('scan')}>
          <ScanLine />
          Scan desktop QR
        </button>
      </>,
    ],
    create: [
      'Create a Network',
      <>
        <p>
          This phone will host. Members can opt in to keep chat online. Hosting
          uses battery, storage and data and shares your network address.
        </p>
        <label>
          Network name
          <input
            value={network}
            maxLength={48}
            onChange={(e) => T(e.target.value)}
            placeholder="Weekend crew"
          />
        </label>
        {access}
        {primary(
          'Create and host',
          () =>
            doIt('create', { name: network, internet: remote, bridge }, () => {
              T('')
              close()
            }),
          !network.trim(),
        )}
      </>,
    ],
    invite: [
      'Invite a member',
      <>
        <p>
          One use, valid for 24 hours. Share privately.{' '}
          {s.internet
            ? 'Internet discovery enabled.'
            : 'Direct invite. Enable Internet invites under Hosting for remote members.'}
        </p>
        <textarea rows={4} value={invite} readOnly />
        <button
          className="primary"
          onClick={() => {
            Phone.copy(invite)
            notify('Invitation copied')
          }}
        >
          <Copy />
          Copy invite
        </button>
      </>,
    ],
    hosting: ['Network hosting', hosting],
    consent: [
      'Share this phone?',
      <>
        <p>
          gnode stores an encrypted copy of Network traffic, including private
          messages. Hosting adds no decryption keys or admin rights.
        </p>
        <p>
          Members can connect directly to your phone and see its address.
          Hosting can use battery, disk and bandwidth in the background. Offline
          permissions can last up to seven days. Stop sharing anytime.
        </p>
        {primary('Enable hosting', () =>
          doIt('volunteer', { on: true }, () => P('hosting')),
        )}
        <button className="plain" onClick={() => P('hosting')}>
          Cancel
        </button>
      </>,
    ],
    people: [
      'Members · ' + people.length,
      <>
        {people.map((p) => (
          <button
            className="row"
            key={p.id}
            disabled={p.id === me}
            onClick={() => select('dm:' + [me, p.id].sort().join(','))}
          >
            <Avatar name={p.name} online={p.online} />
            <span className="grow">
              {p.name}
              {p.id === me ? ' (you)' : ''}
              <small>{p.online ? 'Online' : 'Offline'}</small>
            </span>
            {p.id !== me && <MessageSquare />}
          </button>
        ))}
      </>,
    ],
    menu: [
      'Networks',
      <>
        {networks.map((n) => (
          <button
            className={'row ' + (key === n.key ? 'chosen' : '')}
            key={n.key}
            onClick={() => select(null, n.key)}
          >
            <Network />
            <span className="grow">{n.name}</span>
            {key === n.key && <Check />}
          </button>
        ))}
        <button className="row accent" onClick={() => P('add')}>
          <Plus />
          Add a Network
        </button>
        <label>Channels</label>
        {channels.map((x) => (
          <button
            className={'row ' + (room === x.id ? 'chosen' : '')}
            key={x.id}
            onClick={() => select(x.id)}
          >
            <Hash />
            {x.name}
          </button>
        ))}
        {!!s.dms?.length && <label>Direct messages</label>}
        {s.dms?.map((id) => (
          <button className="row" key={id} onClick={() => select(id)}>
            <LockKeyhole />
            {dmTitle(id)}
          </button>
        ))}
        <button className="row" onClick={() => P('people')}>
          <Users />
          Members
        </button>
        <button className="row" onClick={() => P('hosting')}>
          <Server />
          Network hosting
        </button>
        {s.owner && connected && !s.standby && (
          <button className="row" onClick={() => doIt('invite')}>
            <Link2 />
            Invite a member
          </button>
        )}
        <div className="identity">
          <Avatar name={s.name} />
          {s.name}
        </div>
      </>,
    ],
  }
  return (
    <>
      {!key ? (
        <main className="start">
          {mark}
          <MapArt />
          <h1>Hi, {s.name}.</h1>
          <p>
            Open Invite people on your desktop, generate an invite and scan it
            here.
          </p>
          {add}
        </main>
      ) : (
        <main className="chat">
          <header>
            <button aria-label="Networks" onClick={() => P('menu')}>
              <Menu />
            </button>
            <button className="network" onClick={() => P('menu')}>
              <b>{s.network || 'Joining Network'}</b>
              <span>
                {room?.startsWith('dm:') ? <LockKeyhole /> : <Hash />}
                {title || 'Connecting'}
              </span>
            </button>
            <button aria-label="Members" onClick={() => P('people')}>
              <Users />
            </button>
          </header>
          <button
            className={'status ' + (connected ? 'online' : '')}
            onClick={() => P('hosting')}
          >
            <i />
            {status}
            <span className="grow" />
            <Server />
            Hosting
            <ChevronRight />
          </button>
          {!s.network ? (
            <div className="waiting">
              <Wifi />
              <h2>
                {s.status === 'Denied' ? 'Unable to join' : 'Finding the host'}
              </h2>
              <p>
                {s.status === 'Denied'
                  ? s.error
                  : s.internet
                    ? 'Trying direct and Internet routes. Keep the primary online. If this takes too long, ask for a link with a relay.'
                    : 'Trying direct addresses. For remote access, ask the host to enable Internet invites and send a fresh link.'}
              </p>
              <button className="secondary" onClick={() => doIt('cancel')}>
                Cancel join
              </button>
            </div>
          ) : (
            <>
              <section
                ref={scroller}
                onScroll={(e) => {
                  const n = e.target
                  pin.current =
                    n.scrollHeight - n.scrollTop - n.clientHeight < 60
                }}
              >
                {s.more && messages.length < 500 ? (
                  <button
                    className="plain"
                    onClick={() => {
                      before.current = scroller.current.scrollHeight
                      doIt('more')
                    }}
                  >
                    Earlier messages
                  </button>
                ) : (
                  <div className="intro">
                    <span className="big">
                      {room?.startsWith('dm:') ? <LockKeyhole /> : <Hash />}
                    </span>
                    <h2>{title || 'No text channel'}</h2>
                    <p>
                      {room?.startsWith('dm:')
                        ? 'Private conversation'
                        : 'Messages are encrypted for the people in this channel.'}
                    </p>
                  </div>
                )}
                {messages.map((m) => (
                  <article key={m.id}>
                    <Avatar name={who(m.author)} />
                    <div className="grow">
                      <b>{who(m.author)}</b>
                      {m.author === me && <em>You</em>}
                      <time>{m.pending ? 'Queued' : clock(m.time)}</time>
                      <div className="copy">
                        {m.text}
                        {m.edited && <time>edited</time>}
                      </div>
                      {m.file && <small>Attachment · {m.file}</small>}
                      {Object.entries(m.reactions || {}).map(
                        ([emoji, ids]) =>
                          ids.length > 0 && (
                            <em key={emoji}>
                              {emoji} {ids.length}
                            </em>
                          ),
                      )}
                      {m.failed && (
                        <button
                          className="plain danger"
                          onClick={() => doIt('retry', { uid: m.id })}
                        >
                          {m.failed} · Retry
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </section>
              {room && (
                <form onSubmit={submit}>
                  <input
                    aria-label="Message"
                    value={draft}
                    onChange={(e) =>
                      D({ ...drafts, [current]: e.target.value })
                    }
                    maxLength={8000}
                    placeholder={
                      connected ? 'Message ' + title : 'Queue a message'
                    }
                    enterKeyHint="send"
                  />
                  <button aria-label="Send" disabled={busy || !draft.trim()}>
                    <ArrowUp />
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      )}
      {panel && panels[panel] && (
        <div className="scrim" onClick={close}>
          <aside role="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="bar">
              <h2>{panels[panel][0]}</h2>
              <button aria-label="Close" onClick={close}>
                <X />
              </button>
            </div>
            {panels[panel][1]}
          </aside>
        </div>
      )}
      {toastNode}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
