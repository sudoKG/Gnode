import { useEffect, useRef, useState } from 'react'
import { KeyRound, FileLock2, RotateCcw, ChevronRight } from 'lucide-react'
import './recovery.css'

export function Recovery({ s, run, close }) {
  const home = s.me ? 'home' : 'recover'
  const [page, setPage] = useState(home),
    [status, setStatus] = useState({}),
    [form, update] = useState({}),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(null)
  const job = useRef(0)
  const send = (action, data = {}) => run({ ...data, account: s.me, action })
  function go(next, fields = {}) {
    job.current++
    update(fields)
    fail('')
    setPreview(null)
    setBusy(false)
    setPage(next)
  }
  useEffect(() => {
    let active = true
    window.Phone?.secureRecovery?.(true)
    if (s.me)
      send('status')
        .then((v) => {
          if (active) setStatus(v)
        })
        .catch((e) => fail(e.message))
    return () => {
      active = false
      job.current++
      window.Phone?.secureRecovery?.(false)
      send('cancel').catch(() => {})
    }
  }, [s.me])
  useEffect(() => {
    if (['recover', 'home'].includes(page)) return
    const hide = () => {
      if (['save', 'read'].includes(page) && busy) return
      go(home)
      send('cancel').catch(() => {})
    }
    const hidden = () => {
      if (document.hidden) hide()
    }
    const timer = setTimeout(hide, 120000)
    window.addEventListener('background', hide)
    window.addEventListener('recovery-hide', hide)
    if (!window.Phone && ['words', 'confirm', 'phrase'].includes(page))
      window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('background', hide)
      window.removeEventListener('recovery-hide', hide)
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [page, busy])
  const change = (key, value) => update((v) => ({ ...v, [key]: value }))
  const secret = {
    autoCorrect: 'off',
    autoCapitalize: 'none',
    spellCheck: false,
    autoComplete: 'off',
  }
  const input = (key, label, type = 'password', max = 256) => (
    <label>
      {label}
      <input
        {...secret}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
        required
        type={type}
        value={form[key] || ''}
        onChange={(e) => change(key, e.target.value)}
        maxLength={max}
      />
    </label>
  )
  const toggle = (key, text) => (
    <label className="rcCheck">
      <input
        type="checkbox"
        checked={!!form[key]}
        onChange={(e) => change(key, e.target.checked)}
      />
      {text}
    </label>
  )
  const card = (key, Icon, title, description) => (
    <button type="button" className="rcCard" onClick={() => go(key)}>
      <Icon />
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <ChevronRight />
    </button>
  )
  const submit = (text) => (
    <button className="primary" disabled={busy}>
      {busy ? 'Working…' : text}
    </button>
  )
  async function perform(action) {
    if (busy) return
    if (action === 'words') return go('confirm')
    const request = ++job.current
    setBusy(true)
    fail('')
    try {
      const result = await send(
        action,
        action === 'confirm'
          ? { answers: form }
          : action === 'apply'
            ? { ...form, ticket: preview.ticket }
            : form,
      )
      if (request !== job.current || !result) return
      if (action === 'show') {
        setStatus((v) => ({ ...v, locked: true }))
        go('words', result)
      } else if (['read', 'phrase'].includes(action)) {
        go('apply')
        setPreview(result)
      } else if (action === 'apply') close()
      else {
        setStatus(result)
        go('home')
      }
    } catch (e) {
      if (request === job.current) fail(e.message)
    } finally {
      if (request === job.current) setBusy(false)
    }
  }
  const action = page === 'save' && form.daily ? 'schedule' : page
  const last = status.last
    ? new Date(status.last).toLocaleString()
    : 'No backup saved on this device'
  return (
    <form
      className="rc"
      onSubmit={(e) => {
        e.preventDefault()
        perform(action)
      }}
    >
      {page === 'home' && (
        <>
          <p>
            Keep a way back in before you uninstall Gnode or lose this device.
          </p>
          {card(
            'show',
            KeyRound,
            status.locked ? 'View recovery phrase' : 'Set up recovery phrase',
            status.confirmed
              ? '24 words · Confirmed on this device'
              : '24 words restore your account ID. Keep them offline.',
          )}
          {card('save', FileLock2, 'Back up account', last)}
          {status.auto && (
            <>
              <p role="status">
                {status.failed
                  ? 'Daily backup failed. Check folder access and free space.'
                  : 'Daily backups are on for this account.'}
              </p>
              <button
                disabled={busy}
                type="button"
                className="secondary"
                onClick={() => perform('stop')}
              >
                Stop daily backups
              </button>
            </>
          )}
          {card(
            'recover',
            RotateCcw,
            'Recover another account',
            'Keep your current accounts on this device.',
          )}
        </>
      )}
      {page === 'recover' && (
        <>
          <p>Choose what you saved. Gnode has no central password reset.</p>
          {card(
            'read',
            FileLock2,
            'Open account backup',
            'Restore a .gnode file saved on Android, Windows or Linux.',
          )}
          {card(
            'phrase',
            KeyRound,
            'Use 24 words',
            'Recover your public ID. Rejoin Networks by invite.',
          )}
        </>
      )}
      {page === 'show' && (
        <>
          <p>
            {status.locked
              ? 'Enter this device’s phrase password.'
              : 'Choose a password of at least 10 characters to protect the phrase screen on this device. You won’t need it to restore with the words.'}
          </p>
          {input('password', 'Phrase password')}
          {!status.locked && input('confirm', 'Confirm password')}
          {submit('Reveal 24 words')}
        </>
      )}
      {page === 'words' && (
        <>
          <p>
            Write these words down in order. Anyone with them can use your
            account. Never send them to anyone, including Gnode support.
          </p>
          <ol className="rcWords">
            {form.words.split(' ').map((w, i) => (
              <li key={i}>
                <small>{i + 1}</small>
                {w}
              </li>
            ))}
          </ol>
          <p>
            These words recover your identity only. Save a file for Networks,
            settings, history and hosting.
          </p>
          {submit('I’ve written them down')}
        </>
      )}
      {page === 'confirm' && (
        <>
          <p>Check your written copy before storing it somewhere safe.</p>
          {[3, 12, 21].map((i) => (
            <div key={i}>{input(i, 'Word ' + (i + 1), 'text', 12)}</div>
          ))}
          {submit('Confirm words')}
        </>
      )}
      {page === 'phrase' && (
        <>
          <p>
            Use your Gnode phrase only. You can choose a new display name and
            rejoin Networks with the same account ID.
          </p>
          {input('name', 'Display name', 'text', 32)}
          <label>
            24 recovery words
            <textarea
              {...secret}
              required
              maxLength={320}
              rows={5}
              value={form.words || ''}
              onChange={(e) => change('words', e.target.value)}
            />
          </label>
          {submit('Preview account')}
        </>
      )}
      {['read', 'save'].includes(page) && (
        <>
          <p>
            {page === 'read'
              ? 'Enter the password you used when saving this account file.'
              : 'Includes your identity, profile, Networks and preferences. Save outside the app, preferably on another device. Use at least 10 characters and keep the password separately. There is no reset.'}
          </p>
          {input('password', 'File password')}
          {page === 'save' && (
            <>
              {input('confirm', 'Confirm password')}
              {toggle('history', 'Include chat history and attachments')}
              {toggle(
                'hosting',
                'Include primary hosting keys and hosted history',
              )}
              {toggle('daily', 'Save daily to a folder')}
              <p>
                {form.daily
                  ? 'Saves now and once daily while this account is active. The backup key stays on this device. Remove old files yourself.'
                  : 'One encrypted file, up to 32 MiB.'}
              </p>
            </>
          )}
          {submit(
            page === 'read'
              ? 'Choose account file'
              : form.daily
                ? 'Choose backup folder'
                : 'Save account file',
          )}
        </>
      )}
      {page === 'apply' && preview && (
        <>
          <strong>{preview.name}</strong>
          <code>{preview.key}</code>
          <p>
            {preview.phrase
              ? 'Identity only. You’ll need to rejoin your Networks.'
              : new Date(preview.date).toLocaleString() +
                ' · ' +
                preview.networks +
                ' Networks · ' +
                preview.count +
                ' messages'}
          </p>
          {toggle('internet', 'Allow Internet connections for this account')}
          {!!preview.hosts && (
            <>
              {toggle(
                'hosting',
                'Resume primary hosting (' + preview.hosts + ')',
              )}
              <p>
                Stop the original hosts first. Restoring an old host can undo
                changes since the backup, including bans.
              </p>
            </>
          )}
          <p>
            Only open your own backups. Existing accounts stay on this device.
          </p>
          {submit('Restore account')}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {page !== home && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (preview) send('cancel').catch(() => {})
            go(['phrase', 'read', 'apply'].includes(page) ? 'recover' : home)
          }}
        >
          Back
        </button>
      )}
    </form>
  )
}
