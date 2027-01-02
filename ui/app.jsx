import { Status } from './status'
import TestAccounts from './test-accounts.jsx'
import { Guide } from './community'
import { Rail, moveToFolder } from './community-tools'
import { Privacy } from './insights'
import { MemberMenu, useMemberMenu } from './member-menu'
import { useWebAccess } from './web-access'
import { WebStatus } from './web-host'
import { SearchMessages } from './chat-extras'
import { roleIds as assignedRoles } from '../core/roles.cjs'
import { Activity } from './activity'
import { playTone } from './tones'
import { resolveChannel } from '../core/last-channel.cjs'
import { createRoot } from 'react-dom/client'
import { Component, useState, useEffect, useRef } from 'react'
import {
  Hash,
  Menu,
  X,
  Compass,
  Volume2,
  ChevronDown,
  Plus,
  UserPlus,
  Users,
  Search,
  Settings,
  Settings2,
  Pin,
  Lock,
  Radio,
  Network,
  MessageCircle,
  MessagesSquare,
  Bell,
  BellOff,
  Crown,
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
import { roleColor } from './roles'
import {
  InboxList,
  Connections,
  directSetup,
  sharedPaths,
  preferredPath,
  resumeDM,
  dmName,
  UnreadDMs,
} from './direct'
import { Chat } from './chat'
import './style.css'
import { UpdateBanner } from './update-banner'
import { communityPhoto } from './directory'
import { useNetworkAlerts } from './notifications'
import { useReorder, channelGroups } from './reorder'
const icons = {
  text: Hash,
  voice: Volume2,
  announcement: Megaphone,
  forum: MessagesSquare,
}
function App() {
  const [s, S] = useState(),
    [key, K] = useState(),
    [choice, R] = useState(),
    [recent, setRecent] = useState({}),
    [modal, D] = useState(),
    [toast, N] = useState(),
    [people, H] = useState(
      !window.gnode.web || !window.matchMedia('(max-width: 760px)').matches,
    ),
    [drawer, showDrawer] = useState(false),
    [search, Q] = useState(''),
    [q, F] = useState(''),
    [pins, I] = useState(false),
    [call, C] = useState(),
    [person, A] = useState('')
  useWebAccess(window.gnode.web ? null : s, api, on)
  const searchRef = useRef(),
    toastTimer = useRef(),
    view = useRef({})
  const open = (type, data) =>
      D({
        type: window.gnode.member
          ? {
              create: 'webExport',
              backup: 'webExport',
              devices: 'webExport',
              add: 'join',
            }[type] || type
          : type,
        data,
      }),
    close = () => D(null)
  const choose = (k) => {
    K(k)
    R(null)
    A('')
  }
  const peers = s?.inbox?.peers || []
  const room =
    !s?.networks.length && peers.length && !choice?.startsWith('dm:')
      ? 'inbox'
      : choice
  const peer = peers.find((p) => p.room === room)
  const net =
      s?.networks.find((n) => n.key === key) ||
      peer ||
      s?.networks[0] ||
      peers[0],
    m = net?.meta,
    me = s?.me,
    prefs = s?.prefs
  const dm = room?.startsWith('dm:'),
    channel = resolveChannel(
      m?.channels,
      room,
      recent[net?.key] || net?.lastChannel,
    )
  const inInbox = dm || room === 'inbox'
  const active = inInbox ? room : channel?.id
  useEffect(() => {
    if (
      !net ||
      !active ||
      active === 'inbox' ||
      (!dm && channel?.type === 'voice')
    )
      return
    // Remember the selection immediately, even before the next state event.
    setRecent((old) =>
      dm
        ? { ...old, dm: { key: net.key, room: active } }
        : { ...old, [net.key]: active },
    )
    api('rememberChannel', { key: net.key, room: active }).catch((e) =>
      notice(e.message),
    )
  }, [net?.key, active, channel?.type, inInbox])
  const paths = dm && s ? sharedPaths(s.inbox, room, me) : []
  const route = paths.find((p) => p.key === net?.key)
  const selectDM = (id, network) => {
    showDrawer(false)
    K(network || net?.key)
    R(id)
    A('')
  }
  const messageMember = (room) => {
    const route = preferredPath(sharedPaths(s.inbox, room, me), net.key)
    if (route) {
      selectDM(room, route.key)
      close()
    } else if (!window.gnode.web) open('friendCode')
    else notice('You need a direct friendship or a shared Network.')
  }
  const owner = m && m.owner === me,
    staff = !m?.standby && (owner || m?.members[me]?.role === 'admin')
  const ask = (op, args) => api('request', { key: net.key, op, args })
  const setup =
    dm &&
    directSetup({
      room,
      me,
      paths,
      current: route,
      social: m?.social,
      standby: m?.standby,
      prefs,
      web: window.gnode.member,
      ask,
    })
  const pref = safe((a) => api('prefs', a))
  useEffect(() => {
    document.body.classList.toggle('gnStreaming', !!prefs?.streamer)
  }, [prefs?.streamer])
  const name = dm ? dmName(s.inbox, room, me) : channel?.name
  const rings = Object.entries(m?.members || {}).filter(
    ([u, p]) =>
      u !== me &&
      p.voice?.startsWith('dm:') &&
      !prefs.blocked?.includes(u) &&
      !call,
  )
  const directRing =
    !call &&
    peers.find(
      (n) =>
        n.key !== net?.key &&
        Object.entries(n.meta.members).some(
          ([u, p]) =>
            u !== me && p.voice === n.room && !prefs.blocked?.includes(u),
        ),
    )
  const invites =
    (s?.groupInvites?.length || 0) + Number(!!s?.friendCode?.request)
  const requests = m?.social?.filter((x) => x.to === me && !x.accepted).length
  const memberMenu = useMemberMenu(net?.key + '|' + me + '|' + active)
  const canMoveCall = (id) =>
    !window.gnode.web &&
    !call &&
    !m?.standby &&
    !m?.independent &&
    m?.members?.[me]?.voice === id
  const startCall = (room, approvedPeer) => {
    if (call) throw Error('Disconnect from your current call first.')
    C({ room, key: net.key, approvedPeer, takeover: canMoveCall(room) })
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
      on('incoming', ({ key, room, tone, ping }) => {
        if (
          tone &&
          (ping ||
            room.startsWith('dm:') ||
            !document.hasFocus() ||
            room !== view.current.room ||
            key !== view.current.key)
        )
          playTone(tone)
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
    F('')
    I(false)
  }, [active, net?.key])
  useEffect(() => {
    if (prefs?.mode !== 'standard') C(null)
  }, [prefs?.mode])
  useEffect(() => {
    if (s) document.title = 'gnode'
  }, [!!s])
  const groups = channelGroups(m?.channels || [])
  const alertsMenu = useNetworkAlerts(
    prefs,
    (networkAlerts, mutedUntil) => pref({ networkAlerts, mutedUntil }),
    me,
  )
  const networkDrag = useReorder(
    'network',
    s?.networks.map((n) => n.key) || [],
    safe(async (data) => {
      if (data.target.startsWith('folder:'))
        return pref({
          folders: moveToFolder(prefs.folders || [], data.id, data.target),
        })
      K(net.key)
      await api('orderNetworks', data)
    }),
    me,
    (id, x, y) =>
      alertsMenu.open(
        s.networks.find((n) => n.key === id),
        x,
        y,
      ),
  )
  const channelDrag = useReorder(
    'channel',
    groups.flatMap(([, list]) => list.map((c) => c.id)),
    staff && net.status === 'Connected'
      ? safe((data) => ask('moveChannel', data))
      : null,
    net?.key,
  )
  if (!s) return <div className="loading">Opening gnode… {toast}</div>
  const Header = dm ? Lock : icons[channel?.type] || Hash
  const unread = s.unread || {}
  const dmCount = Object.entries(unread).reduce(
    (total, [k, n]) => total + (k.startsWith('dm:') ? n : 0),
    0,
  )
  const count = (r) => unread[net.key + r] || null
  const entries = Object.entries(m?.members || {})
  const personRow = ([id, p]) => (
    <button
      key={id}
      className="row member"
      {...memberMenu.trigger(id, () => open('person', id))}
    >
      <Avatar user={p} size={33} />
      <div className="grow">
        <strong style={{ color: roleColor(m.roles, p) }}>
          {p.nickname || p.name}
        </strong>
        <Status person={p} as="small" />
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
      {alertsMenu.popup}
      <div className="windowTitle" aria-hidden="true">
        <img src="icon.png" alt="" draggable={false} />
        gnode
      </div>
      <WebStatus open={open} me={me} mode={prefs.mode} />
      {me &&
        !window.gnode.web &&
        prefs.mode === 'standard' &&
        prefs.internet !== false &&
        prefs.checkUpdates !== false && (
          <UpdateBanner
            key={me}
            request={api}
            notify={notice}
            calling={!!call}
          />
        )}
      {!net ? (
        <Welcome
          profile={s.profile}
          create={safe(async (a) => S(await api('identity', a)))}
          open={open}
          add={open}
          settings={() => open('settings')}
        />
      ) : (
        <main className="workspace" data-open={drawer}>
          {window.gnode.web && (
            <>
              <button
                className="webToggle"
                aria-label={drawer ? 'Close Networks' : 'Open Networks'}
                onClick={() => {
                  H(false)
                  showDrawer(!drawer)
                }}
              >
                {drawer ? <X /> : <Menu />}
              </button>
              {drawer && (
                <button
                  aria-label="Back to chat"
                  className="webMask"
                  onClick={() => showDrawer(false)}
                />
              )}
            </>
          )}
          <nav aria-label="Networks">
            <button
              className="dmBubble"
              title="Direct messages"
              aria-label="Direct messages"
              aria-pressed={!!inInbox}
              onClick={() => {
                if (inInbox) return
                const last = resumeDM(s.inbox, me, recent.dm || s.lastDM)
                if (last) selectDM(last.room, last.key)
                else R('inbox')
              }}
            >
              <MessageCircle />
              {!!(dmCount + invites) && <b>{dmCount + invites}</b>}
            </button>
            <Activity
              state={s}
              call={call}
              room={active}
              save={pref}
              visit={(r) => {
                if (r.room?.startsWith('dm:')) selectDM(r.room, r.key)
                else {
                  K(r.key)
                  R(r.kind === 'Event' ? null : r.room)
                  if (r.kind === 'Friend request') open('friends')
                }
              }}
              accept={(r) => {
                selectDM(r.room, r.key)
                C({ key: r.key, room: r.room })
              }}
            />
            {!inInbox && (
              <UnreadDMs
                inbox={s.inbox}
                me={me}
                unread={unread}
                open={selectDM}
              />
            )}
            <div className="rule" />
            <Rail
              list={s.networks}
              folders={prefs.folders}
              save={(folders) => pref({ folders })}
              unread={unread}
            >
              {(n) => (
                <button
                  className={
                    'network ' + (!inInbox && n === net ? 'current' : '')
                  }
                  key={n.key}
                  {...networkDrag(n.key)}
                  {...alertsMenu.trigger(n)}
                  title={n.meta?.name || n.label || n.key}
                  aria-label={n.meta?.name || n.label || n.key}
                  onClick={() => choose(n.key)}
                >
                  <NetworkIcon
                    name={n.meta?.name || n.label}
                    photo={
                      n.meta?.photo ||
                      (!n.meta && n.community ? communityPhoto : null)
                    }
                    size={46}
                  />
                  {Object.keys(unread).some(
                    (k) => k.startsWith(n.key) && unread[k],
                  ) && <i />}
                </button>
              )}
            </Rail>
            <Icon icon={Plus} label="Add Network" onClick={() => open('add')} />
            <Icon
              icon={Compass}
              label="Discover public Networks"
              onClick={() => open('directory')}
            />
          </nav>
          <aside className="side">
            {inInbox ? (
              <>
                <div className="networkTitle">
                  <strong>Direct messages</strong>
                </div>
                <div className="sideBody">
                  <InboxList
                    inbox={s.inbox}
                    me={me}
                    active={dm ? room : null}
                    open={selectDM}
                    start={() => open('dm')}
                    tools={!window.gnode.web && open}
                    invites={invites}
                    unread={unread}
                  />
                </div>
              </>
            ) : (
              <>
                <button
                  className="networkTitle"
                  onClick={() => open(m ? 'network' : 'settings')}
                >
                  {m?.photo && (
                    <NetworkIcon photo={m.photo} name={m.name} size={30} />
                  )}
                  <strong className="grow" style={{ textAlign: 'left' }}>
                    {m?.name || net.label || 'Network'}
                  </strong>
                  <ChevronDown size={18} />
                </button>
                <div className="sideBody">
                  <button
                    className="status"
                    title="Network hosting"
                    aria-label="Network hosting"
                    onClick={() =>
                      open(
                        window.gnode.member
                          ? 'webConnection'
                          : m
                            ? 'hosting'
                            : 'settings',
                      )
                    }
                  >
                    <i className={'dot ' + net.status} />
                    {net.status === 'Connected' && m?.provisional
                      ? 'Provisional'
                      : net.status}{' '}
                    {net.status === 'Connected' &&
                      (net.local || (m?.standby === me && !window.gnode.member)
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
                    <button
                      className="row invite"
                      onClick={() => open('invite')}
                    >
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
                      {groups.map(([cat, group]) => (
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
                                      cat === 'Voice channels'
                                        ? 'voice'
                                        : 'text',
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
                          {group.map((c) => {
                            const IconC = c.private ? Lock : icons[c.type]
                            return (
                              <div key={c.id}>
                                <div
                                  {...channelDrag(c.id)}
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
                                      showDrawer(false)
                                      R(c.id)
                                      if (c.type === 'voice' && !call)
                                        startCall(c.id)
                                    })}
                                  >
                                    <IconC />
                                    <span>
                                      {canMoveCall(c.id)
                                        ? 'Move call here · '
                                        : ''}
                                      {c.name}
                                    </span>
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
                    </>
                  )}
                </div>
              </>
            )}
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
                  <small>
                    <Status
                      person={{ ...s.profile, game: s.gameActivity?.title }}
                      fallback={s.profile.presence}
                    />
                  </small>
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
            {m && room !== 'inbox' && (
              <header>
                <Header />
                <Privacy net={net} />
                <strong>{name}</strong>
                <span className="topic">
                  {dm ? 'Private conversation' : channel?.topic}
                </span>
                <Icon
                  label="Mute notifications"
                  icon={
                    prefs.muted?.includes(active) ||
                    prefs.mutedUntil?.[active] > Date.now()
                      ? BellOff
                      : Bell
                  }
                  onClick={() =>
                    pref({
                      muted:
                        prefs.mutedUntil?.[active] > Date.now()
                          ? (prefs.muted || []).filter((i) => i !== active)
                          : toggle(prefs.muted, active),
                      mutedUntil: { ...prefs.mutedUntil, [active]: 0 },
                    })
                  }
                />
                <Icon
                  icon={Pin}
                  label="Pinned messages"
                  active={pins}
                  onClick={() => I(!pins)}
                />
                {!dm && (
                  <Icon
                    icon={Users}
                    label="Members"
                    active={people}
                    onClick={() => H(!people)}
                  />
                )}
                {!dm && (
                  <SearchMessages
                    run={(q) => api('searchNetwork', { key: net.key, q })}
                  />
                )}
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
            {channel && !inInbox && m?.community && (
              <Guide
                key={net.key}
                roles={m.roles}
                cfg={m.community}
                person={m.members[me]}
                go={R}
                accept={(args) => ask('guide', args)}
                disabled={!!m.standby || net.status !== 'Connected'}
              />
            )}
            {dm && (
              <Connections
                key={active}
                room={active}
                names={name}
                trust={!window.gnode.web && ((args) => api('trustPeer', args))}
                paths={paths}
                active={net.key}
                change={(k) => selectDM(room, k)}
                learn={() => open('dmGuide')}
                setup={setup}
                leave={
                  !window.gnode.web &&
                  !call &&
                  safe(async (tag) => {
                    await api('directGroup', { action: 'leave', tag })
                    R('inbox')
                  })
                }
              />
            )}
            {directRing && (
              <button
                className="joinCall"
                onClick={() => {
                  selectDM(directRing.room, directRing.key)
                  C({ key: directRing.key, room: directRing.room })
                }}
              >
                <Phone size={16} />
                Join direct call · {dmName(s.inbox, directRing.room, me)}
              </button>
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
                move={(room) =>
                  C(room ? { room, key: call.key, moved: true } : null)
                }
                key={call.key + call.room}
                call={call}
                net={
                  s.networks.find((n) => n.key === call.key) ||
                  peers.find((n) => n.key === call.key)
                }
                me={me}
                prefs={prefs}
                exit={() => C(null)}
              />
            )}
            {room !== 'inbox' && net.status !== 'Connected' && (
              <div className="offline">
                {net.error || net.status}
                {net.status === 'Denied' && (
                  <button onClick={() => open('join')}>
                    Try another invite
                  </button>
                )}
              </div>
            )}
            {room === 'inbox' ? (
              <div className="loading">
                <MessageCircle size={42} />
                <h2>Direct messages</h2>
                <p>Choose a conversation, add a friend or start a group DM.</p>
                <button className="primary" onClick={() => open('dm')}>
                  Start a conversation
                </button>
              </div>
            ) : !m ? (
              <div className="loading">
                <Network />
                <h2>{net.status}</h2>
                {window.gnode.member && (
                  <button className="primary" onClick={() => open('join')}>
                    Join another Network
                  </button>
                )}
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
                  {(dm
                    ? !!route?.online && (!route.independent || route.callReady)
                    : channel?.type === 'voice') &&
                    !call && (
                      <button
                        className="joinCall"
                        onClick={safe(() => startCall(active))}
                      >
                        <Phone size={16} />
                        {canMoveCall(active)
                          ? 'Move call here'
                          : dm
                            ? 'Start or join call'
                            : 'Join voice'}
                      </button>
                    )}
                  <Chat
                    go={R}
                    key={dm ? active : net.key + active}
                    dmWritable={!!route?.writable}
                    {...{
                      s,
                      net,
                      room: active,
                      name,
                      staff,
                      open,
                      ask,
                      dm,
                      memberMenu,
                      filters: { pins, q },
                    }}
                  />
                </div>
                {!dm && people && (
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
                    {[
                      ...Object.keys(m.roles || {})
                        .filter((k) => m.roles[k].rank)
                        .sort((a, b) => m.roles[a].rank - m.roles[b].rank),
                      'Online',
                      'Offline',
                    ].map((group) => {
                      const list = entries.filter(
                        ([, p]) =>
                          (p.presence === 'offline'
                            ? 'Offline'
                            : assignedRoles(p)
                                .filter((k) => m.roles?.[k]?.rank)
                                .sort(
                                  (a, b) => m.roles[a].rank - m.roles[b].rank,
                                )[0] || 'Online') === group &&
                          (p.name + ' ' + (p.nickname || ''))
                            .toLowerCase()
                            .includes(person.toLowerCase()),
                      )
                      return list.length ? (
                        <div key={group}>
                          <div className="group">
                            {m.roles?.[group]
                              ? (m.roles[group].icon || '') +
                                ' ' +
                                m.roles[group].name
                              : group}{' '}
                            — {list.length}
                          </div>
                          {list.map(personRow)}
                        </div>
                      ) : null
                    })}
                    <TestAccounts names={m.testAccounts} filter={person} />
                  </aside>
                )}
              </div>
            )}
          </section>
        </main>
      )}
      {memberMenu.at && m?.members[memberMenu.at.id] && (
        <MemberMenu
          menu={memberMenu}
          me={me}
          person={m.members[memberMenu.at.id]}
          owner={m.owner}
          admin={staff}
          standby={m.standby}
          social={m.social}
          directFriends={
            !window.gnode.member &&
            prefs.directFriends !== false &&
            prefs.internet !== false &&
            prefs.mode === 'standard'
          }
          connected={
            !m.group && (net.status === 'Connected' || !!m.independent)
          }
          profile={(id) => open('person', id)}
          message={messageMember}
          request={ask}
          notify={notice}
        />
      )}
      {modal && (
        <Dialogs
          key={modal.type}
          dmGuide={dm && { setup, name, room }}
          calling={!!call}
          {...{
            modal,
            close,
            open,
            s,
            net,
            choose,
            selectDM,
            messageMember,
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
