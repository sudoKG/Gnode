import { useEffect, useState } from 'react'
import { ArrowUpCircle, ArrowUpRight, X } from 'lucide-react'
import './update-banner.css'

export function UpdateBanner({ request, openRelease, notify }) {
  const [version, setVersion] = useState(null)
  useEffect(() => {
    let active = true
    const refresh = async () => {
      if (document.hidden) return
      try {
        const latest = await request('checkUpdate')
        if (active) setVersion(latest)
      } catch {
        // An unavailable update service must never interrupt chat.
      }
    }
    refresh()
    const timer = setInterval(refresh, 15 * 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [request])

  if (!version) return null
  return (
    <div className="updateBanner" role="status">
      <ArrowUpCircle size={17} aria-hidden="true" />
      <strong>Gnode {version} is available</strong>
      <button
        className="viewRelease"
        onClick={async () => {
          try {
            await openRelease(version)
          } catch {
            notify('Could not open the release on GitHub.')
          }
        }}
      >
        View release <ArrowUpRight size={15} aria-hidden="true" />
      </button>
      <button
        className="hideRelease"
        aria-label="Dismiss update"
        title="Hide this version"
        onClick={() => {
          setVersion(null)
          request('dismissUpdate', { value: version }).catch(() =>
            notify('Could not save your update preference.'),
          )
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
