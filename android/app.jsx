import { Status } from '../ui/status'
import { Resilience } from '../ui/resilience'
import TestAccounts from '../ui/test-accounts.jsx'
import { playTone } from '../ui/tones'
import { useWebAccess } from '../ui/web-access'
import { JoinNotice } from '../ui/join-notice'
import { useHistory } from '../ui/use-history'
import { mentioned, roleIds } from '../core/roles.cjs'
import { EmojiPicker, insertEmoji, ReactionIcon } from '../ui/emoji'
import { Rich } from '../ui/rich'
import { MentionInput } from '../ui/mentions'
import { messageBody } from '../ui/mention-draft.cjs'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Compass,
  GripVertical,
  ArrowRight,
  ScanLine,
  Link2,
  Plus,
  BarChart3,
  Smile,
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
  Phone as PhoneIcon,
  Video,
  Volume2,
  Mic,
  Settings,
  Camera,
  Ellipsis,
  Pencil,
  Reply,
  Trash2,
} from 'lucide-react'
import { Avatar, SettingsScreen, presenceNames, defaults } from './settings'
import { NetworkIcon, PhotoPicker } from '../ui/photo'
import { ChannelWelcome } from '../ui/channel-welcome'
import { MemberRoles, grants, roleColor } from '../ui/roles'
import { RoleEditor } from '../ui/role-settings'
import {
  InboxList,
  MessageStatus,
  Connections,
  StayConnected,
  directSetup,
  NewConversation,
  sharedPaths,
  preferredPath,
  resumeDM,
  dmName,
} from '../ui/direct'
import { Call } from '../ui/call'
import { FriendTools, GroupTools } from '../ui/peer-tools'
import { Scan } from './scan'
import { Recovery } from '../ui/recovery'
import { Devices } from '../ui/devices'
import { UnreadDMs } from '../ui/direct'
import { inviteInfo, nativeInvite } from '../ui/invite-info'
import { InviteLimits, InviteSummary, inviteLimits } from '../ui/invite-limits'
import './style.css'
import './navigation.css'
import { InlineEdit } from '../ui/inline-edit'
import { PollCreator, PollResults } from '../ui/polls'
import { GifPicker, GifImage, GifButton } from '../ui/gifs'
import { UpdateBanner } from '../ui/update-banner'
import { Directory, communityPhoto } from '../ui/directory'
import { Guide, Banner, ProfileDetails } from '../ui/community'
import {
  Rail,
  moveToFolder,
  VerifyIdentity,
  ReportButton,
} from '../ui/community-tools'
import { Privacy } from '../ui/insights'
import { MeshPanel, MeshPolicy } from '../ui/mesh'
import {
  FormatButton,
  ComposeTools,
  MessageExtras,
  useExtras,
  SearchMessages,
} from '../ui/chat-extras'
import { Activity } from '../ui/activity'
import { NetworkSettings } from '../ui/network-settings'
import { MemberMenu, useMemberMenu } from '../ui/member-menu'
import { useNetworkAlerts } from '../ui/notifications'
import { useReorder, channelGroups } from '../ui/reorder'
const waiting = new Map()
let seq = 0
function ask(op, data = {}) {
  const rid = ++seq
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ ...data, op, rid })
    if (
      payload.length >
      ((op === 'manage' && data.action === 'expression') ||
      op === 'transferPart' ||
      op === 'syncDevice'
        ? 400000
        : 65536)
    )
      return reject(Error('Request too large'))
    waiting.set(rid, { resolve, reject })
    Phone.send(payload)
  })
}
function browserMember(op, args) {
  if (args.action !== 'data' || args.value.length <= 10000)
    return ask(op, { args })
  // Keep the ordered bridge writes synchronous so frames never interleave.
  const writes = []
  for (let i = 0; i < args.value.length; i += 10000)
    writes.push(
      ask(op, {
        args: {
          ...args,
          value: args.value.slice(i, i + 10000),
          more: i + 10000 < args.value.length,
        },
      }),
    )
  return Promise.all(writes)
}
function VoiceMessage({ network, room, id }) {
  const player = useRef()
  const [audio, setAudio] = useState()
  useEffect(() => {
    let active = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      ask('readAudio', { key: network, room, uid: id })
        .catch(() => null)
        .then((src) => {
          if (active) setAudio(src || null)
        })
    })
    observer.observe(player.current)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [network, room, id])
  return audio === null ? (
    <small>Voice message unavailable</small>
  ) : (
    <audio
      controls
      ref={player}
      preload="metadata"
      aria-label="Voice message"
      src={audio}
      onError={() => setAudio(null)}
    />
  )
}

