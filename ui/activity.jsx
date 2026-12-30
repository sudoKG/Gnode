import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Inbox,
  Settings2,
  BellOff,
  AtSign,
  Reply,
  Mail,
  UserPlus,
  PhoneIncoming,
  PhoneMissed,
  Calendar,
  EyeOff,
  ChevronRight,
  CheckCheck,
  Trash2,
  ArrowLeft,
} from 'lucide-react'
import { ToolWindow, Toggle } from './tool-window'
import { playTone } from './tones'
import './studio.css'
export function Activity({ state, call, visit, accept, save, room }) {
  const [open, show] = useState(false),
    [dismiss, skip] = useState(''),
    [clock, tick] = useState(Date.now()),
    previous = useRef(),
    handled = useRef(new Set())
  const prefs = state.prefs || {},
    rows = state.activity || [],
    missed = prefs.missed || []
  const ring = rows.find(
    (r) =>
      r.kind === 'Incoming call' &&
      !call &&
      !prefs.muted?.includes(r.room) &&
      !(prefs.mutedUntil?.[r.room] > clock) &&
      prefs.alerts !== false &&
      prefs.dmAlerts !== false &&
      !prefs.streamer &&
      state.profile?.presence !== 'busy',
  )
  const current = ring?.id
  const event = rows.find(
    (r) =>
      r.kind === 'Event' &&
      clock >= r.time - 300000 &&
      clock < r.time + 60000 &&
      !handled.current.has(r.id) &&
      !prefs.streamer &&
      prefs.alerts !== false,
  )
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const old = previous.current
    if (
      old &&
      old.id !== current &&
      !call &&
      old.id !== dismiss &&
      !prefs.streamer
    )
      save({
        missed: [
          { ...old, kind: 'Missed call', time: Date.now() },
          ...missed,
        ].slice(0, 30),
      })
    previous.current = ring
    skip('')
  }, [current])
  useEffect(() => {
    if (!current || dismiss === current) return
    const sound = () => playTone('orbit')
    sound()
    const repeat = setInterval(sound, 3100),
      end = setTimeout(() => {
        clearInterval(repeat)
        skip(current)
        save({
          missed: [
            { ...ring, kind: 'Missed call', time: Date.now() },
            ...missed,
          ].slice(0, 30),
        })
      }, 30000)
    return () => {
      clearInterval(repeat)
      clearTimeout(end)
    }
  }, [current, dismiss])
  const all = [...rows, ...missed]
  return (
    <>
      <button
        title="Activity inbox"
        aria-label="Activity inbox"
        className="gnInbox"
        onClick={() => show(true)}
      >
        <Inbox />
        {!!all.length && !prefs.streamer && (
          <b>{all.length > 99 ? '99+' : all.length}</b>
        )}
      </button>
      {ring && current !== dismiss
        ? createPortal(
            <aside className="gnRinging" role="alert">
              <strong>{ring.name} is calling</strong>
              <small>{ring.network}</small>
              <div>
                <button
                  className="primary"
                  onClick={() => {
                    skip(current)
                    accept(ring)
                  }}
                >
                  Accept
                </button>
                <button onClick={() => skip(current)}>Decline</button>
              </div>
            </aside>,
            document.body,
          )
        : event
          ? createPortal(
              <aside className="gnRinging">
                <b>{event.detail}</b>
                <small>
                  {event.network} · {new Date(event.time).toLocaleTimeString()}
                </small>
                <button
                  onClick={() => {
                    handled.current.add(event.id)
                    tick(Date.now())
                  }}
                >
                  Dismiss
                </button>
              </aside>,
              document.body,
            )
          : null}
      {open && (
        <InboxPanel
          {...{ prefs, missed, room, save, visit, clock, all }}
          close={() => show(false)}
        />
      )}
    </>
  )
}

