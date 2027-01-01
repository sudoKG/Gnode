import { useState, useEffect } from 'react'
import { ShieldCheck, ShieldAlert } from 'lucide-react'
import { Sheet } from './community-tools'
const format = (b) =>
  b < 1024
    ? b + ' B'
    : b < 1048576
      ? (b / 1024).toFixed(1) + ' KiB'
      : (b / 1048576).toFixed(1) + ' MiB'
function since(ts) {
  if (!ts) return '—'
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000))
  return sec < 60
    ? sec + 's'
    : sec < 3600
      ? Math.floor(sec / 60) + ' min'
      : Math.floor(sec / 3600) + 'h ' + Math.floor((sec % 3600) / 60) + 'm'
}
export function Privacy({ net, route, call }) {
  const [open, show] = useState(false)
  const direct = call
    ? ['approved', 'trusted'].includes(route)
    : !!(net?.independent || net?.meta?.independent)
  const relay = route === 'turn'
  const via = net?.via
  const active = net?.pool?.active
  const host = net?.local
    ? 'Your device'
    : active
      ? 'Community host'
      : 'Network host'
  const online = net?.status === 'Connected'
  const title = !online
    ? 'Offline'
    : direct
      ? 'Direct'
      : relay
        ? 'TURN only'
        : host
  return (
    <>
      <button
        type="button"
        className="ctPrivacy"
        title={'Connection privacy · ' + title}
        aria-label={'Connection privacy · ' + title}
        onClick={() => show(true)}
      >
        {direct ? <ShieldAlert size={17} /> : <ShieldCheck size={17} />}
      </button>
      {open && (
        <Sheet title="Connection privacy" close={() => show(false)}>
          <strong>
            {call ? 'Call' : 'Messages'} · {title}
          </strong>
          {!online ? (
            <p>
              No active connection. A trusted volunteer may still have queued
              messages if you turned on offline Direct delivery.
            </p>
          ) : direct ? (
            <p>
              Direct access can expose your IP to{' '}
              {call
                ? 'everyone in this call'
                : 'your trusted contacts and discovery peers'}
              .{' '}
              {route === 'approved'
                ? 'Approval ends when you disconnect.'
                : 'Pause Direct in Manage trust to stop future direct connections.'}
            </p>
          ) : relay ? (
            <p>
              The TURN operator sees your IP. Gnode only sends relay candidates
              for this call. The Network chat connection is separate.
            </p>
          ) : (
            <p>
              {net?.local
                ? 'You host this Network and handle connections from members.'
                : via === 'Tor' || via === 'Relay'
                  ? 'The host sees the last relay address. The entry service can see your IP.'
                  : 'The active host can see your connection address, including when the person you are talking to is hosting.'}{' '}
              Other ordinary members receive encrypted traffic through the host.
            </p>
          )}
          {online && net?.pool?.mesh?.via && (
            <p>
              Mesh delivery is active. The selected volunteer and primary can
              see your connection address.
            </p>
          )}
          {online && !direct && !relay && (
            <small>
              {host}
              {via ? ' · ' + via : ''} ·{' '}
              {call ? 'Encrypted media' : 'Encrypted messages'}
            </small>
          )}
          <small>
            This describes the selected route. Previously approved Direct links
            can also run in the background.
          </small>
        </Sheet>
      )}
    </>
  )
}
export function Insights({ run, net, phone }) {
  const [s, S] = useState(),
    [limits, F] = useState(),
    [chosen, C] = useState([]),
    [confirm, A] = useState(false),
    [error, E] = useState(''),
    [note, N] = useState('')
  async function load(args) {
    try {
      const result = await run('insights', args)
      S(result)
      F((old) => old || result.limits)
      E('')
      if (args?.limits) N('Hosting limits saved on this device.')
      if (args?.clear) {
        N('Local copies cleared.')
        C([])
        A(false)
      }
    } catch (e) {
      E(e.message)
    }
  }
  useEffect(() => {
    load({})
  }, [])
  if (!s) return <p>{error || 'Measuring local data…'}</p>
  const metrics = [
    [
      'Connected for',
      net.status === 'Connected' ? since(s.connection) : 'Offline',
    ],
    ['Transport', s.via || '—'],
    ['Sent / received', format(s.tx) + ' / ' + format(s.rx)],
    ['Queued', s.unsent],
    ['Local history', format(s.cache)],
    ['Replica data', format(s.storage)],
    ['Primary data', format(s.primary)],
    ['Last copy received', s.replicated ? since(s.replicated) + ' ago' : '—'],
  ]
  if (s.hostTraffic)
    metrics.push(
      ['Hosting uptime', since(s.hostSince)],
      ['Host traffic', format(s.hostTraffic.rx + s.hostTraffic.tx)],
      ['Host connections', s.active],
    )
  return (
    <div className="nsStack">
      <h3>This device</h3>
      <div className="ctMetrics">
        {metrics.map(([k, v]) => (
          <div key={k} className="ctCard">
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <p>
        Traffic covers app frames this session. Storage counts encrypted events
        and excludes indexes and backups.
      </p>
      <button onClick={() => load({})}>Refresh measurements</button>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {!net.local && (
        <details className="ctVerify">
          <summary>Volunteer limits · {format(s.used)} today</summary>
          <p>
            Pause hosting outside these local hours or at a limit. Equal hours
            allow all day. Zero disables a limit. Transfer includes replica
            downloads and traffic served to members. Your own chat stays
            available through other hosts.
          </p>
          {s.reason && <strong>{s.reason}</strong>}
          {[
            ['start', 'Start hour (0–23)', 23],
            ['end', 'End hour (0–23)', 23],
            ['daily', 'Daily transfer (MiB)', 1048576],
            ['storage', 'Replica storage (MiB)', 1048576],
            ...(phone ? [['battery', 'Minimum battery (%)', 95]] : []),
          ].map(([k, title, max]) => (
            <label key={k}>
              {title}
              <input
                type="number"
                min="0"
                max={max}
                value={limits[k]}
                onChange={(e) => F({ ...limits, [k]: e.target.value })}
              />
            </label>
          ))}
          <button onClick={() => load({ limits })}>Save limits</button>
        </details>
      )}
      <details className="ctVerify">
        <summary>Manage cached media · {s.count} posts</summary>
        <p>
          Largest 100 channel attachments. Clearing removes the entire local
          post and caption from this device. DMs, hosted history, other devices
          and backups stay intact. History sync may restore a copy.
        </p>
        {s.files.map((f) => (
          <label key={f.id} className="ctCheck">
            <input
              type="checkbox"
              checked={chosen.includes(f.id)}
              onChange={(e) => {
                A(false)
                C(
                  e.target.checked
                    ? [...chosen, f.id]
                    : chosen.filter((id) => id !== f.id),
                )
              }}
            />
            {f.name} · {format(f.size)}
          </label>
        ))}
        <button
          disabled={!chosen.length}
          onClick={() => (confirm ? load({ clear: chosen }) : A(true))}
        >
          {confirm
            ? 'Confirm removal from this device'
            : 'Clear selected posts (' + chosen.length + ')'}
        </button>
      </details>
    </div>
  )
}
