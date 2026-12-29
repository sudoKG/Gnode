import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { Scan } from '../android/scan'
import { FolderPlus, FolderOpen, Folder, Flag, ShieldCheck } from 'lucide-react'
import './community-tools.css'
export function Sheet({ title, close, children }) {
  return createPortal(
    <div
      className="ctShade"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
    >
      <section
        role="dialog"
        aria-label={title}
        aria-modal="true"
        className="ctSheet"
      >
        <header>
          <h3>{title}</h3>
          <button aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  )
}
export function Rail({ list, folders = [], save, unread, children }) {
  const [edit, set] = useState(null),
    [error, fail] = useState('')
  const valid = Array.isArray(folders)
    ? folders.filter((f) => f?.id && Array.isArray(f.keys))
    : []
  const lookup = (n) => valid.find((f) => f.keys.includes(n.key))
  const emitted = new Set()
  const update = (f) => save(valid.map((v) => (v.id === f.id ? f : v)))
  const folder = (f) => (
    <div key={f.id} className="ctGroup" style={{ '--folder': f.color }}>
      <button
        className="ctFolder"
        data-sort="network"
        data-item={'folder:' + f.id}
        aria-label={f.name}
        title={f.name}
        aria-expanded={!f.closed}
        onClick={() => update({ ...f, closed: !f.closed })}
        onContextMenu={(e) => {
          e.preventDefault()
          set(f)
        }}
      >
        {f.closed ? <Folder /> : <FolderOpen />}
        <small>{f.name}</small>
        {f.closed &&
          f.keys.some((id) =>
            Object.keys(unread || {}).some(
              (k) => k.startsWith(id) && unread[k],
            ),
          ) && <i className="unreadDot" />}
      </button>
      {!f.closed && list.filter((n) => lookup(n) === f).map(children)}
    </div>
  )
  return (
    <>
      {list.map((n) => {
        const f = lookup(n)
        if (!f) return children(n)
        if (emitted.has(f.id)) return null
        emitted.add(f.id)
        return folder(f)
      })}
      {valid.filter((f) => !emitted.has(f.id)).map(folder)}
      <button
        title="Manage Network folders"
        aria-label="Manage Network folders"
        className="ctAdd"
        onClick={() => {
          fail('')
          set({ name: '', keys: [], color: '#59dafa' })
        }}
      >
        <FolderPlus size={19} />
      </button>
      {edit && (
        <Sheet title="Network folders" close={() => set(null)}>
          <div className="ctWrap">
            {valid.map((f) => (
              <button key={f.id} onClick={() => set(f)}>
                {f.name}
              </button>
            ))}
            <button
              onClick={() => set({ name: '', keys: [], color: '#59dafa' })}
            >
              + New
            </button>
          </div>
          <label>
            Folder name
            <input
              autoFocus
              maxLength={28}
              value={edit.name}
              onChange={(e) => set({ ...edit, name: e.target.value })}
            />
          </label>
          <label>
            Color
            <input
              type="color"
              value={edit.color}
              onChange={(e) => set({ ...edit, color: e.target.value })}
            />
          </label>
          <p>Choose Networks here or drag a bubble onto a folder.</p>
          {list.map((n) => (
            <label key={n.key} className="ctCheck">
              <input
                type="checkbox"
                checked={edit.keys.includes(n.key)}
                onChange={(e) =>
                  set({
                    ...edit,
                    keys: e.target.checked
                      ? [...edit.keys, n.key]
                      : edit.keys.filter((k) => k !== n.key),
                  })
                }
              />
              {n.meta?.name || n.name || n.label || n.key}
            </label>
          ))}
          <button
            className="primary"
            disabled={!edit.name.trim()}
            onClick={async () => {
              try {
                const f = {
                  ...edit,
                  name: edit.name.trim(),
                  id: edit.id || crypto.randomUUID(),
                }
                const next = valid
                  .filter((v) => v.id !== f.id)
                  .map((v) => ({
                    ...v,
                    keys: v.keys.filter((k) => !f.keys.includes(k)),
                  }))
                await save([...next, f])
                set(null)
              } catch (e) {
                fail(e.message)
              }
            }}
          >
            Save folder
          </button>
          {edit.id && (
            <button
              onClick={async () => {
                await save(valid.filter((v) => v.id !== edit.id))
                set(null)
              }}
            >
              Remove folder and keep Networks
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </>
  )
}
export function moveToFolder(folders, id, target) {
  return folders.map((f) => ({
    ...f,
    keys: [
      ...f.keys.filter((k) => k !== id),
      ...(f.id === target.slice(7) ? [id] : []),
    ],
  }))
}
export function VerifyIdentity({ me, user }) {
  const [qr, set] = useState(''),
    [scan, show] = useState(false),
    [test, compare] = useState('')
  const panel = useRef()
  const code = 'gnode://verify/' + [me, user].sort().join('/')
  const [value, write] = useState('')
  useEffect(() => {
    let active = true
    QRCode.toDataURL(code, { width: 220, margin: 3 })
      .then((url) => {
        if (active) set(url)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [code])
  if (!me || !user || me === user) return null
  return (
    <details
      className="ctVerify"
      ref={panel}
      onToggle={(e) => {
        if (!e.currentTarget.open) show(false)
      }}
    >
      <summary>
        <ShieldCheck size={16} /> Verify identity
      </summary>
      <p>
        Open each other’s profile and scan in person or compare codes over a
        separate trusted channel. This checks the two public account IDs.
      </p>
      {qr && <img src={qr} width="188" alt="Both public account IDs" />}
      <code>{code}</code>
      <input
        aria-label="Verification code"
        placeholder="Paste their code"
        value={value}
        onChange={(e) => {
          write(e.target.value)
          compare(e.target.value.trim())
        }}
      />
      <button type="button" onClick={() => show(true)}>
        Scan verification QR
      </button>
      {scan &&
        createPortal(
          <div className="ctShade">
            <Scan
              verify
              back={() => show(false)}
              accept={(s) => {
                compare(s)
                show(false)
              }}
            />
          </div>,
          panel.current?.closest('dialog[open]') || document.body,
        )}
      {test && (
        <strong role="status">
          {test === code
            ? 'Account IDs match'
            : 'Different IDs · Do not trust this connection'}
        </strong>
      )}
    </details>
  )
}
export function ReportButton({ message, send, done }) {
  const [open, show] = useState(false),
    [note, set] = useState(''),
    [error, fail] = useState(''),
    [busy, B] = useState(false)
  return (
    <>
      <button
        className="ctReport"
        title="Report message"
        aria-label="Report message"
        onClick={() => show(true)}
      >
        <Flag size={16} /> Report
      </button>
      {open && (
        <Sheet title="Report message" close={() => show(false)}>
          <p>
            Your ID, the post reference, your reason and the excerpt below will
            be sent to this Network’s current owner and admins.
          </p>
          <blockquote>
            {(message.text || message.file?.name || 'Attachment only').slice(
              0,
              800,
            )}
          </blockquote>
          <label>
            Reason
            <textarea
              autoFocus
              maxLength={500}
              value={note}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={busy || !note.trim()}
            onClick={async () => {
              B(true)
              try {
                await send({ id: message.id, note })
                show(false)
                done()
              } catch (e) {
                fail(e.message)
              } finally {
                B(false)
              }
            }}
          >
            Send report
          </button>
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </>
  )
}
export function Courier({ mail, save }) {
  const [host, H] = useState(!!mail?.host),
    [via, V] = useState(mail?.via || ''),
    [status, S] = useState('')
  if (!mail) return null
  return (
    <details className="ctVerify">
      <summary>Offline Direct delivery</summary>
      <p>
        Choose a trusted mutual friend as a temporary host. Both people must
        select the same volunteer. The volunteer sees sender and recipient IDs,
        sizes and timing. Messages stay encrypted.
      </p>
      <label>
        Send and receive through
        <select value={via} onChange={(e) => V(e.target.value)}>
          <option value="">Disabled</option>
          {mail.contacts.map((c) => (
            <option key={c.user} value={c.user}>
              {c.name} · {c.ready ? 'Available' : 'Unconfirmed'} ·{' '}
              {c.user.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label className="ctCheck">
        <input
          type="checkbox"
          checked={host}
          onChange={(e) => H(e.target.checked)}
        />
        Volunteer for my trusted friends
      </label>
      <p>
        Up to 64 envelopes for 24 hours. Small one-to-one messages only. A
        queued message can still arrive after local discard. Turning off hosting
        clears the {mail.count} envelopes held here.
      </p>
      <button
        type="button"
        onClick={async () => {
          try {
            await save({ via, host })
            S('Delivery preferences saved')
          } catch (e) {
            S(e.message)
          }
        }}
      >
        Apply delivery preferences
      </button>
      <small role="status">{status}</small>
    </details>
  )
}
export function Moderation({ m, send, request, disabled }) {
  const [form, F] = useState(() => ({
    ...m.community?.filter,
    words: m.community?.filter?.words?.join(', ') || '',
    mentions: m.community?.filter?.mentions || 0,
    burst: m.community?.burst || 0,
  }))
  const [rows, R] = useState([]),
    [error, fail] = useState('')
  async function refresh() {
    try {
      R(await request('reports', {}))
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    if (!disabled) refresh()
  }, [m.reports, disabled])
  return (
    <div className="nsStack">
      <h3>AutoMod</h3>
      <p>
        Applies to member posts in channels. The host enforces posting speed.
        Updated clients filter encrypted content locally, so modified clients
        can bypass outgoing checks. Admins can review unfiltered posts.
      </p>
      <label>
        Blocked words or phrases
        <textarea
          maxLength={1200}
          placeholder="Separate phrases with commas"
          value={form.words}
          onChange={(e) => F({ ...form, words: e.target.value })}
        />
      </label>
      <label className="ctCheck">
        <input
          type="checkbox"
          checked={!!form.invites}
          onChange={(e) => F({ ...form, invites: e.target.checked })}
        />
        Block Gnode and Discord invite links
      </label>
      {[
        ['mentions', 'Mentions per post'],
        ['burst', 'Posts per 10 seconds'],
      ].map(([k, label]) => (
        <label key={k}>
          {label}
          <select
            value={form[k]}
            onChange={(e) => F({ ...form, [k]: Number(e.target.value) })}
          >
            {[0, 3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n || 'Unlimited'}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button
        className="primary"
        disabled={disabled}
        onClick={() => send('automod', form)}
      >
        Save AutoMod
      </button>
      <h3>Member reports · {rows.length}</h3>
      <p>
        Excerpts come from the reporter. Check the original before taking action
        in Members.
      </p>
      {error && <p role="alert">{error}</p>}
      {!rows.length && !error && <p>No open reports</p>}
      {rows.map((r) => (
        <article className="ctCard" key={r.id}>
          {r.locked ? (
            <p>Encrypted for previous moderators.</p>
          ) : (
            <>
              <strong>
                {m.members[r.author]?.name || r.author} · #
                {m.channels.find((c) => c.id === r.room)?.name || 'restricted'}
              </strong>
              <small>
                Reported by {m.members[r.by]?.name || r.by} ·{' '}
                {new Date(r.time).toLocaleString()}
              </small>
              <blockquote>{r.excerpt}</blockquote>
              <p>{r.note}</p>
            </>
          )}
          <button
            disabled={disabled}
            onClick={() => send('resolveReport', { id: r.id }, refresh)}
          >
            Resolve report
          </button>
        </article>
      ))}
    </div>
  )
}
