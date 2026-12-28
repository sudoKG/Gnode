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
  return inbox.paths.filter((p) =>
    ids.every((id) => inbox.contacts[id]?.keys.includes(p.key)),
  )
}
export function preferredPath(paths, last) {
  return (
    paths.find((p) => p.key === last && p.online && p.writable) ||
    paths.find((p) => p.independent && p.online) ||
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
export function InboxList({ inbox, me, active, open, start, unread = {} }) {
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
          const networks = inbox.paths.filter((n) => p.keys.includes(n.key))
          return (
            <button
              type="button"
              key={id}
              className="dmItem"
              aria-pressed={chosen}
              disabled={
                !chosen &&
                (selected.length >= 15 ||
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

export function Connections({
  paths,
  active,
  change,
  learn,
  me,
  room,
  social,
  allowed,
  ask,
}) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const ids = peers(room, me)
  const user = ids[0]
  const friend =
    ids.length === 1 &&
    social?.find((f) => f.accepted && (f.from === user || f.to === user))
  const offered =
    !friend?.linked &&
    !friend?.answer &&
    (friend?.offerBy || friend?.offer?.data.author)
  const peer = paths.find((p) => p.independent)
  const link = async () => {
    setBusy(true)
    fail('')
    try {
      await ask('friend', { user, action: 'link' })
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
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
              onClick={() => change(p.key)}
            >
              {p.key === active && <Check />}
              {p.name}
              {!p.online ? ' · Offline' : !p.writable ? ' · Read only' : ''}
            </button>
          ))}
        </div>
      </div>
      {!peer && friend && allowed && (
        <div className="dmRoute dmInvite">
          <span>
            {error ||
              (offered === me
                ? 'Waiting for your friend to enable direct messaging.'
                : 'Stay connected after leaving this Network. Direct connections can reveal your IP to friends.')}
          </span>
          {offered !== me && (
            <button disabled={busy} onClick={link}>
              {offered ? 'Accept direct DMs' : 'Enable direct DMs'}
            </button>
          )}
        </div>
      )}
      {peer && (
        <div className="dmRoute dmFriend">
          <ShieldCheck />
          <span>
            {current?.independent
              ? peer.online
                ? 'Connected directly · no shared Network needed'
                : 'Direct messages queue here until both friends connect.'
              : current
                ? 'Sending via ' + current.name
                : 'Choose a route above.'}
          </span>
          {paths.length === 2 && (
            <button onClick={learn}>Stay connected</button>
          )}
        </div>
      )}
      {!peer &&
        (paths.length <= 1 ? (
          <div className="dmWarning">
            <TriangleAlert aria-hidden="true" />
            <span>
              {paths.length
                ? 'This is your only shared Network. If you lose it, DMs stop until you reconnect.'
                : 'You no longer share a Network. You can read saved messages here.'}
            </span>
            <button onClick={learn}>Stay connected</button>
          </div>
        ) : (
          <div className="dmRoute">
            {current
              ? current.online && current.writable
                ? 'Sending via ' + current.name
                : 'Select an available Network above to send now.'
              : 'Choose a shared Network above to continue.'}
          </div>
        ))}
    </div>
  )
}

export function HostingGuide({ create }) {
  return (
    <div className="dmGuide">
      <p>
        Set up a Network together so you can keep messaging if another Network
        goes away.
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