const mobile = {
  calling: (active) => Phone.calling(active),
  api(op, data) {
    if (op === 'request' && ['watch', 'studio'].includes(data.op))
      return ask(data.op, { key: data.key, args: data.args })
    if (op === 'request' && data.op === 'voice')
      return ask('voice', {
        key: data.key,
        room: data.args.room,
        takeover: data.args.takeover,
      })
    if (op === 'signal' || op === 'media') return ask(op, data)
    return Promise.reject(Error('Unsupported call operation'))
  },
  on(type, receive) {
    const handler = (e) => receive(e.detail)
    window.addEventListener(type, handler)
    return () => window.removeEventListener(type, handler)
  },
}
const mark = (
  <div className="brand">
    <img src="mark.svg" />
    gnode
  </div>
)
const clock = (n) =>
  new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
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
    [gif, setGif] = useState(null),
    [call, setCall] = useState(null),
    [target, setTarget] = useState(''),
    [media, setMedia] = useState({
      mode: 'standard',
      ice: '',
      turnUser: '',
      turnPass: '',
    }),
    [name, N] = useState(''),
    [link, L] = useState(''),
    [allow, allowInternet] = useState(true),
    [community, setCommunity] = useState(true),
    [remote, setRemote] = useState(false),
    [bridge, setBridge] = useState(''),
    [network, T] = useState(''),
    [photo, changePhoto] = useState(''),
    [preparing, prepare] = useState(false),
    [storage, setStorage] = useState(),
    [member, setMember] = useState(''),
    [invite, I] = useState(''),
    [limits, setLimits] = useState({ days: '1', uses: '1' }),
    [drafts, D] = useState({}),
    [messageId, setMessageId] = useState(''),
    [editing, setEditing] = useState(null),
    [reply, setReply] = useState(null),
    [busy, B] = useState(false),
    [note, A] = useState(''),
    [fatal, F] = useState('')
  const memberMenu = useMemberMenu(s.key + '|' + s.me + '|' + panel)
  useWebAccess(s, browserMember, mobile.on)
  const toast = useRef()
  const swipe = useRef(null)
  const roleBack = useRef(null)
  const composer = useRef()
  const prefs = { ...defaults, ...s.prefs }
  const settingsPage = panel && /^[A-Z]/.test(panel)
  const drawer =
    panel === 'menu' || panel === 'inbox'
      ? 'left'
      : panel === 'people'
        ? 'right'
        : ''
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = prefs.theme
    root.dataset.accent = prefs.accent
    root.classList.toggle('compact', prefs.compact)
    root.classList.toggle('reduced', prefs.reduced)
    root.style.setProperty('--message-size', prefs.size + 'px')
  }, [prefs.theme, prefs.accent, prefs.compact, prefs.reduced, prefs.size])
  useEffect(() => {
    setMedia({
      mode: 'standard',
      ice: prefs.ice,
      turnUser: prefs.turnUser,
      turnPass: prefs.turnPass,
    })
  }, [prefs.ice, prefs.turnUser, prefs.turnPass])
  function notify(msg) {
    A(msg)
    clearTimeout(toast.current)
    toast.current = setTimeout(() => A(''), 4600)
  }
  const close = () => P('')
  function join(link) {
    allowInternet(prefs.discovery)
    L(link)
    P('join')
  }
  useEffect(() => {
    window.receive = (d) => {
      for (const type of ['memberData', 'memberClosed'])
        if (d[type])
          return window.dispatchEvent(
            new CustomEvent(type, { detail: d[type] }),
          )
      if (d.switched) return restartView()
      if (d.endCall || d.fatal) setCall(null)
      if (d.syncedDrafts) D((old) => ({ ...old, ...d.syncedDrafts }))
      if (d.activity)
        window.dispatchEvent(
          new CustomEvent('activity', { detail: d.activity }),
        )
      if (d.voiceSwitch)
        window.dispatchEvent(
          new CustomEvent('voiceSwitch', { detail: d.voiceSwitch }),
        )
      if (d.signal)
        window.dispatchEvent(new CustomEvent('signal', { detail: d.signal }))
      if (d.state) {
        setCall((prev) =>
          prev &&
          [...d.state.networks, ...(d.state.inbox?.peers || [])].some(
            (n) => n.key === prev.key,
          )
            ? prev
            : null,
        )
        S(d.state)
      }
      if (d.tone && (d.foreground !== false || document.hidden))
        playTone(d.tone)
      if (d.storage) setStorage(d.storage)
      if (d.link) {
        L(d.link)
        P('join')
      }
      if (d.invite) {
        I(d.invite)
        P('invite')
      }
      if (d.fatal) F(d.fatal)
      if (d.updateProgress !== undefined)
        window.dispatchEvent(
          new CustomEvent('updateProgress', { detail: d.updateProgress }),
        )
      if (d.notice) notify(d.notice)
      const id = d.ok || d.failed
      if (id) {
        const promise = waiting.get(id)
        waiting.delete(id)
        if (d.failed) promise?.reject(Error(d.notice))
        else promise?.resolve(d.result)
      }
    }
    Phone.send('{"op":"refresh"}')
    return mobile.on('notice', notify)
  }, [])
  useEffect(() => {
    if (s.me && prefs.alerts !== false) Phone.notifications()
  }, [s.me, prefs.alerts])
  useEffect(() => {
    if (panel === 'join') allowInternet(prefs.discovery)
  }, [panel, prefs.discovery])
  window.goBack = () => {
    const boardClose = document.querySelector(
      '.boardTools .gnWindowTop button[aria-label="Close"]',
    )
    if (boardClose) {
      boardClose.click()
      return true
    }
    if (memberMenu.at) {
      memberMenu.close()
      return true
    }
    const viewer = document.querySelector('dialog.imageViewer[open]')
    if (viewer) {
      viewer.close()
      return true
    }
    if (!panel && editing) {
      setEditing(null)
      return true
    }
    if (!panel) return false
    if (roleBack.current) {
      roleBack.current()
      return true
    }
    if (settingsPage) {
      P(panel === 'Settings' ? (s.key ? 'menu' : '') : 'Settings')
      return true
    }
    P(panel === 'scan' ? 'join' : panel === 'consent' ? 'hosting' : '')
    return true
  }
  const {
    key,
    me,
    room,
    people = [],
    roles = {},
    channels = [],
    voiceChannels = [],
    messages = [],
    networks = [],
    pool = {},
  } = s
  const dm = room?.startsWith('dm:')
  useEffect(() => {
    document.body.classList.toggle('gnStreaming', !!prefs?.streamer)
  }, [prefs?.streamer])
  const current = dm ? room : key + room
  const extra = useExtras(current, room, (op, args) => ask(op, { key, args }))
  const paths = dm ? sharedPaths(s.inbox, room, me) : []
  const dmRoute = paths.find((p) => p.key === key)
  const setup =
    dm &&
    directSetup({
      room,
      me,
      paths,
      current: dmRoute,
      social: s.social,
      standby: s.standby,
      prefs,
      ask: (op, args) => ask(op, { key, ...args }),
    })
  const invites =
    (s.groupInvites?.length || 0) + Number(!!s.friendCode?.request)
  const directRing =
    !call &&
    s.inbox?.peers?.find(
      (n) =>
        n.key !== key &&
        Object.entries(n.meta.members).some(
          ([u, p]) => u !== me && p.voice === n.room,
        ),
    )
  const dmCount = Object.entries(s.unread || {}).reduce(
    (a, [k, b]) => a + (k.startsWith('dm:') ? b : 0),
    0,
  )
  const selected = messages.find((m) => m.id === messageId)
  const replying =
    reply?.current === current && messages.find((m) => m.id === reply.id)
  const selectedNetwork = networks.find((n) => n.key === key)
  const person = (id) =>
    id === me
      ? { ...people.find((x) => x.id === id), ...s.profile }
      : people.find((x) => x.id === id)
  const viewed = person(member)
  const showProfile = (id) => {
    setMember(id)
    P('member')
  }
  const draft = drafts[current] || { text: '' }
  useEffect(() => {
    let active = true
    D({})
    if (me)
      ask('mobileDrafts')
        .then((d) => {
          if (active) D((old) => ({ ...d, ...old }))
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [me])
  useEffect(() => {
    if (!room || !me || !drafts[current]) return
    const handle = setTimeout(
      () => ask('mobileDraft', { key, room, text: draft.text }).catch(() => {}),
      600,
    )
    return () => clearTimeout(handle)
  }, [me, current, draft.text])
  const who = (id) =>
    people.find((x) => x.id === id)?.nickname ||
    people.find((x) => x.id === id)?.name ||
    'Former member'
  const dmTitle = (id) => dmName(s.inbox, id, me)
  const selectedChannel = channels.find((x) => x.id === room)
  const primaryRole = (p) =>
    roleIds(p)
      .map((k) => roles[k])
      .filter((r) => r?.rank)
      .sort((a, b) => a.rank - b.rank)[0]
  const memberRank = (p) => primaryRole(p)?.rank || 100
  const members = Object.fromEntries(people.map((p) => [p.id, p]))
  const authorActions = (id) =>
    members[id]
      ? memberMenu.trigger(id, () => showProfile(id))
      : { disabled: true }
  const mentionContext = {
    channels: s.allChannels,
    community: s.guide,
    studio: s.studio,
    groupMentions: s.groupMentions,
    members,
    roles,
    owner: s.ownerId,
    me,
    room,
    channel: selectedChannel,
  }
  const localMember = people.find((p) => p.id === me)
  const readOnly =
    !dm &&
    selectedChannel &&
    me !== s.ownerId &&
    localMember?.role !== 'admin' &&
    (selectedChannel.type === 'announcement' ||
      !grants(roles, localMember, 'post'))
  const title = room?.startsWith('dm:') ? dmTitle(room) : selectedChannel?.name
  const connected = s.status === 'Connected'
  const rooms = [
    ...new Set(
      people
        .filter((p) => p.id !== me)
        .map((p) => p.voice)
        .filter((id) => id?.startsWith('dm:')),
    ),
  ]
  const ongoing =
    rooms[0] ||
    voiceChannels.find((c) =>
      people.some((p) => p.id !== me && p.voice === c.id),
    )?.id
  function scan() {
    if (call) return notify('Disconnect before using the QR scanner.')
    P('scan')
  }
  const callName = (id) =>
    id.startsWith('dm:')
      ? dmTitle(id)
      : voiceChannels.find((c) => c.id === id)?.name
  function chooseCall(id) {
    if (call) return notify('Disconnect from your current call first.')
    Phone.notifications()
    setTarget(id)
    P('calls')
  }
  const canMoveCall = (id) =>
    !call &&
    !s.independent &&
    !s.standby &&
    people.some((p) => p.id === me && p.voice === id)
  function begin(video, destination = target) {
    if (!connected || !callName(destination)) return
    if (media.ice && !/^(stun|turn|turns):[^\s/]+$/.test(media.ice))
      return notify(
        'Enter a STUN or TURN URL, or leave it empty to use the default route.',
      )
    try {
      if (media.ice)
        new RTCPeerConnection({
          iceServers: [
            {
              urls: media.ice,
              username: media.turnUser,
              credential: media.turnPass,
            },
          ],
        }).close()
    } catch {
      return notify('Check the media server URL and credentials.')
    }
    close()
    setCall({
      key,
      room: destination,
      name: callName(destination),
      video,
      takeover: canMoveCall(destination),
    })
  }
  const voiceRow = (id) => {
    const members = people.filter((p) => connected && p.voice === id)
    return (
      <div key={id} className="voiceGroup">
        <button
          className={'row ' + (call?.room === id ? 'chosen' : '')}
          onClick={() => {
            if (canMoveCall(id)) {
              Phone.notifications()
              begin(false, id)
            } else chooseCall(id)
          }}
          disabled={!connected || !!call}
        >
          {id.startsWith('dm:') ? <PhoneIcon /> : <Volume2 />}
          <span className="grow">
            {canMoveCall(id) ? 'Move call here · ' : ''}
            {callName(id)}
          </span>
          {!!members.length && <small>{members.length}</small>}
          <ChevronRight />
        </button>
        {members.map((p) => (
          <button
            className="voicePerson"
            key={p.id}
            {...memberMenu.trigger(p.id, () => showProfile(p.id))}
          >
            <Avatar person={person(p.id)} online={false} />
            <span className="grow" style={{ color: roleColor(roles, p) }}>
              {p.name}
              {p.id === me ? ' (you)' : ''}
            </span>
          </button>
        ))}
      </div>
    )
  }
  const info = inviteInfo(link)
  const active = s.standby === me && !!me && connected
  const status = s.paused
    ? 'Hosting paused'
    : !connected
      ? s.status
      : active
        ? 'Hosting here'
        : s.standby
          ? s.provisional
            ? 'Provisional member'
            : 'Hosted by ' + who(s.standby)
          : s.local
            ? 'Primary host'
            : pool.ready
              ? 'Ready to host'
              : pool.syncing
                ? 'Synchronizing…'
                : 'Connected'
  const loadOlder = () => doIt(s.more ? 'more' : 'earlier', { room })
  const [scroller, bottom] = useHistory({
    loadOlder:
      s.more || (s.earlier?.more && !s.earlier.loading && !s.earlier.retry)
        ? loadOlder
        : null,
    request: ask,
    me,
    network: key,
    room,
    items: messages,
    anchor: s.anchor,
    readEdge: s.readEdge,
  })
  useLayoutEffect(() => {
    setReply(null)
    setGif(null)
    setEditing(null)
    if (panel === 'gif' || panel === 'poll') close()
  }, [current, me])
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
  const openInvite = () => {
    I('')
    setLimits({ days: '1', uses: '1' })
    P('invite')
  }
  const select = (room, k = key) => doIt('select', { room, key: k }, close)
  const messageMember = (room) => {
    const route = preferredPath(sharedPaths(s.inbox, room, me), key)
    if (route) select(room, route.key)
    else P('friendCode')
  }
  const openInbox = () => {
    if (invites) return P('inbox')
    const last = !dm && resumeDM(s.inbox, me, s.lastDM)
    if (last) select(last.room, last.key)
    else P('inbox')
  }
  const submit = async (e) => {
    e.preventDefault()
    if ((!draft.text.trim() && !gif && !extra.files.length) || busy) return
    const additions = await extra.prepare()
    if (!additions) return
    bottom()
    doIt(
      'post',
      {
        room,
        ...messageBody(draft, mentionContext),
        ...additions,
        reply: replying?.id,
        value: gif?.token,
      },
      () => {
        extra.clear()
        setGif(null)
        setReply(null)
        D((old) =>
          old[current] === draft ? { ...old, [current]: { text: '' } } : old,
        )
        composer.current?.focus()
      },
    )
  }
  const primary = (label, click, disabled = false) => (
    <button className="primary" disabled={disabled || busy} onClick={click}>
      {busy ? 'Working…' : label}
      <ArrowRight />
    </button>
  )
  const groups = channelGroups(s.allChannels || [])
  const alertsMenu = useNetworkAlerts(
    prefs,
    (networkAlerts, mutedUntil) =>
      doIt('settings', { settings: { ...prefs, networkAlerts, mutedUntil } }),
    panel,
  )
  const saveFolders = (folders) =>
    doIt('settings', { settings: { ...prefs, folders } })
  const networkDrag = useReorder(
    'network',
    networks.map((n) => n.key),
    (data) =>
      data.target.startsWith('folder:')
        ? saveFolders(moveToFolder(prefs.folders || [], data.id, data.target))
        : doIt('orderNetworks', data),
    panel,
    (id, x, y) =>
      alertsMenu.open(
        networks.find((n) => n.key === id),
        x,
        y,
      ),
  )
  const channelDrag = useReorder(
    'channel',
    groups.flatMap(([, list]) => list.map((c) => c.id)),
    s.canEditPhoto && connected
      ? (data) => doIt('manage', { action: 'moveChannel', args: data })
      : null,
    panel + key,
  )
  const add = (
    <div className="stack">
      <button className="primary" onClick={scan}>
        <ScanLine />
        Scan desktop QR
      </button>
      <button className="secondary" onClick={() => join('')}>
        <Link2 />
        Join with a link
      </button>
      <button
        className="plain"
        onClick={() => {
          changePhoto('')
          P('create')
        }}
      >
        <Plus />
        Create a Network
      </button>
      <button className="plain" onClick={() => P('directory')}>
        <Compass />
        Discover public Networks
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
  if (panel === 'recovery')
    return (
      <div
        className="settingsScreen"
        role="dialog"
        aria-label="Account recovery"
      >
        <div className="bar">
          <h2>{me ? 'Account & recovery' : 'Recover account'}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <Recovery
          s={s}
          run={(args) => ask('recovery', { args })}
          close={close}
        />
      </div>
    )
  if (panel === 'devices')
    return (
      <div className="settingsScreen" role="dialog" aria-label="Linked devices">
        <div className="bar">
          <h2>Linked devices</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <Devices
          s={s}
          Scanner={Scan}
          calling={!!call}
          run={(args) => ask('device', args)}
          copy={(text) => Phone.copy(text)}
          close={close}
        />
        {toastNode}
      </div>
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
        <label>
          Display name
          <input
            value={name}
            placeholder="Your name"
            maxLength={32}
            onChange={(e) => N(e.target.value)}
          />
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={community}
            onChange={(e) => setCommunity(e.target.checked)}
          />
          Join Gnode Community over the Internet. Members see your profile. You
          can leave anytime.
        </label>
        {primary(
          'Create identity',
          () => doIt('identity', { name, community }),
          !name.trim(),
        )}
        <button className="plain" onClick={() => P('devices')}>
          Use an existing account
        </button>
        <button className="plain" onClick={() => P('recovery')}>
          Recover account
        </button>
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
      <Resilience
        sharing={s.sharing}
        connected={connected}
        standby={s.standby}
      />
      <MeshPanel
        pool={pool}
        sharing={s.sharing}
        owner={s.owner}
        online={connected && !s.standby}
        name={who}
        administer={(meshAction) =>
          ask('insights', { key, args: { meshAction } })
        }
        save={(mesh) => ask('insights', { key, args: { mesh } })}
      />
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
      {s.provisional && (
        <p>Membership is pending confirmation when the primary returns.</p>
      )}
      {connected &&
        s.owner &&
        s.sharing?.admissionSupported &&
        !s.paired &&
        !s.standby &&
        s.mode !== 'owner' && (
          <>
            {s.sharing.meshSupported && (
              <MeshPolicy
                copies={s.sharing.mesh?.copies || false}
                delegation={s.sharing.mesh?.delegation}
                delegate={(delegation) =>
                  doIt('manage', {
                    action: 'hosting',
                    args: {
                      mode: s.mode,
                      allowed: s.sharing.allowed,
                      delegation,
                      mesh: s.sharing.mesh?.copies,
                    },
                  })
                }
                disabled={busy}
                change={(mesh) =>
                  doIt('manage', {
                    action: 'hosting',
                    args: { mode: s.mode, allowed: s.sharing.allowed, mesh },
                  })
                }
              />
            )}
            <h3>When the primary is offline</h3>
            {Object.entries({
              offlineJoins: 'Allow member hosts to accept new members',
              publicJoins: 'Allow directory joins when listed publicly',
              inviteJoins: 'Accept reusable invites',
            }).map(
              ([flag, label]) =>
                (flag === 'offlineJoins' ||
                  s.sharing.offlineJoins !== false) && (
                  <label className="switch" key={flag}>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={s.sharing[flag] !== false}
                      onChange={(e) =>
                        doIt('manage', {
                          action: 'hosting',
                          args: {
                            mode: s.mode,
                            allowed: s.sharing.allowed,
                            [flag]: e.target.checked,
                          },
                        })
                      }
                    />
                    {label}
                  </label>
                ),
            )}
            <small>
              Limited-use links need the primary. Volunteers can retain old
              rules for up to seven days.
            </small>
          </>
        )}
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
            {primary('Invite a member', openInvite, !connected)}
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
  const picker = (
    <PhotoPicker
      name={panel === 'create' ? network : s.network}
      photo={photo}
      change={changePhoto}
      onBusy={prepare}
      busy={preparing}
      disabled={busy || !!call}
    />
  )
  const act = (op, msg, args = {}) =>
    doIt(op, { key: msg.source || key, room, uid: msg.id, ...args }, close)
  const summary = (msg) =>
    msg?.text ||
    (msg?.recording ? 'Voice message' : msg?.file) ||
    (msg?.poll ? 'Poll' : 'Message unavailable')
  if (panel === 'networkSettings' && s.network)
    return (
      <div
        className="settingsScreen networkConfig"
        role="dialog"
        aria-label="Network settings"
      >
        <div className="bar">
          <h2>Network settings</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <NetworkSettings
          prefs={{ ...prefs, drafts }}
          savePrefs={async (next) => {
            D(next.drafts)
            await ask('settings', { settings: next })
          }}
          phone
          tools={(op, args) => ask(op, { key, args })}
          roleBack={roleBack}
          key={key}
          net={{
            key,
            status: s.status,
            pool: s.pool,
            local: s.local,
            community: s.community,
          }}
          me={me}
          close={close}
          m={{
            name: s.network,
            community: s.guide,
            studio: s.studio,
            sharing: s.sharing,
            photo: selectedNetwork?.photo,
            owner: s.ownerId,
            roles,
            groupMentions: s.groupMentions,
            watchRoles: s.watchRoles,
            channels: s.allChannels,
            welcomeRoom: s.welcomeRoom,
            members,
            listed: s.listed,
            internet: s.publicDhtEnabled,
            standby: s.standby,
            ...s.adminData,
          }}
          request={(action, args) =>
            [
              'flair',
              'studio',
              'syncDevice',
              'pageAlias',
              'devices',
              'transferPart',
              'reports',
              'resolveReport',
              'automod',
            ].includes(action)
              ? ask(action, { key, args })
              : ask('manage', { key, action, args })
          }
          hosting={() => P('hosting')}
          invite={openInvite}
          copy={() => Phone.copy(key)}
          leave={() => ask('leaveNetwork', { key })}
          calling={!!call}
        />
        {toastNode}
      </div>
    )
  const runPeer = (op, args) => ask(op, { args })
  const panels = {
    friendCode: [
      'Add friend',
      <FriendTools
        s={s}
        calling={!!call}
        run={runPeer}
        copy={(text) => {
          if (!Phone.copyMessage(text))
            throw Error('Could not copy friend code.')
        }}
        open={select}
      />,
    ],
    directGroup: [
      'New group DM',
      <GroupTools inbox={s.inbox} me={me} run={runPeer} open={select} />,
    ],
    poll: [
      'Create a poll',
      <PollCreator
        cancel={close}
        publish={async (body) => {
          bottom()
          await ask('post', { key, room, ...body, reply: replying?.id })
          setReply(null)
          close()
        }}
      />,
    ],
    gif: [
      'Search GIFs',
      <GifPicker
        request={ask}
        choose={(asset) => {
          setGif(asset)
          close()
        }}
      />,
    ],
    directory: [
      'Public Networks',
      <Directory
        browse={() => ask('directory')}
        join={async (row) => {
          await ask('joinPublic', row)
          close()
        }}
      />,
    ],
    inbox: [
      'Direct messages',
      <InboxList
        inbox={s.inbox}
        me={me}
        active={dm ? room : null}
        open={select}
        start={() => P('newDM')}
        tools={P}
        invites={invites}
        unread={s.unread}
      />,
    ],
    newDM: [
      'New conversation',
      <NewConversation inbox={s.inbox} me={me} open={select} />,
    ],
    dmGuide: [
      'Stay connected',
      dm && (
        <StayConnected
          name={title}
          setup={setup}
          browserCall={
            !call &&
            connected &&
            ((user) => {
              Phone.notifications()
              close()
              setCall({ key, room, name: title, approvedPeer: user })
            })
          }
          useDirect={(k) => select(room, k)}
          create={() => {
            T('Private chat')
            changePhoto('')
            setRemote(false)
            setBridge('')
            P('create')
          }}
        />
      ),
    ],
    message: [
      selected ? who(selected.author) : 'Message unavailable',
      selected && (
        <>
          <p className="excerpt">{summary(selected)}</p>
          {!room.startsWith('dm:') &&
            !s.standby &&
            selected.author !== me &&
            !selected.pending && (
              <ReportButton
                message={selected}
                send={(args) => ask('report', { key, args })}
                done={() => {
                  close()
                  notify('Report sent')
                }}
              />
            )}
          {selected.text && (
            <button
              className="row"
              onClick={() => {
                const copied = Phone.copyMessage(selected.text)
                close()
                notify(
                  copied ? 'Copied to clipboard' : 'Could not copy message',
                )
              }}
            >
              <Copy />
              Copy text
            </button>
          )}
          {!selected.pending && !selected.archived && (
            <>
              <div className="quickReactions">
                {['👍', '❤️', '😂', '🎉', '😮', '😢'].map((text) => (
                  <button
                    key={text}
                    aria-pressed={!!selected.reactions?.[text]?.includes(me)}
                    onClick={() => act('reaction', selected, { text })}
                  >
                    {text}
                  </button>
                ))}
                <button
                  aria-label="More reactions"
                  onClick={() => P('reactEmoji')}
                >
                  <Smile size={20} />
                </button>
              </div>
              <button
                className="row"
                onClick={() => {
                  setReply({ current, id: selected.id })
                  close()
                  composer.current?.focus()
                }}
              >
                <Reply />
                Reply
              </button>
              {selected.author === me && (
                <>
                  <button
                    className="row"
                    onClick={() => {
                      setEditing(selected.id)
                      close()
                    }}
                  >
                    <Pencil />
                    Edit message
                  </button>
                  <button className="row danger" onClick={() => P('delete')}>
                    <Trash2 />
                    Delete message
                  </button>
                </>
              )}
            </>
          )}
        </>
      ),
    ],
    delete: [
      'Delete message?',
      selected && (
        <>
          <p className="excerpt">{summary(selected)}</p>
          {!room.startsWith('dm:') &&
            !s.standby &&
            selected.author !== me &&
            !selected.pending && (
              <ReportButton
                message={selected}
                send={(args) => ask('report', { key, args })}
                done={() => {
                  close()
                  notify('Report sent')
                }}
              />
            )}
          <p>
            Members will see the deletion when they sync. Copies already saved
            on their devices can remain.
          </p>
          <button
            className="secondary danger"
            disabled={busy}
            onClick={() => act('delete', selected)}
          >
            Delete message
          </button>
          <button className="plain" onClick={close}>
            Cancel
          </button>
        </>
      ),
    ],
    networkPhoto: [
      'Network photo',
      <>
        {picker}
        <p>
          All members will see this photo. Choose a PNG, JPG or WebP image. The
          preview shows the square crop.
        </p>
        {call && <p>Disconnect before choosing a picture.</p>}
        {primary(
          'Save changes',
          () => doIt('networkPhoto', { photo }, close),
          preparing || !connected || !s.canEditPhoto,
        )}
      </>,
    ],
    createRole: [
      'Create role',
      s.owner && !s.standby && (
        <RoleEditor
          standalone
          groupMentions={s.groupMentions}
          watchRoles={s.watchRoles}
          backRef={roleBack}
          roles={roles}
          me={person(me)}
          disabled={busy || !connected}
          save={(op, values) => ask(op, { key, ...values })}
          close={() => P('member')}
        />
      ),
    ],
    member: [
      'Member profile',
      viewed && (
        <>
          <div className="row accountRow">
            <Avatar person={viewed} />
            <div className="grow">
              <b style={{ color: roleColor(roles, viewed) }}>{viewed.name}</b>
              <small>
                {viewed.flair?.pronouns ||
                  viewed.pronouns ||
                  presenceNames[viewed.presence]}
              </small>
              {member === s.ownerId && <small>Owner</small>}
            </div>
          </div>
          <Banner flair={viewed.flair} />
          <VerifyIdentity key={member} me={me} user={member} />
          <Status person={viewed} as="p" />
          <ProfileDetails flair={viewed.flair} />
          {(viewed.flair?.bio || viewed.bio) && (
            <>
              <h3>About me</h3>
              <p>{viewed.flair?.bio || viewed.bio}</p>
            </>
          )}
          <MemberRoles
            key={member}
            roles={roles}
            member={viewed}
            self={member === me}
            disabled={!connected || busy}
            onChange={
              s.owner && !s.standby
                ? (args) => ask('role', { key, user: member, ...args })
                : undefined
            }
          />
          {s.owner && !s.standby && (
            <button
              className="plain"
              disabled={busy || !connected}
              onClick={() => P('createRole')}
            >
              <Plus />
              Create role
            </button>
          )}
          {member === me
            ? primary('Edit profile', () => P('Profile'))
            : primary('Send message', () =>
                messageMember('dm:' + [me, viewed.id].sort().join(',')),
              )}
        </>
      ),
    ],
    calls: [
      callName(target) || 'Voice & video',
      callName(target) ? (
        <>
          <div className="callRoster">
            {people
              .filter((p) => p.voice === target)
              .map((p) => (
                <div key={p.id}>
                  <Avatar person={person(p.id)} online={false} />
                  <span style={{ color: roleColor(roles, p) }}>{p.name}</span>
                </div>
              ))}
          </div>
          <p>
            Calls can reveal your IP address to participants. Voice stays on in
            the background. Your camera turns off when you leave the app.
          </p>
          <button
            className="primary"
            disabled={!connected}
            onClick={() => begin(false)}
          >
            <Mic />
            {canMoveCall(target) ? 'Move call here' : 'Join voice'}
          </button>
          <button
            className="secondary"
            disabled={!connected}
            onClick={() => begin(true)}
          >
            <Video />
            Join video
          </button>
          <details className="mediaSettings">
            <summary>Optional STUN or TURN server</summary>
            <p>
              {s.independent
                ? 'Direct calls can use your encrypted friend connection if WebRTC cannot connect.'
                : 'Calls use the Network host by default. Enter a TURN server for browser calls. No direct fallback.'}{' '}
              Save defaults in Settings under Voice &amp; video. Changes here
              last until the app closes.
            </p>
            <label>
              Server URL
              <input
                type="text"
                autoCapitalize="none"
                autoComplete="off"
                placeholder="turns:relay.example.org:5349"
                value={media.ice}
                onChange={(e) =>
                  setMedia({ ...media, ice: e.target.value.trim() })
                }
              />
            </label>
            {/^turns?:/.test(media.ice) && (
              <>
                <label>
                  TURN username
                  <input
                    autoCapitalize="none"
                    autoComplete="off"
                    value={media.turnUser}
                    onChange={(e) =>
                      setMedia({ ...media, turnUser: e.target.value })
                    }
                  />
                </label>
                <label>
                  TURN credential
                  <input
                    type="password"
                    autoComplete="off"
                    value={media.turnPass}
                    onChange={(e) =>
                      setMedia({ ...media, turnPass: e.target.value })
                    }
                  />
                </label>
              </>
            )}
          </details>
        </>
      ) : (
        <>
          {rooms.map(voiceRow)}
          {voiceChannels.map((x) => voiceRow(x.id))}
          {!voiceChannels.length && !rooms.length && (
            <p>
              Open a direct message to call a member, or ask the owner to create
              a voice channel on desktop.
            </p>
          )}
        </>
      ),
    ],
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
            placeholder="https://…/#join/… or gnode://join/…"
            maxLength={8192}
          />
        </label>
        {info && (
          <p>
            {info.short
              ? 'Gnode will look up the short invite on HyperDHT when you join. If unavailable, ask for the full invite.'
              : info.offline
                ? 'This link includes volunteer hosts. Membership is provisional until the primary returns.'
                : 'This link needs the primary host for a first-time join.'}
          </p>
        )}
        {info?.publicKey && (
          <p style={{ overflowWrap: 'anywhere' }}>
            Public Network · verify this key with the owner before joining.
            <br />
            {info.publicKey}
          </p>
        )}
        {info?.preview && (
          <div className="gnCover" style={{ borderColor: info.preview.accent }}>
            <small>Invite preview · supplied by sender</small>
            <b>{info.preview.name}</b>
            <p>{info.preview.description}</p>
          </div>
        )}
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
            doIt('join', { link: nativeInvite(link), internet: allow }, () => {
              L('')
              close()
            }),
          !link.trim(),
        )}
        <button className="plain" onClick={scan}>
          <ScanLine />
          Scan desktop QR
        </button>
      </>,
    ],
    create: [
      'Create a Network',
      <>
        {picker}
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
            doIt(
              'create',
              { name: network, photo, internet: remote, bridge },
              () => {
                T('')
                close()
              },
            ),
          !network.trim() || preparing,
        )}
      </>,
    ],
    invite: [
      'Invite a member',
      invite ? (
        <>
          <InviteSummary value={limits} offline={inviteInfo(invite)?.offline} />
          {inviteInfo(invite)?.canShorten && (
            <p>
              Paste this invite at gnode.chat/join to create a short link. Keep
              the full invite for Web and older apps.
            </p>
          )}
          <p>
            Share privately.{' '}
            {s.internet
              ? 'Internet discovery enabled.'
              : 'Direct invite. Enable Internet invites under Hosting for remote members.'}
          </p>
          <textarea aria-label="Invite link" rows={4} value={invite} readOnly />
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
        </>
      ) : (
        <>
          <InviteLimits
            value={limits}
            update={(field, value) =>
              !busy && setLimits((old) => ({ ...old, [field]: value }))
            }
            sharing={s.sharing}
          />
          {primary(
            'Generate invite',
            () => doIt('invite', inviteLimits(limits)),
            !connected,
          )}
        </>
      ),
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
        <p>
          To accept returning browser members during outages, enable web access
          under Settings → Connections.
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
        {[...people]
          .sort((a, b) => memberRank(a) - memberRank(b))
          .map((p, index, all) => (
            <div key={p.id}>
              {memberRank(p) < 100 &&
                (index === 0 ||
                  memberRank(all[index - 1]) !== memberRank(p)) && (
                  <h3>
                    {primaryRole(p).icon} {primaryRole(p).name}
                  </h3>
                )}
              <div className="memberRow">
                <button
                  className="row"
                  {...memberMenu.trigger(p.id, () => showProfile(p.id))}
                >
                  <Avatar person={person(p.id)} online={p.online} />
                  <span className="grow">
                    <span style={{ color: roleColor(roles, p) }}>
                      {p.nickname || p.name}
                      {p.id === me ? ' (you)' : ''}
                    </span>
                    <small>
                      <Status
                        person={p}
                        fallback={
                          presenceNames[p.presence] ||
                          (p.online ? 'Online' : 'Offline')
                        }
                      />
                    </small>
                  </span>
                </button>
                {p.id !== me && (
                  <button
                    aria-label={'Message ' + p.name}
                    onClick={() => select('dm:' + [me, p.id].sort().join(','))}
                  >
                    <MessageSquare />
                  </button>
                )}
              </div>
            </div>
          ))}
        <TestAccounts names={s.testAccounts} />
      </>,
    ],
    menu: [
      s.network || 'Networks',
      <>
        {groups.map(([name, list]) => (
          <div key={name}>
            <label>{name}</label>
            {list.map((x) => (
              <div className="sortChannel" key={x.id} {...channelDrag(x.id)}>
                {x.type === 'voice' ? (
                  voiceRow(x.id)
                ) : (
                  <button
                    className={'row ' + (room === x.id ? 'chosen' : '')}
                    onClick={() => select(x.id)}
                  >
                    <Hash />
                    {x.name}
                    {!!s.unread?.[key + x.id] && (
                      <b className="channelCount">{s.unread[key + x.id]}</b>
                    )}
                  </button>
                )}
                {s.canEditPhoto && connected && s.allChannels.length > 1 && (
                  <span className="channelGrip" title="Drag channel">
                    <GripVertical />
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
        {s.independent && (
          <button className="row" onClick={openInbox}>
            <MessageSquare /> Direct messages
          </button>
        )}
        {!s.independent && (
          <>
            {s.network && (
              <SearchMessages
                label="Search this Network"
                run={(text) => ask('searchNetwork', { key, text })}
              />
            )}
            {s.network && (
              <button className="row" onClick={() => P('networkSettings')}>
                <Settings />
                Network settings
              </button>
            )}
            <div className="drawerDivider" />
            {s.canEditPhoto && (
              <button
                className="row"
                disabled={!connected}
                onClick={() => {
                  changePhoto(selectedNetwork?.photo || '')
                  P('networkPhoto')
                }}
              >
                <Camera />
                Network photo
              </button>
            )}
            <button className="row" onClick={() => P('people')}>
              <Users />
              Members
            </button>
            <button className="row" onClick={() => P('hosting')}>
              <Server />
              Network hosting
            </button>
          </>
        )}
        {s.owner && connected && !s.standby && (
          <button className="row" onClick={openInvite}>
            <Link2 />
            Invite a member
          </button>
        )}
      </>,
    ],
  }
  return (
    <>
      {prefs.discovery && prefs.checkUpdates && (
        <UpdateBanner
          key={me}
          request={ask}
          notify={notify}
          mobile
          calling={!!call}
        />
      )}
      {!key ? (
        <main className="start">
          {mark}
          <button
            className="startSettings"
            aria-label="Settings"
            onClick={() => P('Settings')}
          >
            <Settings />
          </button>
          <MapArt />
          <h1>Hi, {s.name}.</h1>
          <p>Connect directly with a friend or join a Network.</p>
          <button className="secondary" onClick={() => P('friendCode')}>
            <MessageSquare />
            Add friend
          </button>
          {add}
        </main>
      ) : (
        <main className="chat">
          <header>
            <button aria-label="Networks" onClick={() => P('menu')}>
              <Menu />
            </button>
            <Activity
              state={s}
              call={call}
              room={room}
              save={(p) => doIt('settings', { settings: { ...prefs, ...p } })}
              visit={(r) =>
                doIt(
                  'select',
                  { key: r.key, room: r.kind === 'Event' ? null : r.room },
                  () => {
                    if (r.kind === 'Friend request') showProfile(r.user)
                  },
                )
              }
              accept={(r) =>
                doIt('select', { key: r.key, room: r.room }, () =>
                  setCall({ key: r.key, room: r.room, name: r.name }),
                )
              }
            />
            <button
              className="dmBubble"
              aria-label="Direct messages"
              aria-pressed={!!dm}
              onClick={openInbox}
            >
              <MessageSquare />
              {!!(dmCount + invites) && <b>{dmCount + invites}</b>}
            </button>
            {!dm && selectedNetwork?.photo && (
              <button
                className="headerPhoto"
                aria-label="Current Network"
                onClick={() => P('menu')}
              >
                <NetworkIcon
                  photo={selectedNetwork.photo}
                  name={selectedNetwork.name}
                  size={34}
                />
              </button>
            )}
            <button
              className="network"
              onClick={() => P(dm ? 'inbox' : 'menu')}
            >
              <b>
                {dm
                  ? title
                  : s.network || selectedNetwork?.name || 'Joining Network'}
              </b>
              <span>
                {room?.startsWith('dm:') ? <LockKeyhole /> : <Hash />}
                {dm ? 'Direct messages' : title || 'Connecting'}
              </span>
            </button>
            {s.network && <Privacy net={s} />}
            {s.network &&
              !call &&
              (!dm ||
                (dmRoute && (!dmRoute.independent || dmRoute.callReady))) && (
                <button
                  aria-label="Voice and video"
                  className="accent"
                  disabled={!connected}
                  onClick={() =>
                    chooseCall(
                      dm
                        ? room
                        : voiceChannels.length === 1 && !rooms.length
                          ? voiceChannels[0].id
                          : '',
                    )
                  }
                >
                  <PhoneIcon />
                </button>
              )}
            {!dm && (
              <button aria-label="Members" onClick={() => P('people')}>
                <Users />
              </button>
            )}
          </header>
          {!dm && s.guide && (
            <Guide
              key={key}
              roles={roles}
              cfg={s.guide}
              person={localMember}
              accept={(args) => ask('guide', { key, args })}
              go={select}
              disabled={!connected || !!s.standby}
            />
          )}
          {dm ? (
            <Connections
              key={room}
              room={room}
              names={dmTitle(room)}
              trust={(args) => runPeer('trustPeer', args)}
              paths={paths}
              active={key}
              change={(k) => select(room, k)}
              learn={() => P('dmGuide')}
              setup={setup}
              leave={
                !call &&
                (async (tag) => {
                  try {
                    await runPeer('directGroup', { action: 'leave', tag })
                  } catch (e) {
                    notify(e.message)
                  }
                })
              }
            />
          ) : (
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
          )}
          {call && (
            <Call
              move={(room) =>
                setCall(
                  room
                    ? { room, key: call.key, name: callName(room), moved: true }
                    : null,
                )
              }
              key={call.key + call.room}
              call={call}
              exit={() => setCall(null)}
              me={me}
              prefs={{ ...prefs, ...media }}
              saveMedia={(args) => ask('callMedia', { args, user: me })}
              mobile={mobile}
              net={
                call.key !== key
                  ? s.otherCall?.key === call.key
                    ? s.otherCall
                    : null
                  : {
                      status: s.status,
                      connectedAt: s.connectedAt,
                      pool: s.pool,
                      meta: {
                        independent: s.independent,
                        owner: s.ownerId,
                        roles: s.roles,
                        standby: s.standby,
                        community: s.guide,
                        studio: s.studio,
                        channels: voiceChannels,
                        members: Object.fromEntries(
                          people.map((p) => [
                            p.id,
                            p.id === me ? { ...p, ...s.profile } : p,
                          ]),
                        ),
                      },
                    }
              }
            />
          )}
          {directRing && (
            <button
              className="ring"
              onClick={() => select(directRing.room, directRing.key)}
            >
              <PhoneIcon />
              Incoming direct call · {dmTitle(directRing.room)}
            </button>
          )}
          {!call && connected && ongoing && (
            <button className="ring" onClick={() => chooseCall(ongoing)}>
              <PhoneIcon />
              {ongoing.startsWith('dm:')
                ? 'Join call with ' + dmTitle(ongoing)
                : 'Join voice or video · ' + callName(ongoing)}
            </button>
          )}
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
              <section key={current} ref={scroller}>
                {s.more || s.earlier?.more ? (
                  <button
                    className="plain"
                    disabled={s.earlier?.loading}
                    onClick={loadOlder}
                  >
                    {s.earlier?.loading
                      ? 'Loading earlier messages…'
                      : s.earlier?.retry
                        ? 'Retry earlier messages'
                        : 'Earlier messages'}
                  </button>
                ) : selectedChannel?.welcome ? (
                  <ChannelWelcome
                    channel={selectedChannel}
                    photo={selectedNetwork?.photo}
                    name={s.network}
                  />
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
                {messages.map((m) =>
                  m.join ? (
                    <JoinNotice
                      key={m.id}
                      row={m}
                      name={who(m.author)}
                      actions={authorActions(m.author)}
                      canGreet={
                        connected &&
                        !readOnly &&
                        m.author !== me &&
                        !(localMember?.until > Date.now())
                      }
                      notify={notify}
                      send={({ text, reply, file }) =>
                        ask('post', {
                          key,
                          room,
                          text,
                          reply,
                          value: file.name.slice(0, -4),
                          action: 'welcome',
                        })
                      }
                    />
                  ) : (
                    <article
                      key={m.id}
                      data-message-id={m.id}
                      data-mentioned={mentioned(m, me)}
                      onContextMenu={(e) => {
                        if (m.pending && !m.text) return
                        e.preventDefault()
                        setMessageId(m.id)
                        P('message')
                      }}
                    >
                      <button
                        className="authorPhoto"
                        aria-label={'Profile of ' + who(m.author)}
                        {...authorActions(m.author)}
                      >
                        <Avatar
                          person={person(m.author)}
                          name={who(m.author)}
                          online={false}
                        />
                      </button>
                      <div className="grow">
                        {editing !== m.id && (!m.pending || m.text) && (
                          <button
                            className="messageOptions"
                            aria-label="Message actions"
                            onClick={() => {
                              setMessageId(m.id)
                              P('message')
                            }}
                          >
                            <Ellipsis />
                          </button>
                        )}
                        <button
                          className="authorName"
                          {...authorActions(m.author)}
                        >
                          <b
                            style={{
                              color: dm
                                ? m.roleColor
                                : roleColor(roles, person(m.author)),
                            }}
                          >
                            {who(m.author)}
                          </b>
                        </button>
                        {m.author === me && <em>You</em>}
                        <MessageStatus
                          mobile
                          dm={dm}
                          message={m}
                          own={m.author === me}
                          label={clock(m.time)}
                        />
                        {m.reply && (
                          <small className="quoted">
                            <Reply />
                            {summary(messages.find((x) => x.id === m.reply))}
                          </small>
                        )}
                        {editing === m.id && m.author === me ? (
                          <InlineEdit
                            message={m}
                            context={mentionContext}
                            save={(body) =>
                              ask('edit', {
                                key: m.source || key,
                                room,
                                uid: m.id,
                                ...body,
                              })
                            }
                            close={() =>
                              setEditing((id) => (id === m.id ? null : id))
                            }
                          />
                        ) : (
                          <div className="copy">
                            <Rich
                              mobile
                              channels={!dm ? s.allChannels : undefined}
                              community={!dm ? s.guide : undefined}
                              go={select}
                              message={m}
                              roles={roles}
                              members={members}
                              me={me}
                              showProfile={showProfile}
                            />
                            {m.edited && <time>edited</time>}
                          </div>
                        )}
                        <MessageExtras
                          msg={{ ...m, room }}
                          request={(op, args) =>
                            ask(op, { key: m.source || key, args })
                          }
                        />
                        {m.recording ? (
                          <VoiceMessage
                            network={m.source || key}
                            room={room}
                            id={m.id}
                          />
                        ) : m.image ? (
                          <GifImage
                            request={ask}
                            id={m.id}
                            network={m.source || key}
                            room={room}
                            title={m.file}
                          />
                        ) : (
                          m.file && <small>Attachment · {m.file}</small>
                        )}
                        <PollResults
                          message={m}
                          me={me}
                          vote={(index) => act('vote', m, { index })}
                        />
                        {Object.entries(m.reactions || {}).map(
                          ([emoji, ids]) =>
                            ids.length > 0 && (
                              <button
                                disabled={m.archived}
                                className="reaction"
                                key={emoji}
                                aria-pressed={ids.includes(me)}
                                onClick={() =>
                                  act('reaction', m, { text: emoji })
                                }
                              >
                                <ReactionIcon
                                  value={emoji}
                                  assets={s.guide?.assets}
                                />{' '}
                                {ids.length}
                              </button>
                            ),
                        )}
                        {m.failed && (
                          <button
                            className="plain danger"
                            onClick={() =>
                              doIt('retry', { key: m.source || key, uid: m.id })
                            }
                          >
                            {m.failed} · Retry
                          </button>
                        )}
                      </div>
                    </article>
                  ),
                )}
              </section>
              {gif && (
                <div className="replying">
                  <img className="gifDraft" src={gif.url} alt="Selected GIF" />
                  <span className="grow">GIF attached</span>
                  <button
                    aria-label="Remove GIF"
                    onClick={() => setGif(null)}
                    disabled={busy}
                  >
                    <X />
                  </button>
                </div>
              )}
              {replying && (
                <div className="replying">
                  <Reply />
                  <span className="grow">
                    Replying to {who(replying.author)}
                  </span>
                  <button
                    aria-label="Cancel reply"
                    onClick={() => setReply(null)}
                  >
                    <X />
                  </button>
                </div>
              )}
              {readOnly && (
                <p className="announcementNotice">
                  {selectedChannel.type === 'announcement'
                    ? 'Only admins can post in this channel.'
                    : 'Your roles allow read-only access.'}
                </p>
              )}
              {room && !readOnly && (!dm || dmRoute?.writable) && (
                <>
                  <ComposeTools
                    extra={extra}
                    input={composer}
                    draft={draft}
                    room={room}
                    members={members}
                    change={(v) => D((old) => ({ ...old, [current]: v }))}
                  />
                  <form onSubmit={submit}>
                    <FormatButton extra={extra} input={composer} />
                    <MentionInput
                      key={current}
                      as="input"
                      inputRef={composer}
                      context={mentionContext}
                      aria-label="Message"
                      draft={draft}
                      onDraft={(next) =>
                        D((old) => ({ ...old, [current]: next }))
                      }
                      maxLength={8000}
                      placeholder={
                        connected ? 'Message ' + title : 'Queue a message'
                      }
                      enterKeyHint="send"
                    />
                    <button
                      type="button"
                      className="pollButton"
                      aria-label="Emoji"
                      disabled={busy}
                      onClick={() => P('emoji')}
                    >
                      <Smile size={20} />
                    </button>
                    <button
                      className="pollButton"
                      type="button"
                      aria-label="Poll"
                      disabled={busy}
                      onClick={() => P('poll')}
                    >
                      <BarChart3 size={19} />
                    </button>
                    {prefs.discovery && (
                      <GifButton
                        open={() => P('gif')}
                        disabled={busy || !!gif}
                      />
                    )}
                    <button
                      aria-label="Send"
                      disabled={
                        busy ||
                        (!draft.text.trim() && !gif && !extra.files.length)
                      }
                    >
                      <ArrowUp />
                    </button>
                  </form>
                </>
              )}
            </>
          )}
        </main>
      )}
      {panel === 'emoji' && (
        <EmojiPicker
          assets={!dm ? s.guide?.assets : null}
          user={me}
          choose={(value) =>
            insertEmoji(
              composer,
              draft,
              (next) => D((old) => ({ ...old, [current]: next })),
              value,
            )
          }
          close={close}
        />
      )}
      {panel === 'reactEmoji' && selected && (
        <EmojiPicker
          user={me}
          reaction
          assets={!dm ? s.guide?.assets : null}
          choose={(text) => act('reaction', selected, { text })}
          close={close}
        />
      )}
      {alertsMenu.popup}
      {settingsPage && (
        <SettingsScreen
          key={panel}
          page={panel}
          request={ask}
          go={P}
          {...{ s, close, notify, doIt, busy, storage, call }}
        />
      )}
      {panel && panels[panel] && (
        <div
          key={drawer || panel}
          className={'scrim ' + drawer}
          onClick={close}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={panels[panel][0]}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              swipe.current = e.target.closest('[data-sort]')
                ? null
                : e.touches[0]
            }}
            onTouchEnd={(e) => {
              if (!drawer || !swipe.current) return
              const dx = e.changedTouches[0].clientX - swipe.current.clientX,
                dy = e.changedTouches[0].clientY - swipe.current.clientY
              if (
                dx * (drawer === 'left' ? -1 : 1) > 65 &&
                Math.abs(dx) > Math.abs(dy) * 1.6
              )
                close()
              swipe.current = null
            }}
          >
            {drawer === 'left' && (
              <nav className="mobileRail" aria-label="Network switcher">
                <button
                  className="dmBubble"
                  aria-label="Direct messages"
                  aria-pressed={panel === 'inbox'}
                  onClick={openInbox}
                >
                  <MessageSquare />
                  {!!(dmCount + invites) && <b>{dmCount + invites}</b>}
                </button>
                {panel !== 'inbox' && (
                  <UnreadDMs
                    inbox={s.inbox}
                    me={me}
                    unread={s.unread}
                    open={select}
                  />
                )}
                <div className="drawerDivider" />
                <Rail
                  list={networks}
                  folders={prefs.folders}
                  save={saveFolders}
                  unread={s.unread}
                >
                  {(n) => (
                    <button
                      key={n.key}
                      {...networkDrag(n.key)}
                      {...alertsMenu.trigger(n)}
                      aria-label={n.name}
                      title={n.name}
                      aria-current={
                        panel === 'menu' && key === n.key ? 'page' : undefined
                      }
                      onClick={() =>
                        doIt('select', { key: n.key, room: null }, () =>
                          P('menu'),
                        )
                      }
                    >
                      {Object.keys(s.unread || {}).some((k) =>
                        k.startsWith(n.key),
                      ) && <i className="unreadDot" />}
                      <NetworkIcon
                        name={n.name}
                        photo={
                          n.photo ||
                          (n.community && !n.joined ? communityPhoto : null)
                        }
                        size={46}
                      />
                    </button>
                  )}
                </Rail>
                <button
                  aria-label="Add a Network"
                  className="addBubble"
                  onClick={() => P('add')}
                >
                  <Plus />
                </button>
                <button
                  className="addBubble"
                  aria-label="Discover public Networks"
                  onClick={() => P('directory')}
                >
                  <Compass />
                </button>
              </nav>
            )}
            <div className="bar">
              <h2>{panels[panel][0]}</h2>
              <button aria-label="Close" onClick={close}>
                <X />
              </button>
            </div>
            {drawer ? (
              <div key={panel + key} className="drawerBody">
                {panels[panel][1]}
              </div>
            ) : (
              panels[panel][1]
            )}
            {drawer && (
              <div className="drawerFoot">
                <button
                  onClick={() => P('Profile')}
                  className="row"
                  aria-label="Edit profile"
                >
                  <Avatar
                    person={s.profile}
                    online={s.profile.presence !== 'invisible'}
                  />
                  <span className="grow">
                    {s.name}
                    <small>Edit profile</small>
                  </span>
                </button>
                <button aria-label="Settings" onClick={() => P('Settings')}>
                  <Settings />
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
      {memberMenu.at && members[memberMenu.at.id] && (
        <MemberMenu
          menu={memberMenu}
          me={me}
          person={members[memberMenu.at.id]}
          owner={s.ownerId}
          admin={!!s.adminData}
          directFriends={prefs.directFriends && prefs.discovery}
          connected={!dmRoute?.group && (connected || s.independent)}
          standby={s.standby}
          social={s.social}
          profile={showProfile}
          message={messageMember}
          request={(action, args) =>
            action === 'friend'
              ? ask('friend', { key, ...args })
              : ask('manage', { key, action, args })
          }
          notify={notify}
        />
      )}
      {toastNode}
    </>
  )
}
const root = createRoot(document.getElementById('root'))
let generation = 0
function restartView() {
  root.render(<App key={++generation} />)
}
restartView()
