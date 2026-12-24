import { useEffect, useState } from 'react'
import { ArrowUpCircle, Download, X } from 'lucide-react'
import './update-banner.css'

import { version as installed } from '../package.json'
export function UpdateSettings({ request, mobile, calling, notify, offline }) {
  const [result, set] = useState({})
  const check = async () => {
    set({ busy: true })
    try {
      const version = await request('checkUpdate', { manual: true })
      set(version ? { version } : { note: 'You’re up to date.' })
    } catch (e) {
      set({ note: e.message || 'Could not check for updates.' })
    }
  }
  return (
    <section className="updateSettings">
      <div>
        <strong>Gnode {installed}</strong>
        <button
          type="button"
          className="secondary"
          onClick={check}
          disabled={offline || result.busy}
        >
          {result.busy ? 'Checking…' : 'Check for updates'}
        </button>
      </div>
      <small role="status">
        {offline
          ? 'Enable standard Internet access in Connections to check GitHub.'
          : result.note ||
            (!result.version &&
              'Checks GitHub for a newer version for this device.')}
      </small>
      {result.version && (
        <UpdateBanner
          {...{ mobile, calling, notify, request }}
          manual={result.version}
        />
      )}
    </section>
  )
}
export function UpdateBanner({
  request,
  mobile = false,
  calling,
  notify,
  manual,
}) {
  const [version, setVersion] = useState(manual || null)
  const [progress, P] = useState(null)
  const [failed, F] = useState(false)
  useEffect(() => {
    if (!mobile) return window.gnode.on('updateProgress', P)
    const listener = (e) => P(e.detail)
    window.addEventListener('updateProgress', listener)
    return () => window.removeEventListener('updateProgress', listener)
  }, [mobile])
  useEffect(() => {
    if (manual) return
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
  }, [request, manual])

  if (!version) return null
  return (
    <div className="updateBanner" role="status">
      <ArrowUpCircle size={17} aria-hidden="true" />
      <strong>Gnode {version} is available</strong>
      <button
        type="button"
        className="viewRelease"
        disabled={progress !== null}
        title={
          mobile
            ? 'Install with Android'
            : 'Gnode will restart to finish updating'
        }
        onClick={async () => {
          if (calling) return notify('Leave your call before updating Gnode.')
          F(false)
          P(0)
          try {
            const message = await request('installUpdate', {
              value: version,
              manual: !!manual,
            })
            if (mobile) Phone.installUpdate()
            else if (message) notify(message)
          } catch {
            F(true)
            notify('Could not verify or install the update. Please try again.')
          } finally {
            P(null)
          }
        }}
      >
        {progress !== null
          ? progress === 100
            ? 'Installing…'
            : progress + '%'
          : failed
            ? 'Retry'
            : 'Update now'}{' '}
        <Download size={15} aria-hidden="true" />
      </button>
      {!manual && (
        <button
          type="button"
          disabled={progress !== null}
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
      )}
    </div>
  )
}
