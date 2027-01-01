import { useState } from 'react'
import { Network, Radio, Check } from 'lucide-react'
import './mesh.css'

export function MeshPolicy({ copies, change, disabled, delegation, delegate }) {
  return (
    <div className="gmPolicy">
      <label className="gmSwitch">
        <Network size={20} />
        <strong>Gnode Mesh</strong>
        <input
          aria-label="Gnode Mesh"
          type="checkbox"
          checked={!!copies}
          disabled={disabled}
          onChange={(e) => change(e.target.checked ? 2 : false)}
        />
      </label>
      <p>
        Share encrypted channel messages, file transfers and native call traffic
        with willing member hosts. Membership stays on the primary while it’s
        online.
      </p>
      {!!copies && (
        <>
          <div className="gmLabel">Copy target</div>
          <div className="gmOptions">
            {['Fast', 'Balanced', 'Resilient'].map((label, i) => (
              <button
                key={label}
                type="button"
                disabled={disabled}
                aria-pressed={copies === i + 1}
                onClick={() => change(i + 1)}
              >
                {label}
                <small>
                  {i + 1} {i ? 'copies' : 'copy'}
                </small>
              </button>
            ))}
          </div>
          <p>
            Includes the primary. Chat continues below target. All available
            backups still sync. A host can report storage without keeping its
            copy.
          </p>
          {delegate && (
            <>
              <label className="gmSwitch">
                <strong>Allow offline administration</strong>
                <input
                  type="checkbox"
                  checked={!!delegation}
                  disabled={disabled}
                  onChange={(e) => delegate(e.target.checked)}
                />
              </label>
              <p>
                While the primary is offline, existing admins can extend this
                hosting grant once by seven days and time out members for ten
                minutes. Host selection, roles and bans stay with the primary.
              </p>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Topology({ rows, via }) {
  const points = new Map(
    rows.map(({ key }, i) => {
      const a = (i * Math.PI * 2) / rows.length - Math.PI / 2
      return [key, { x: 100 + 73 * Math.cos(a), y: 100 + 73 * Math.sin(a) }]
    }),
  )
  return (
    <svg
      className="gmGraph"
      viewBox="0 0 200 200"
      role="img"
      aria-label="Primary and active volunteer links"
    >
      <circle
        cx="100"
        cy="100"
        r="73"
        fill="none"
        stroke="currentColor"
        strokeDasharray="2 5"
        opacity=".25"
      />
      {rows.map(({ key, user, links }) => {
        const { x, y } = points.get(key)
        return (
          <g key={key}>
            <line
              x1="100"
              y1="100"
              x2={x}
              y2={y}
              stroke="currentColor"
              opacity={user === via ? 1 : 0.35}
              strokeWidth={user === via ? 3 : 1.5}
            />
            {links
              .filter((k) => points.has(k) && k < key)
              .map((k) => (
                <line
                  key={k}
                  x1={x}
                  y1={y}
                  x2={points.get(k).x}
                  y2={points.get(k).y}
                  stroke="currentColor"
                  opacity=".65"
                />
              ))}
          </g>
        )
      })}
      <circle
        cx="100"
        cy="100"
        r="25"
        fill="var(--side,#111820)"
        stroke="currentColor"
        strokeWidth="2"
      />
      <text
        x="100"
        y="104"
        fill="currentColor"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
      >
        Main
      </text>
      {rows.map(({ key, user }, i) => {
        const { x, y } = points.get(key)
        return (
          <g key={key}>
            <circle
              cx={x}
              cy={y}
              r={rows.length > 16 ? 6 : 12}
              fill={user === via ? '#72f0bc' : 'currentColor'}
            />
            {rows.length <= 16 && (
              <text
                x={x}
                y={y + 4}
                fill="#0d1b22"
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
              >
                {i + 1}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

export function MeshPanel({
  pool,
  sharing,
  owner,
  name,
  save,
  online,
  administer,
}) {
  const mesh = pool?.mesh,
    policy = sharing?.mesh
  if (!policy || !mesh) return null
  const { rows, via, latest, serving } = mesh
  const copies = 1 + rows.filter((x) => x.stored).length
  const load = rows.reduce((sum, x) => sum + x.load, 0)
  return (
    <section className="gmPanel">
      <div className="gmTitle">
        <Radio size={18} /> Gnode Mesh{' '}
        <small>
          {!online
            ? 'Fallback'
            : via
              ? 'Routed'
              : serving
                ? 'Hosting'
                : 'Preview'}
        </small>
      </div>
      <div className="gmSummary">
        {!!rows.length && <Topology rows={rows} via={via} />}
        <div>
          <strong>
            {!online
              ? 'Primary unavailable'
              : via
                ? 'Via ' + name(via)
                : rows.length
                  ? rows.length +
                    ' active ' +
                    (rows.length === 1 ? 'host' : 'hosts')
                  : 'Waiting for volunteers'}
          </strong>
          <p>
            {online
              ? load + ' delivery connections'
              : mesh.links.length + ' local peer links'}
          </p>
          <p>
            {latest
              ? 'Latest post · ' +
                copies +
                ' / ' +
                policy.copies +
                ' copies reported'
              : 'Target · ' +
                policy.copies +
                (policy.copies === 1 ? ' copy' : ' copies')}
          </p>
          {latest > 0 && copies < policy.copies && (
            <small className="gmWarn">Below target · delivery continues</small>
          )}
        </div>
      </div>
      {!!rows.length && (
        <div className="gmList">
          {rows.map((row, i) => (
            <div key={row.key}>
              <span>{i + 1}</span>
              <b>{name(row.user)}</b>
              {row.stored && <Check size={14} aria-label="Copy acknowledged" />}
              <small>
                {row.load}/{row.slots} slots
                {row.pressure >= 4
                  ? ' · At capacity'
                  : row.pressure >= 2
                    ? ' · Conserving resources'
                    : ''}
                {row.files ? ' · File cache' : ''}
              </small>
            </div>
          ))}
        </div>
      )}
      {mesh.serving && (
        <p>
          {mesh.load} connected · {mesh.delivered} forwarded ·{' '}
          {mesh.links.length} peer links · {(mesh.sent / 1048576).toFixed(1)}{' '}
          MiB sent this session
        </p>
      )}
      {mesh.use && !pool.enabled && (
        <p>
          {via ? 'Setup ' + mesh.ping + ' ms · ' : ''}
          {mesh.received} received · {mesh.repaired} recovered from primary
        </p>
      )}
      {mesh.shared && (
        <p>
          Shared connection active &middot; {mesh.history} posts restored via
          Mesh
        </p>
      )}
      {!!mesh.awaiting && (
        <small className="gmWarn">
          Your recent posts awaiting copies · {mesh.awaiting}
        </small>
      )}
      {mesh.reserve && <p>Call backup ready with {name(mesh.reserve)}</p>}
      {!!mesh.migrations && (
        <p>Call handoffs this session &middot; {mesh.migrations}</p>
      )}
      {!!mesh.routedMedia && (
        <p>Call peers using Mesh &middot; {mesh.routedMedia}</p>
      )}
      {!!mesh.forwardedMedia && (
        <p>Encrypted media packets forwarded &middot; {mesh.forwardedMedia}</p>
      )}
      {!!(mesh.fileCopies || mesh.fileReads) && (
        <p>
          File chunks &middot; {mesh.fileCopies} replicated &middot;{' '}
          {mesh.fileReads} received via Mesh
        </p>
      )}
      {!online && mesh.admin && administer && (
        <OfflineActions {...{ mesh, name, administer }} />
      )}
      {mesh.paused && <small className="gmWarn">{mesh.paused}</small>}
      {save &&
        !owner &&
        (mesh.standard ? (
          <MeshControls
            key={[pool.enabled, mesh.use, mesh.slots, mesh.gateway].join('-')}
            mesh={mesh}
            enabled={pool.enabled}
            save={save}
          />
        ) : (
          <p>
            Mesh connections require Standard mode. Your privacy settings stay
            in effect.
          </p>
        ))}
    </section>
  )
}

function OfflineActions({ mesh, name, administer }) {
  const [target, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  async function run(action) {
    setBusy(true)
    try {
      await administer({ action, target })
      setStatus(
        action === 'renew'
          ? 'Hosting grant extended.'
          : 'Ten-minute timeout applied.',
      )
    } catch (e) {
      setStatus(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <strong>Offline administration</strong>
      <p>
        Hosting expires {new Date(mesh.expires).toLocaleString()}. Only devices
        with the same signed Network settings can apply these decisions.
      </p>
      <button
        type="button"
        className="gmSave"
        disabled={busy || mesh.extended}
        onClick={() => run('renew')}
      >
        {mesh.extended ? 'Grant extended' : 'Extend by seven days'}
      </button>
      {!!mesh.targets.length && (
        <>
          <label className="gmSlots">
            Member
            <select value={target} onChange={(e) => select(e.target.value)}>
              <option value="">Choose a member</option>
              {mesh.targets.map((u) => (
                <option value={u} key={u}>
                  {name(u)} ({u.slice(0, 6)})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="gmSave"
            disabled={busy || !mesh.targets.includes(target)}
            onClick={() => run('timeout')}
          >
            Time out for 10 minutes
          </button>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </>
  )
}
function MeshControls({ mesh, enabled, save }) {
  const [active, set] = useState(enabled ? !!mesh.slots : mesh.use)
  const [shared, setShared] = useState(!!mesh.gateway)
  const [slots, limit] = useState(mesh.slots || 12)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const next = {
    use: enabled ? mesh.use : active,
    gateway: !enabled && active && shared,
    slots: enabled && active ? Number(slots) : 0,
  }
  const dirty =
    next.use !== mesh.use ||
    next.slots !== mesh.slots ||
    next.gateway !== !!mesh.gateway
  return (
    <>
      <label className="gmSwitch">
        <strong>{enabled ? 'Serve Mesh traffic' : 'Use Mesh delivery'}</strong>
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => set(e.target.checked)}
        />
      </label>
      <p>
        {enabled
          ? 'Forward encrypted messages, call traffic and opted-in file copies for members. They can see your IP. Storage, hours and daily transfer limits still apply.'
          : 'Let a volunteer deliver encrypted channel messages, cached files and call traffic. Volunteers can see your IP address.'}
      </p>
      {!enabled && active && (
        <>
          <label className="gmSwitch">
            <strong>Share a host connection</strong>
            <input
              type="checkbox"
              checked={shared}
              onChange={(e) => setShared(e.target.checked)}
            />
          </label>
          <p>
            Route this Network session and missed posts through a volunteer.
            Your connection to the primary stays encrypted. The volunteer can
            see traffic timing and volume. Saving may reconnect you. Direct
            access remains available as a fallback.
          </p>
        </>
      )}
      {enabled && active && (
        <label className="gmSlots">
          Delivery slots
          <select value={slots} onChange={(e) => limit(e.target.value)}>
            {[1, 4, 8, 12, 24, 32, 48, 64].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {dirty && (
        <button
          type="button"
          className="gmSave"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await save(next)
            } catch (e) {
              warn(e.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Save on this device
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
