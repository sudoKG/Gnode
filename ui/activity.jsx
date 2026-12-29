import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Inbox } from 'lucide-react'
import { Sheet } from './community-tools'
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
        {!!all.length && <b>{all.length}</b>}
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
        <Sheet title="Activity inbox" close={() => show(false)}>
          <div className="gnTools">
            <label>
              <input
                type="checkbox"
                checked={!!prefs.streamer}
                onChange={(e) => save({ streamer: e.target.checked })}
              />
              Streamer mode · silence alerts and conceal inbox details
            </label>
            {room && (
              <details>
                <summary>Mute this conversation</summary>
                {[
                  [15, '15 min'],
                  [60, '1 hour'],
                  [480, '8 hours'],
                  [Infinity, 'Until resumed'],
                  [0, 'Resume'],
                ].map(([minutes, name]) => (
                  <button
                    key={minutes}
                    onClick={() =>
                      save({
                        mutedUntil: {
                          ...prefs.mutedUntil,
                          [room]:
                            minutes === Infinity
                              ? 8640000000000000
                              : minutes
                                ? Date.now() + minutes * 60000
                                : 0,
                        },
                        muted: (prefs.muted || []).filter((k) => k !== room),
                      })
                    }
                  >
                    {name}
                  </button>
                ))}
                <p>
                  {prefs.mutedUntil?.[room] === 8640000000000000
                    ? 'Muted until resumed'
                    : prefs.mutedUntil?.[room] > Date.now()
                      ? 'Muted until ' +
                        new Date(prefs.mutedUntil[room]).toLocaleString()
                      : 'No timer'}
                </p>
              </details>
            )}
            {missed.length > 0 && (
              <button onClick={() => save({ missed: [] })}>
                Clear call history
              </button>
            )}
            {!all.length && <p>You're caught up.</p>}
            {!prefs.streamer &&
              all.map((r, i) => (
                <button
                  className="gnEntry"
                  key={i}
                  onClick={() => {
                    visit(r)
                    show(false)
                  }}
                >
                  <b>
                    {r.kind} · {r.detail || r.name}
                  </b>
                  <small>
                    {r.network}{' '}
                    {r.time ? new Date(r.time).toLocaleString() : ''}
                  </small>
                </button>
              ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