const types = {
  Mention: [AtSign, 'Messages', 'mentioned you'],
  Reply: [Reply, 'Messages', 'replied to you'],
  Message: [Mail, 'Messages', 'sent you a message'],
  'Friend request': [UserPlus, 'Requests', 'sent a friend request'],
  'Incoming call': [PhoneIncoming, 'Calls', 'is calling'],
  'Missed call': [PhoneMissed, 'Calls', 'called you'],
  Event: [Calendar, 'Events', ''],
}
const forever = 8640000000000000
function InboxPanel({ prefs, missed, room, save, visit, clock, all, close }) {
  const [filter, setFilter] = useState('All'),
    [settings, configure] = useState(false)
  const until = prefs.muted?.includes(room)
    ? forever
    : prefs.mutedUntil?.[room] || 0
  const muted = until > clock
  const items = all.filter(
    (r) => filter === 'All' || types[r.kind]?.[1] === filter,
  )
  const groups = [
    ['Incoming calls', items.filter((r) => r.kind === 'Incoming call')],
    ['Friend requests', items.filter((r) => r.kind === 'Friend request')],
    [
      'Events',
      items.filter((r) => r.kind === 'Event').sort((a, b) => a.time - b.time),
    ],
    [
      'Recent',
      items
        .filter(
          (r) => !['Incoming call', 'Friend request', 'Event'].includes(r.kind),
        )
        .sort((a, b) => b.time - a.time),
    ],
  ]
  function mute(minutes) {
    save({
      mutedUntil: {
        ...prefs.mutedUntil,
        [room]:
          minutes === Infinity
            ? forever
            : minutes
              ? Date.now() + minutes * 60000
              : 0,
      },
      muted: (prefs.muted || []).filter((k) => k !== room),
    })
  }
  const actions = (
    <button
      className="gnBare"
      aria-label={settings ? 'Back to activity' : 'Notification settings'}
      title={settings ? 'Back to activity' : 'Notification settings'}
      onClick={() => configure(!settings)}
    >
      {settings ? <ArrowLeft /> : <Settings2 />}
    </button>
  )
  return (
    <ToolWindow
      title="Activity inbox"
      kind="gnInboxWindow"
      icon={Inbox}
      close={close}
      actions={actions}
    >
      {settings ? (
        <div className="gnFeed">
          <h3>Notification settings</h3>
          <Toggle
            checked={!!prefs.streamer}
            onChange={(e) => save({ streamer: e.target.checked })}
          >
            Streamer mode<small>Silence alerts and hide inbox details.</small>
          </Toggle>
          {room && (
            <section className="gnSection">
              <h4>Mute this conversation</h4>
              <p role="status">
                {muted
                  ? until === forever
                    ? 'Muted until resumed'
                    : 'Muted until ' + new Date(until).toLocaleString()
                  : 'No timer'}
              </p>
              <div className="gnDurations">
                {[
                  [15, '15 min'],
                  [60, '1 hour'],
                  [480, '8 hours'],
                  [Infinity, 'Until resumed'],
                ].map(([minutes, name]) => (
                  <button key={name} onClick={() => mute(minutes)}>
                    {name}
                  </button>
                ))}
              </div>
              {muted && (
                <button className="primary" onClick={() => mute(0)}>
                  Resume
                </button>
              )}
            </section>
          )}
          {!!missed.length && (
            <button onClick={() => save({ missed: [] })}>
              <Trash2 />
              Clear call history
            </button>
          )}
        </div>
      ) : prefs.streamer ? (
        <div className="gnQuiet">
          <EyeOff />
          <h4>Streamer mode is on</h4>
          <p>Alerts are silent and your activity is hidden.</p>
          <button onClick={() => configure(true)}>Manage notifications</button>
        </div>
      ) : (
        <>
          <div className="gnFilters" aria-label="Filter activity">
            {['All', 'Messages', 'Calls', 'Requests', 'Events'].map((name) => (
              <button
                key={name}
                onClick={() => setFilter(name)}
                aria-pressed={filter === name}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="gnFeed" key={filter}>
            {!items.length && (
              <div className="gnQuiet">
                <CheckCheck />
                <h3>
                  {filter === 'All'
                    ? "You're caught up."
                    : 'No ' + filter.toLowerCase()}
                </h3>
                <p>
                  {
                    {
                      All: 'Mentions, replies, messages and call activity will appear here.',
                      Messages:
                        'Mentions, replies and direct messages will appear here.',
                      Calls: 'Incoming and missed calls will appear here.',
                      Requests: 'New friend requests will appear here.',
                      Events: 'Events you join will appear here.',
                    }[filter]
                  }
                </p>
              </div>
            )}
            {groups.map(([heading, rows]) =>
              rows.length ? (
                <section key={heading} className="gnGroup">
                  <h4>
                    {heading}
                    <span>{rows.length}</span>
                  </h4>
                  {rows.map((r, i) => {
                    const [Icon, , action] = types[r.kind] || [
                      Inbox,
                      'Messages',
                      r.kind,
                    ]
                    return (
                      <button
                        className="gnItem"
                        key={r.id + ':' + i}
                        onClick={() => {
                          visit(r)
                          close()
                        }}
                      >
                        <span
                          className="gnKind"
                          data-kind={r.kind}
                          title={r.kind}
                        >
                          <Icon />
                        </span>
                        <span className="gnWho">
                          <span>
                            <b>{r.detail || r.name}</b> {action}
                          </span>
                          <small>
                            {r.network}
                            {r.kind === 'Missed call' ? ' · Missed call' : ''}
                          </small>
                        </span>
                        {r.time > 0 &&
                          Number.isFinite(new Date(r.time).getTime()) && (
                            <time
                              dateTime={new Date(r.time).toISOString()}
                              title={new Date(r.time).toLocaleString()}
                            >
                              {new Date(r.time).toLocaleString(undefined, {
                                ...(new Date(r.time).toDateString() !==
                                new Date(clock).toDateString()
                                  ? { month: 'short', day: 'numeric' }
                                  : {}),
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </time>
                          )}
                        <ChevronRight />
                      </button>
                    )
                  })}
                </section>
              ) : null,
            )}
          </div>
          {room && (
            <button className="gnMuteLink" onClick={() => configure(true)}>
              <BellOff />
              {muted ? 'Conversation muted' : 'Mute this conversation'}
              <ChevronRight />
            </button>
          )}
        </>
      )}
    </ToolWindow>
  )
}
