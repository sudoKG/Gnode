import resilience from '../core/resilience.cjs'
import './resilience.css'
export function Resilience({
  sharing,
  connected = true,
  standby,
  offline = [],
}) {
  if (!sharing) return null
  const { ready, score, label, hint } = resilience(
    sharing,
    connected,
    standby,
    offline,
  )
  return (
    <div className="gnResilience">
      <div>
        <strong>
          {offline.length ? 'Simulated resilience' : 'Network resilience'}
        </strong>
        <b>
          {score}
          <span> / 100</span>
        </b>
      </div>
      <div
        role="meter"
        aria-label="Network resilience"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
      >
        <i style={{ width: score + '%' }} />
      </div>
      <div>
        <strong>{label}</strong>
        {connected && !standby && <span>{ready} ready</span>}
      </div>
      <p>{hint}</p>
      <details>
        <summary>How scoring works</summary>
        <p>
          A live connection earns 25 points. The primary confirms up to three
          distinct member backups worth 40, 25 and 10 more. This measures
          redundancy. It cannot predict uptime or test outside connections.
        </p>
      </details>
    </div>
  )
}
