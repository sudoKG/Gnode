import { useEffect, useState } from 'react'
import { Compass, RefreshCw, Search } from 'lucide-react'
import { NetworkIcon } from './photo'
import communityPhoto from '../assets/community.webp'
import './directory.css'

export { communityPhoto }
export function Directory({ browse, join }) {
  const [data, setData] = useState(),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState(''),
    [error, setError] = useState(''),
    [pick, setPick] = useState()
  async function run(row) {
    setBusy(true)
    setError('')
    try {
      if (row) await join(row)
      else {
        setPick(null)
        setData(await browse())
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    run()
  }, [])
  const rows = data?.rows.filter((row) =>
    row.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <section className="discover">
      <div className="disIntro">
        <Compass size={30} />
        <div>
          <strong>Explore your connections</strong>
          <p>
            Find public Networks through online members of your Networks.
            Results show no member names.
          </p>
        </div>
      </div>
      <div className="disTools">
        <label>
          <Search size={17} />
          <input
            aria-label="Find a public Network"
            placeholder="Search by name"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPick(null)
            }}
          />
        </label>
        <button
          type="button"
          aria-label="Refresh directory"
          title="Refresh directory"
          disabled={busy}
          onClick={() => run()}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <small role="status">
        {busy && !pick
          ? 'Checking connected Networks…'
          : data &&
            (data.reached
              ? 'Searched ' +
                data.reached +
                ' connected Network' +
                (data.reached === 1 ? '' : 's')
              : 'No hosts responded. Connect to a Network and refresh to find more.')}
      </small>
      {error && <p role="alert">{error}</p>}
      {rows?.map((row) => (
        <div key={row.key} className="disCard">
          <div className="disLine">
            <NetworkIcon
              name={row.name}
              photo={row.community ? communityPhoto : null}
              size={44}
            />
            <div>
              <strong>{row.name}</strong>
              <small>
                {row.community
                  ? 'Default Network'
                  : row.members +
                    ' member' +
                    (row.members === 1 ? '' : 's')}{' '}
                · {row.key.slice(0, 8)}
              </small>
            </div>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setPick(pick === row ? null : row)}
            >
              {pick === row ? 'Cancel' : 'Join'}
            </button>
          </div>
          {pick === row && (
            <div>
              <p>
                Joining uses Internet discovery. The host can see your IP
                address and members can see your profile. This Network can
                appear in other members’ searches.{' '}
                {row.card &&
                  'A volunteer can let you join while the primary is offline. Membership is provisional until the primary returns.'}
              </p>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => run(row)}
              >
                Join Network
              </button>
            </div>
          )}
        </div>
      ))}
      {rows?.length === 0 && !busy && (
        <p>
          {filter
            ? 'No matches. Try a different name.'
            : 'No new public Networks found. Try again when more members are online.'}
        </p>
      )}
    </section>
  )
}
