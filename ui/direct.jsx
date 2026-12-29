import { useEffect, useRef, useState } from 'react'
import {
  Check,
  CheckCheck,
  Clock,
  MessageCircle,
  Users,
  Plus,
  TriangleAlert,
  Network,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import './direct.css'

const peers = (room, me) =>
  room
    .slice(3)
    .split(',')
    .filter((id) => id !== me)
const label = (inbox, id) =>
  inbox.contacts[id]?.name || 'Former member · ' + id.slice(0, 6)
export const dmName = (inbox, room, me) =>
  peers(room, me)
    .map((id) => label(inbox, id))
    .join(', ')
export function sharedPaths(inbox, room, me) {
  const ids = peers(room, me)
  return inbox.paths.filter(
    (p) =>
      (!p.independent || p.room === room) &&
      ids.every((id) => inbox.contacts[id]?.keys.includes(p.key)),
  )
}
export function preferredPath(paths, last) {
  // Losing a Network must never silently move a conversation onto a peer link.
  const networks = paths.filter((p) => !p.independent)
  if (networks.length) paths = networks
  return (
    paths.find((p) => p.key === last && p.online && p.writable) ||
    paths.find((p) => p.online && p.writable) ||
    paths.find((p) => p.writable) ||
    paths.find((p) => p.online) ||
    paths[0]
  )
}
// Prefer the route the user picked. A removed or blocked conversation must
// not send them into an unrelated thread just because it has newer activity.
export function resumeDM(inbox, me, last) {
  if (!last?.room?.startsWith('dm:')) return
  const thread = inbox.threads.find((t) => t.room === last.room)
  const paths = sharedPaths(inbox, last.room, me)
  const key = preferredPath(paths, last.key)?.key || thread?.key
  if (key) return { room: last.room, key }
}
export function MessageStatus({ message, own, label, dm, mobile = false }) {
  const { pending, failed, sourceName } = message
  const timestamp = (
    <time>{failed ? 'Failed' : pending ? 'Queued' : label}</time>
  )
  const mark =
    own && !failed && (pending ? <Clock size={13} /> : <CheckCheck size={13} />)
  if (!dm || !sourceName)
    return (
      <>
        {timestamp}
        {!mobile && mark}
      </>
    )
  if (failed)
    return (
      <>
        {timestamp}
        <span className="dmFailedVia">via {sourceName}</span>
      </>
    )
  return <DMStatus {...{ pending, own, sourceName, label, timestamp, mark }} />
}
function DMStatus({ pending, own, sourceName, label, timestamp, mark }) {
  const [held, setHeld] = useState(false)
  const timer = useRef()
  const release = () => {
    clearTimeout(timer.current)
    setHeld(false)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const status = pending ? 'Queued' : own ? 'Sent' : 'Received'
  return (
    <button
      className="dmStatus"
      data-held={held}
      onTouchStart={() => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setHeld(true), 250)
      }}
      onTouchEnd={release}
      onTouchCancel={release}
      type="button"
      aria-label={
        status + ' via ' + sourceName + (pending ? '' : ' at ' + label)
      }
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {timestamp}
      {mark}
      <span className="dmSource" role="tooltip">
        Via {sourceName}
      </span>
    </button>
  )
}

function Portrait({ user, group }) {
  return (
    <span className="dmPortrait" aria-hidden="true">
      {group ? (
        <Users />
      ) : user?.avatar ? (
        <img alt="" src={user.avatar} />
      ) : (
        user?.name?.[0]?.toUpperCase() || '?'
      )}
    </span>
  )
}

