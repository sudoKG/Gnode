import { createRoot } from 'react-dom/client'
import { Component, useState, useEffect, useRef } from 'react'
import {
  Hash,
  Volume2,
  ChevronDown,
  Plus,
  UserPlus,
  Users,
  Search,
  Settings,
  Settings2,
  Pin,
  Bookmark,
  Lock,
  Radio,
  Network,
  MessageCircle,
  MessagesSquare,
  Bell,
  BellOff,
  Crown,
  Star,
  Phone,
  Globe,
  ShieldCheck,
  TriangleAlert,
  Trash2,
  Megaphone,
  ArrowRight,
} from 'lucide-react'
import { api, on, Icon, Avatar, Welcome, safe, notice } from './shared'
import { Dialogs, toggle } from './dialogs'
import { Call } from './call'
import { NetworkIcon } from './photo'
import { Chat } from './chat'
import './style.css'
const icons = {
  text: Hash,
  voice: Volume2,
  announcement: Megaphone,
  forum: MessagesSquare,
}
function App() {
  const [s, S] = useState(),
    [key, K] = useState(),
    [room, R] = useState(),
    [modal, D] = useState(),
    [toast, N] = useState(),
    [people, H] = useState(true),
    [search, Q] = useState(''),
    [q, F] = useState(''),
    [pins, I] = useState(false),
    [saved, B] = useState(false),
    [call, C] = useState(),
    [dms, M] = useState([]),
    [unread, U] = useState({}),
    [person, A] = useState('')
  const searchRef = useRef(),
    toastTimer = useRef(),
    view = useRef({})
  const open = (type, data) => D({ type, data }),
    close = () => D(null)
  const choose = (k) => {
    K(k)
    R(null)
    M([])
    A('')
  }
  const net = s?.networks.find((n) => n.key === key) || s?.networks[0],
    m = net?.meta,
    me = s?.me,
    prefs = s?.prefs
  const dm = room?.startsWith('dm:'),
    channel = m?.channels.find((c) => c.id === room) || m?.channels[0]
  const active = dm ? room : channel?.id
  const owner = m && m.owner === me,
    staff = !m?.standby && (owner || m?.members[me]?.role === 'admin')
  const ask = (op, args) => api('request', { key: net.key, op, args })
  const pref = safe((a) => api('prefs', a))
  const title = (r) =>
    r
      .slice(3)
      .split(',')
      .filter((id) => id !== me)
      .map((id) => m.members[id]?.name || 'Former member')
      .join(', ')
  const name = dm ? title(room) : channel?.name
  const rings = Object.entries(m?.members || {}).filter(
    ([u, p]) =>
      u !== me &&
      p.voice?.startsWith('dm:') &&
      !prefs.blocked?.includes(u) &&
      !call,
  )
  const requests = m?.social?.filter((x) => x.to === me && !x.accepted).length
  const favorites = (prefs?.favorites || []).filter((r) =>
    r.startsWith('dm:') ? dms.includes(r) : m?.channels.some((c) => c.id === r),
  )
  const startCall = (room) => {
    if (call) throw Error('Disconnect from your current call first.')
    C({ room, key: net.key })
  }
  view.current = { key: net?.key, room: active }
  useEffect(() => {
    const show = (e) => {
      N(e.detail)
      clearTimeout(toastTimer.current)
      toastTimer.current = setTimeout(() => N(null), 4800)
    }
    window.addEventListener('notice', show)
    const cleanup = [
      on('state', S),
      on('warning', ({ data }) => notice(data)),
      on('jump', ({ key, room }) => {
        K(key)
        R(room)
      }),
      on('incoming', ({ key, room }) => {
        if (key !== view.current.key || room !== view.current.room)
          U((v) => ({ ...v, [key + room]: (v[key + room] || 0) + 1 }))
      }),
    ]
    api('state')
      .then(S)
      .catch((e) => notice(e.message))
    const keys = (e) => {
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (e.ctrlKey && e.key === ',' && view.current.key) open('settings')
    }
    window.addEventListener('keydown', keys)
    return () => {
      cleanup.forEach((x) => x())
      window.removeEventListener('keydown', keys)
      window.removeEventListener('notice', show)
    }
  }, [])
  useEffect(() => {
    if (me && s.deepLink) {
      open('join', s.deepLink)
      api('consume')
    }
  }, [me, s?.deepLink])
  useEffect(() => {
    if (net) api('dms', { key: net.key }).then(M)
  }, [net?.key, s?.version])
  useEffect(() => {
    F('')
    B(false)
    I(false)
    if (net) U((v) => ({ ...v, [net.key + active]: 0 }))
  }, [active, net?.key])
  useEffect(() => {
    if (prefs?.mode !== 'standard') C(null)
  }, [prefs?.mode])
  useEffect(() => {
    if (s) document.title = 'gnode'
  }, [!!s])
  if (!s) return <div className="loading">Opening gnode… {toast}</div>
  const Header = dm ? Lock : icons[channel?.type] || Hash
  const count = (r) => unread[net.key + r] || null
  const entries = Object.entries(m?.members || {}).sort(
    ([u], [v]) =>
      Number(prefs.friends?.includes(v) || 0) -
      Number(prefs.friends?.includes(u) || 0),
  )
  const personRow = ([id, p]) => (
    <button key={id} className="row member" onClick={() => open('person', id)}>
      <Avatar user={p} size={33} />
      <div className="grow">
        <strong style={{ color: m.roles?.[p.role]?.color }}>{p.name}</strong>
        {p.status && <small>{p.status}</small>}
      </div>
      {m.owner === id && <Crown size={15} />}
    </button>
  )
  return (
    <div
      className={
        'shell ' +
        (prefs.theme || 'dark') +
        ' ' +
        (prefs.accent || 'cyan') +
        (prefs.compact ? ' compact' : '') +
        (prefs.reduced ? ' reduced' : '')
      }
      style={{ '--text': (prefs.size || 15) + 'px' }}
    >
      {!net ? (
        <Welcome
          profile={s.profile}
          create={safe(async (a) => S(await api('identity', a)))}
          open={open}
          add={open}
          settings={() => open('settings')}
        />
      ) : (
        <main className="workspace">
          <nav aria-label="Networks">
            <button
              className="home"
              title="Network connections"
              onClick={() => open('settings')}
            >
              <img src="mark.svg" alt="gnode" />
            </button>
            <div className="rule" />
            {s.networks.map((n) => (
              <button
                className={'network ' + (n === net ? 'current' : '')}
                key={n.key}
                title={n.meta?.name || n.key}
                aria-label={n.meta?.name || n.key}
                onClick={() => choose(n.key)}
              >
                {n.meta?.photo ? (
                  <NetworkIcon
                    photo={n.meta.photo}
                    name={n.meta.name}
                    size={46}
                  />
                ) : (
                  n.meta?.name.slice(0, 2).toUpperCase() || '…'
                )}
                {Object.keys(unread).some(
                  (k) => k.startsWith(n.key) && unread[k],
                ) && <i />}
              </button>
            ))}
            <Icon icon={Plus} label="Add Network" onClick={() => open('add')} />
          </nav>
          <aside className="side">
            <button
              className="networkTitle"
              onClick={() => open(m ? 'network' : 'settings')}
            >
              {m?.photo && (
                <NetworkIcon photo={m.photo} name={m.name} size={30} />
              )}
              <strong className="grow" style={{ textAlign: 'left' }}>
                {m?.name || 'Network'}
              </strong>
              <ChevronDown size={18} />
            </button>
            <div className="sideBody">
              <button
                className="status"
                title="Network hosting"
                aria-label="Network hosting"
                onClick={() => open(m ? 'hosting' : 'settings')}
              >
                <i className={'dot ' + net.status} />
                {net.status}{' '}
                {net.status === 'Connected' &&
                  (net.local || m?.standby === me
                    ? '· Hosting here'
                    : m?.standby
                      ? '· Member host'
                      : net.pool?.ready
                        ? '· Standby ready'
                        : net.via
                          ? '· ' + net.via
                          : '')}
              </button>
              {staff && (
                <button className="row invite" onClick={() => open('invite')}>
                  <UserPlus />
                  Invite people
                </button>
              )}
              {m && (
                <>
                  <button className="row" onClick={() => open('friends')}>
                    <Users />
                    Friends {requests > 0 && <b>{requests}</b>}
                  </button>
                  {favorites.length > 0 && (
                    <>
                      <div className="group">Favorites</div>
                      {favorites.map((r) => (
                        <button key={r} className="row" onClick={() => R(r)}>
                          <Bookmark />
                          {r.startsWith('dm:')
                            ? title(r)
                            : m.channels.find((c) => c.id === r).name}
                        </button>
                      ))}
                    </>
                  )}
                  {[
                    ...new Set(
                      m.channels.map(
                        (c) =>
                          c.category ||
                          (c.type === 'voice'
                            ? 'Voice channels'
                            : 'Text channels'),
                      ),
                    ),
                  ].map((cat) => (
                    <section key={cat}>
                      <div className="group">
                        {cat}
                        {staff && (
                          <Icon
                            label={'Add channel to ' + cat}
                            icon={Plus}
                            onClick={() =>
                              open('channel', {
                                type:
                                  cat === 'Voice channels' ? 'voice' : 'text',
                                category: [
                                  'Voice channels',
                                  'Text channels',
                                ].includes(cat)
                                  ? ''
                                  : cat,
                              })
                            }
                          />
                        )}
                      </div>
                      {m.channels
                        .filter(
                          (c) =>
                            (c.category ||
                              (c.type === 'voice'
                                ? 'Voice channels'
                                : 'Text channels')) === cat,
                        )
                        .map((c) => {
                          const IconC = c.private ? Lock : icons[c.type]
                          return (
                            <div key={c.id}>
                              <div
                                className={
                                  'row channel ' +
                                  (c.id === active ? 'selected' : '')
                                }
                                onContextMenu={(e) => {
                                  if (staff) {
                                    e.preventDefault()
                                    open('channel', c)
                                  }
                                }}
                              >
                                <button
                                  className="room"
                                  onClick={safe(() => {
                                    R(c.id)
                                    if (c.type === 'voice' && !call)
                                      startCall(c.id)
                                  })}
                                >
                                  <IconC />
                                  <span>{c.name}</span>
                                  {count(c.id) && <b>{count(c.id)}</b>}
                                </button>
                                {staff && (
                                  <Icon
                                    icon={Settings2}
                                    label={'Edit ' + c.name}
                                    onClick={() => open('channel', c)}
                                  />
                                )}
                              </div>
                              {entries
                                .filter(([, p]) => p.voice === c.id)
                                .map(personRow)}
                            </div>
                          )
                        })}
                    </section>
                  ))}
                  <div className="group">
                    Direct messages
                    <Icon
                      icon={Plus}
                      label="New conversation"
                      onClick={() =>
                        entries.length > 1
                          ? open('dm')
                          : notice(
                              'Invite another member to start a conversation.',
                            )
                      }
                    />
                  </div>
                  {[...new Set([...(dm ? [room] : []), ...dms])].map((r) => (
                    <button
                      key={r}
                      className={'row ' + (r === active ? 'selected' : '')}
                      onClick={() => R(r)}
                    >
                      <MessageCircle />
                      {title(r)}
                      {count(r) && <b>{count(r)}</b>}
                    </button>
                  ))}
                  {!dm && !dms.length && (
                    <p className="hint">Select a member to chat privately.</p>
                  )}
                </>
              )}
            </div>
            <div className="user">
              <button className="line grow" onClick={() => open('settings')}>
                <Avatar
                  user={{
                    ...s.profile,
                    presence:
                      s.profile.presence === 'invisible'
                        ? 'offline'
                        : s.profile.presence,
                  }}
                />
                <div className="grow">
                  <strong>{s.profile.name}</strong>
                  <small>{s.profile.status || s.profile.presence}</small>
                </div>
              </button>
              <Icon
                icon={Settings}
                label="Settings"
                onClick={() => open('settings')}
              />
            </div>
          </aside>
          <section className="center">
            {m && (
              <header>
                <Header />
                <strong>{name}</strong>
                <span className="topic">
                  {dm ? 'Private conversation' : channel?.topic}
                </span>
                <Icon
                  label="Favorite conversation"
                  icon={Star}
                  active={prefs.favorites?.includes(active)}
                  onClick={() =>
                    pref({ favorites: toggle(prefs.favorites, active) })
                  }
                />
                <Icon
                  label="Mute notifications"
                  icon={prefs.muted?.includes(active) ? BellOff : Bell}
                  onClick={() => pref({ muted: toggle(prefs.muted, active) })}
                />
                <Icon
                  icon={Pin}
                  label="Pinned messages"
                  active={pins}
                  onClick={() => {
                    I(!pins)
                    B(false)
                  }}
                />
                <Icon
                  icon={Bookmark}
                  label="Bookmarks"
                  active={saved}
                  onClick={() => {
                    B(!saved)
                    I(false)
                  }}
                />
                <Icon
                  icon={Users}
                  label="Members"
                  active={people}
                  onClick={() => H(!people)}
                />
                <div className="search">
                  <Search />
                  <input
                    ref={searchRef}
                    type="search"
                    placeholder="Search"
                    aria-label="Search messages"
                    value={q}
                    onChange={(e) => F(e.target.value)}
                  />
                </div>
              </header>
            )}
            {rings.length > 0 && (
              <button
                className="joinCall"
                onClick={safe(() => {
                  R(rings[0][1].voice)
                  startCall(rings[0][1].voice)
                })}
              >
                <Phone size={16} />
                Join {rings[0][1].name}’s call
              </button>
            )}
            {call && (
              <Call
                key={call.key + call.room}
                call={call}
                net={s.networks.find((n) => n.key === call.key)}
                me={me}
                prefs={prefs}
                exit={() => C(null)}
              />
            )}
            {net.status !== 'Connected' && (
              <div className="offline">
                {net.error || net.status}
                {net.status === 'Denied' && (
                  <button onClick={() => open('join')}>
                    Try another invite
                  </button>
                )}
              </div>
            )}
            {!m ? (
              <div className="loading">
                <Network />
                <h2>{net.status}</h2>
                <p>{net.error || 'Checking the Network identity…'}</p>
                <button
                  className="secondary"
                  onClick={() => api('forget', { key: net.key })}
                >
                  Remove Network
                </button>
              </div>
            ) : (
              <div className="body">
                <div className="conversation">
                  {(dm || channel?.type === 'voice') && !call && (
                    <button
                      className="joinCall"
                      onClick={safe(() => startCall(active))}
                    >
                      <Phone size={16} />
                      {dm ? 'Start or join call' : 'Join voice'}
                    </button>
                  )}
                  <Chat
                    key={net.key + active}
                    {...{
                      s,
                      net,
                      room: active,
                      name,
                      staff,
                      open,
                      pref,
                      ask,
                      dm,
                      filters: { pins, saved, q },
                    }}
                  />
                </div>
                {people && (
                  <aside className="members">
                    <div className="search">
                      <Search />
                      <input
                        aria-label="Find members"
                        placeholder="Find members"
                        value={person}
                        onChange={(e) => A(e.target.value)}
                      />
                    </div>
                    {['Online', 'Offline'].map((group) => {
                      const list = entries.filter(
                        ([, p]) =>
                          (p.presence === 'offline') ===
                            (group === 'Offline') &&
                          p.name.toLowerCase().includes(person.toLowerCase()),
                      )
                      return list.length ? (
                        <div key={group}>
                          <div className="group">
                            {group} — {list.length}
                          </div>
                          {list.map(personRow)}
                        </div>
                      ) : null
                    })}
                  </aside>
                )}
              </div>
            )}
          </section>
        </main>
      )}
      {modal && (
        <Dialogs
          key={modal.type}
          {...{
            modal,
            close,
            open,
            s,
            net,
            choose,
            setRoom: R,
            ask,
            pref,
            startCall,
          }}
        />
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </div>
  )
}
class WindowBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    document.title = 'gnode · Window error'
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="loading" role="alert">
        <h2>gnode couldn’t display this window</h2>
        <button className="primary" onClick={() => api('reload')}>
          Reload window
        </button>
      </main>
    )
  }
}
createRoot(document.getElementById('root')).render(
  <WindowBoundary>
    <App />
  </WindowBoundary>,
)
