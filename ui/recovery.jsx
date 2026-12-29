import { useEffect, useRef, useState } from 'react'
import {
  KeyRound,
  FileLock2,
  RotateCcw,
  ChevronRight,
  FileDown,
} from 'lucide-react'
import './recovery.css'

export function Recovery({ s, run, close }) {
  const web = !!window.gnode?.web,
    paired = web && !window.gnode.member
  const [message, report] = useState('')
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
    report('')
    setPreview(null)
    setBusy(false)
    setPage(next)
  }
  useEffect(() => {
    let active = true
    window.Phone?.secureRecovery?.(true)
    if (s.me && !paired)
      send('status')
        .then((v) => {
          if (active) setStatus(v)
        })
        .catch((e) => fail(e.message))
    return () => {
      active = false
      job.current++
      window.Phone?.secureRecovery?.(false)
      if (!paired) send('cancel').catch(() => {})
    }
  }, [s.me])
  useEffect(() => {
    if (['recover', 'home', 'export'].includes(page)) return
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
  const input = (
    key,
    label,
    type = 'password',
    max = web ? undefined : 256,
  ) => (
    <label>
      {label}
      <input
        {...secret}
        autoComplete={
          web && key === 'password'
            ? 'current-password'
            : type === 'password'
              ? 'new-password'
              : 'off'
        }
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
      } else if (action === 'export') {
        go('home')
        report('Data export requested. Check your downloads for a .json file.')
      } else if (action === 'apply') close()
      else {
        setStatus(result)
        go('home')
        if (web && action === 'save')
          report('Backup requested. Check your downloads for a .gnode file.')
        if (action === 'confirm') report('Recovery words confirmed.')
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
      {web && page === 'home' && (
        <>
          {message && <p role="status">{message}</p>}
          {paired ? (
            <p>
              This browser is paired with a desktop. For a backup or recovery
              words, open Settings → Profile → Account &amp; recovery on that
              computer. Your keys stay there.
            </p>
          ) : (
            <>
              <p>
                Save a copy of your web account before clearing browser data or
                switching devices.
              </p>
              {card(
                'save',
                FileLock2,
                'Back up account',
                status.last
                  ? 'Last download requested · ' + last
                  : 'Encrypted file for Web, Android, Windows and Linux',
              )}
              {card(
                'show',
                KeyRound,
                'View recovery phrase',
                status.confirmed
                  ? '24 words · Confirmed in this browser'
                  : 'Recover your ID with 24 words. Keep them offline.',
              )}
            </>
          )}
          {card(
            'export',
            FileDown,
            'Export my data',
            'Readable JSON for your records. Cannot restore an account.',
          )}
        </>
      )}
      {web && page === 'export' && (
        <>
          <strong>Export my data</strong>
          <p>
            Includes your public ID, profile, Network list and preferences.
            Excludes passwords, recovery words, private keys and attachments.
          </p>
          {!paired &&
            toggle(
              'includeMessages',
              'Include my sent message text and file names loaded in this tab, including DMs',
            )}
          <p>
            This JSON file is unencrypted. Anyone who opens it can read its
            contents. Store it privately.
          </p>
          {submit('Download JSON')}
        </>
      )}
      {web && !paired && page === 'save' && (
        <>
          <strong>Encrypted account backup</strong>
          <p>
            Your .gnode file includes your identity, profile, joined Networks
            and preferences. Use your current web password to restore. Keep it
            separate from this file.
          </p>
          <p>
            Choose Restore a web account in a new browser, or Recover account on
            Android, Windows or Linux 0.4.15+. Allow Internet access to
            reconnect.
          </p>
          <p>
            Chat history depends on available hosts. Unsent messages and
            attachments are excluded. Use Export my data for a readable copy of
            your own messages.
          </p>
          {submit('Download encrypted backup')}
        </>
      )}
      {!web && page === 'home' && (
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
                Stop scheduled backups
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
            {web
              ? 'Enter your web account password to reveal your 24 words. Make sure no one else can see your screen.'
              : status.locked
                ? 'Enter this device’s phrase password.'
                : 'Choose a password of at least 10 characters to protect the phrase screen on this device. You won’t need it to restore with the words.'}
          </p>
          {input('password', web ? 'Web account password' : 'Phrase password')}
          {!web && !status.locked && input('confirm', 'Confirm password')}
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
            These words recover your identity only.{' '}
            {web
              ? 'Save a file to keep your Network connections and preferences.'
              : 'Save a file for Networks, settings, history and hosting.'}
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
      {!web && ['read', 'save'].includes(page) && (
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
              {toggle('daily', 'Schedule encrypted backups to a folder')}
              {form.daily && (
                <select
                  aria-label="Backup interval"
                  value={form.interval || 1}
                  onChange={(e) => change('interval', Number(e.target.value))}
                >
                  <option value={1}>Daily</option>
                  <option value={3}>Every three days</option>
                  <option value={7}>Weekly</option>
                </select>
              )}
              <p>
                {form.daily
                  ? 'Choose a local or mounted network folder. Saves now and on schedule while this account is active. The backup key stays on this device. Remove old files yourself.'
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