export function UnreadDMs({ inbox, me, unread, open }) {
  return inbox.threads
    .filter((t) => unread[t.room] > 0)
    .map((t) => {
      const ids = peers(t.room, me)
      const user = inbox.contacts[ids.includes(t.author) ? t.author : ids[0]]
      const count = unread[t.room]
      const name = dmName(inbox, t.room, me)
      const title =
        name +
        ' · ' +
        count +
        ' unread ' +
        (count === 1 ? 'message' : 'messages')
      return (
        <button
          className="unreadDM"
          key={t.room}
          title={title}
          aria-label={title}
          onClick={() =>
            open(
              t.room,
              preferredPath(sharedPaths(inbox, t.room, me), t.key)?.key ||
                t.key,
            )
          }
        >
          <Portrait user={user} />
          <b>{count > 99 ? '99+' : count}</b>
        </button>
      )
    })
}
export function InboxList({
  inbox,
  me,
  active,
  open,
  start,
  tools,
  invites,
  unread = {},
}) {
  const [query, setQuery] = useState('')
  const list = [...inbox.threads]
  if (active && !list.some((t) => t.room === active))
    list.unshift({ room: active })
  const results = list.filter((t) =>
    dmName(inbox, t.room, me).toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <div className="dmList">
      <button className="dmStart" onClick={start}>
        <Plus />
        New conversation
      </button>
      {tools && (
        <div className="dmExtras">
          <button onClick={() => tools('friendCode')}>
            <UserPlus />
            {invites ? 'Invites (' + invites + ')' : 'Add friend'}
          </button>
          <button onClick={() => tools('directGroup')}>
            <Users />
            Group DM
          </button>
        </div>
      )}
      {list.length > 0 && (
        <input
          type="search"
          aria-label="Find conversations"
          placeholder="Find a conversation"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {results.map((t) => {
        const ids = peers(t.room, me)
        const paths = sharedPaths(inbox, t.room, me)
        const name = dmName(inbox, t.room, me)
        return (
          <button
            className="dmItem"
            key={t.room}
            aria-current={t.room === active ? 'page' : undefined}
            onClick={() =>
              open(t.room, preferredPath(paths, t.key)?.key || t.key)
            }
          >
            <Portrait user={inbox.contacts[ids[0]]} group={ids.length > 1} />
            <span>
              <strong>{name}</strong>
              <small>
                {paths.length
                  ? paths.map((p) => p.name).join(' · ')
                  : 'No shared Networks'}
              </small>
            </span>
            {!!unread[t.room] && <b>{unread[t.room]}</b>}
          </button>
        )
      })}
      {!results.length && (
        <p>
          {query
            ? 'No conversations found.'
            : 'Your private conversations across all Networks will appear here.'}
        </p>
      )}
    </div>
  )
}

export function NewConversation({ inbox, me, open }) {
  const [selected, pick] = useState([])
  const [query, search] = useState('')
  const room = 'dm:' + [me, ...selected].sort().join(',')
  const matches = sharedPaths(inbox, room, me)
  const people = Object.entries(inbox.contacts)
    .filter(([, p]) => p.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
  return (
    <div className="dmNew">
      <input
        type="search"
        aria-label="Find a member"
        placeholder="Search all Networks"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="dmChoices">
        {people.map(([id, p]) => {
          const chosen = selected.includes(id)
          const networks = inbox.paths.filter(
            (n) => !n.group && p.keys.includes(n.key),
          )
          return (
            <button
              type="button"
              key={id}
              className="dmItem"
              aria-pressed={chosen}
              disabled={
                !chosen &&
                (!networks.length ||
                  selected.length >= 15 ||
                  (selected.length > 0 &&
                    !matches.some((n) => p.keys.includes(n.key))))
              }
              onClick={() =>
                pick(
                  chosen ? selected.filter((x) => x !== id) : [...selected, id],
                )
              }
            >
              <Portrait user={p} />
              <span>
                <strong>{p.name}</strong>
                <small>{networks.map((n) => n.name).join(' · ')}</small>
              </span>
              {chosen && <Check />}
            </button>
          )
        })}
        {!people.length && (
          <p>
            {query
              ? 'No matching members.'
              : 'Invite someone to a Network to start a private conversation.'}
          </p>
        )}
      </div>
      <small>
        {selected.length
          ? dmName(inbox, room, me)
          : 'Choose one person or a group that shares a Network.'}
      </small>
      <button
        className="primary"
        disabled={!matches.length || !selected.length}
        onClick={() => open(room, preferredPath(matches)?.key)}
      >
        <MessageCircle />
        Open conversation
      </button>
    </div>
  )
}

// Derive the banner and the open dialog from the same live Network state.
// Android sends only the offer author and confirmation flag to the renderer.
export function directSetup({
  room,
  me,
  paths,
  current,
  social,
  standby,
  prefs,
  web,
  ask,
}) {
  const ids = peers(room, me)
  if (ids.length !== 1) return
  const user = ids[0]
  const peer = paths.find((p) => p.independent)
  const state = {
    peer,
    current,
    web,
    browserPeer:
      !web &&
      current?.online &&
      !current.independent &&
      (!prefs.mode || prefs.mode === 'standard') &&
      !prefs.blocked?.includes(user) &&
      social?.some((f) => f.accepted && (f.from === user || f.to === user))
        ? user
        : undefined,
  }
  const info = (message) => ({ ...state, message })
  if (prefs.blocked?.includes(user))
    return info('Unblock this person before connecting.')
  if (
    !web &&
    (prefs.directFriends === false ||
      prefs.discovery === false ||
      prefs.internet === false ||
      (prefs.mode && prefs.mode !== 'standard'))
  )
    return {
      ...info(
        'Direct messaging is paused. In Settings → Connections, enable Internet discovery and “Allow independent friend DMs”. On desktop, use Standard mode.',
      ),
      paused: true,
    }
  if (peer && !peer.trusted)
    return {
      ...info(
        'Direct access is paused on this device. Review trust in the conversation to reconnect.',
      ),
      paused: true,
    }
  if (peer)
    return info(
      peer.online
        ? 'Direct DMs are ready.'
        : 'Direct DMs are set up. New direct messages will wait until you both connect.',
    )
  if (!current?.online)
    return info('Connect to a shared Network to manage this friendship.')
  if (standby)
    return info(
      'A community host is keeping this Network online. Set up direct DMs when the primary host returns.',
    )
  const action = (op, button, message) => ({
    ...state,
    button,
    message,
    run: () =>
      ask('friend', {
        user,
        action: op,
        ...(op === 'link' && { trusted: true }),
      }),
  })
  const friend = social?.find(
    (f) => (f.from === me && f.to === user) || (f.to === me && f.from === user),
  )
  if (!friend)
    return action(
      'add',
      'Send friend request',
      web
        ? 'You can become friends on this Network.'
        : 'Start by becoming friends. Direct DMs require updated apps and an updated Network host.',
    )
  if (!friend.accepted)
    return friend.from === me
      ? info('Friend request sent. Waiting for your friend to accept.')
      : action(
          'accept',
          'Accept friend request',
          'You have an incoming friend request.',
        )
  if (web) return info('You’re already friends on this Network.')
  const offered =
    !friend.linked &&
    !friend.answer &&
    (friend.offerBy || friend.offer?.data.author)
  if (offered === me)
    return {
      ...info('Waiting for your friend to enable direct messaging.'),
      invite: true,
    }
  return {
    ...action(
      'link',
      offered === user ? 'Accept direct DMs' : 'Enable direct DMs',
      offered === user
        ? 'Your friend invited you to connect directly.'
        : 'You’re already friends. Invite them to connect directly.',
    ),
    invite: true,
    pendingDirect: offered === user,
  }
}

function FriendAction({ setup, primary }) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [approved, approve] = useState(false)
  const submit = async () => {
    if (setup.invite && !approved) return
    setBusy(true)
    fail('')
    try {
      await setup.run()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {error && <span role="alert">{error}</span>}
      {setup.invite && (
        <label className="trustCheck">
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => approve(e.target.checked)}
          />
          I trust this friend with my IP address.
        </label>
      )}
      <button
        type="button"
        className={primary ? 'primary' : undefined}
        disabled={busy || (setup.invite && !approved)}
        onClick={submit}
      >
        {busy ? 'Sending…' : setup.button}
      </button>
    </>
  )
}

export function Connections({
  paths,
  active,
  change,
  learn,
  setup,
  leave,
  trust,
  room,
  names,
}) {
  const [confirm, askLeave] = useState(false)
  const [review, setReview] = useState(null)
  const [error, fail] = useState('')
  const peer = paths.find((p) => p.independent)
  const current = paths.find((p) => p.key === active)
  return (
    <div className="dmConnections">
      <div className="dmPaths">
        <Network aria-hidden="true" />
        <strong>{peer ? 'DM routes' : 'Shared Networks'}</strong>
        <div>
          {paths.map((p) => (
            <button
              key={p.key}
              aria-pressed={p.key === active}
              title={
                p.independent
                  ? 'Send directly without a shared Network'
                  : 'Use ' + p.name + ' for new messages and calls'
              }
              onClick={() =>
                p.independent && !p.trusted && trust
                  ? setReview(p.key)
                  : change(p.key)
              }
            >
              {p.key === active && <Check />}
              {p.name}
              {p.independent && !p.trusted
                ? ' · Paused'
                : !p.online
                  ? ' · Offline'
                  : !p.writable
                    ? ' · Read only'
                    : ''}
            </button>
          ))}
        </div>
      </div>
      {peer && (
        <div className="dmRoute dmFriend">
          <ShieldCheck />
          <span>
            {current?.independent
              ? !peer.trusted
                ? 'Direct access paused. Saved history is available.'
                : peer.online
                  ? 'Connected directly · no shared Network needed'
                  : peer.group
                    ? 'Messages queue until another group member connects.'
                    : 'Direct messages queue here until both friends connect.'
              : current
                ? 'Sending via ' + current.name
                : 'Choose a route above.'}
          </span>
          {trust && (
            <button
              onClick={() => {
                setReview(peer.key)
                fail('')
              }}
            >
              {peer.trusted ? 'Manage trust' : 'Review trust'}
            </button>
          )}
          {peer.group &&
            leave &&
            (confirm ? (
              <>
                <button onClick={() => leave(peer.key.slice(7))}>
                  Leave on this device
                </button>
                <button onClick={() => askLeave(false)}>Cancel</button>
              </>
            ) : (
              <button onClick={() => askLeave(true)}>Leave group</button>
            ))}
          {!peer.group && !setup?.invite && paths.length >= 2 && (
            <button onClick={learn}>Stay connected</button>
          )}
        </div>
      )}
      {trust && peer && review === peer.key && (
        <div className="dmRoute trustReview">
          <strong>{names}</strong>
          <span>
            {peer.trusted
              ? 'Pausing stops direct connections on this device. ' +
                (peer.group
                  ? ''
                  : 'Direct groups with this person will also pause.')
              : 'Only connect directly if you trust ' +
                (peer.group ? 'every member' : 'this person') +
                '. They and discovery peers may learn your IP even when you are not chatting.'}
          </span>
          {error && <span role="alert">{error}</span>}
          <button
            onClick={async () => {
              try {
                await trust({ key: peer.key, room, allow: !peer.trusted })
                setReview(null)
                if (peer.trusted && current?.independent) {
                  const next = paths.find((p) => !p.independent)
                  if (next) change(next.key)
                }
              } catch (e) {
                fail(e.message)
              }
            }}
          >
            {peer.trusted ? 'Pause Direct' : 'Trust and enable Direct'}
          </button>
          <button onClick={() => setReview(null)}>Cancel</button>
        </div>
      )}
      {!peer &&
        (paths.length <= 1 ? (
          <div className="dmWarning">
            <TriangleAlert aria-hidden="true" />
            <span>
              {paths.length
                ? setup?.pendingDirect
                  ? 'Direct invitation pending. DMs still use this Network.'
                  : 'DMs use this Network. Keep a shared Network to stay connected.'
                : 'You no longer share a Network. You can read saved messages here.'}
            </span>
            <button onClick={learn}>Stay connected</button>
          </div>
        ) : (
          <div className="dmRoute dmInvite">
            <span>
              {current
                ? current.online && current.writable
                  ? 'Sending via ' + current.name
                  : 'Select an available Network above to send now.'
                : 'Choose a shared Network above to continue.'}
            </span>
            {setup && <button onClick={learn}>Stay connected</button>}
          </div>
        ))}
    </div>
  )
}

export function StayConnected({ setup, name, create, useDirect, browserCall }) {
  const [approvedFor, approve] = useState('')
  if (!setup) return <HostingGuide create={create} />
  const { peer, current, message, button, web } = setup
  return (
    <div className="dmGuide">
      <strong className="dmGuideTitle">
        <ShieldCheck /> Direct DMs with {name}
      </strong>
      <p>
        DMs normally travel through a shared Network. Adding a friend keeps that
        route. The active host can see connecting IP addresses, including when
        one of you hosts.
      </p>
      <div className="dmSetup">
        <p role="status">{message}</p>
        {web && (
          <p>
            Standalone Gnode Web needs a shared Network. Set up direct DMs on
            desktop or Android. A paired browser can use its desktop’s
            connection.
          </p>
        )}
        {!web && !peer && current && (
          <p>
            Keep this Network until <b>Direct</b> appears for both of you.
          </p>
        )}
        {!web && (
          <small>
            Direct is optional. Trust only people you know. Your friend and
            discovery peers can learn your IP whenever Gnode is running, even
            outside a call.
          </small>
        )}
        {setup.run && <FriendAction primary key={button} setup={setup} />}
        {peer && !current?.independent && !setup.paused && !web && (
          <button className="primary" onClick={() => useDirect(peer.key)}>
            Use Direct
          </button>
        )}
      </div>
      {setup.browserPeer && browserCall && (
        <div className="dmSetup">
          <strong>Calling a friend on Gnode Web?</strong>
          <small>
            Use TURN in Voice settings to keep your address private from the
            caller. If you both approve a direct call, your IP addresses may be
            visible to each other. Messages stay on this Network.
          </small>
          <label className="trustCheck">
            <input
              type="checkbox"
              checked={approvedFor === setup.browserPeer}
              onChange={(e) =>
                approve(e.target.checked ? setup.browserPeer : '')
              }
            />
            I trust {name} for this call only.
          </label>
          <button
            className="secondary"
            disabled={approvedFor !== setup.browserPeer}
            onClick={() => browserCall(setup.browserPeer)}
          >
            Start one-time direct call
          </button>
        </div>
      )}
      <p>
        Updated apps can call over Direct and invite friends to independent
        groups. Standalone web sessions still need a shared Network.
      </p>
      {!web && (
        <details>
          <summary>Set up a private Network</summary>
          <HostingGuide create={create} />
        </details>
      )}
    </div>
  )
}

function HostingGuide({ create }) {
  return (
    <div className="dmGuide">
      <p>
        Set up a Network together so you can keep messaging if another Network
        goes away. A private DM Network still exposes connecting IPs to its
        host. Ask a trusted third party to host if you want to keep your IPs
        private from each other.
      </p>
      <ol>
        <li>
          <strong>Create a private Network.</strong> Use Community hosting and
          leave public LAN joining off. Enable Internet invites if you’re on
          different networks.
        </li>
        <li>
          <strong>Invite only the people in this DM.</strong> Send each person a
          private invite. Use the same Gnode identities you use here and verify
          each other’s public keys.
        </li>
        <li>
          <strong>Share the hosting.</strong> Have the other members open
          Hosting, opt in and wait for “Ready to host”. Keep a synchronized host
          online and reachable. Bring the primary back regularly to renew
          access.
        </li>
        <li>
          <strong>Return to Direct messages.</strong> Select the new Network at
          the top of this conversation. Earlier messages stay on their original
          Networks.
        </li>
      </ol>
      <p>
        Only participants receive message keys. Hosts can still see membership
        and traffic timing. Hosting uses data, battery and storage.
      </p>
      <button className="primary" onClick={create}>
        <ShieldCheck />
        Create a Network
      </button>
    </div>
  )
}
