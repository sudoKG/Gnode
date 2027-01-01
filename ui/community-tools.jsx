import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { Scan } from '../android/scan'
import { NetworkIcon } from './photo'
import {
  Plus,
  Check,
  Pipette,
  Search,
  Trash2,
  FolderPlus,
  FolderOpen,
  Folder,
  Flag,
  ShieldCheck,
} from 'lucide-react'
import './community-tools.css'
export function Sheet({ title, close, children, className = '' }) {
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
        className={('ctSheet ' + className).trim()}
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
  const [edit, set] = useState(null)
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
        onClick={() => set(emptyFolder())}
      >
        <FolderPlus size={19} />
      </button>
      {edit && (
        <FolderEditor
          initial={edit}
          list={list}
          folders={valid}
          save={save}
          close={() => set(null)}
        />
      )}
    </>
  )
}
const swatches = {
  Cyan: '#59dafa',
  Blue: '#749bff',
  Violet: '#b19aff',
  Rose: '#ff8eb2',
  Orange: '#ffab69',
  Gold: '#f5d570',
  Mint: '#51e6b5',
}
const emptyFolder = () => ({ name: '', keys: [], color: swatches.Cyan })
function FolderEditor({ initial, folders, list, save, close }) {
  const [draft, set] = useState(initial)
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const input = useRef(null)
  const change = (f) => {
    set(f)
    search('')
    fail('')
    input.current?.focus()
  }
  const title = (n) => n.meta?.name || n.name || n.label || n.key
  const rows = list.filter((n) =>
    (title(n) + ' ' + n.key).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const toggle = (key, checked) =>
    set((old) => ({
      ...old,
      keys: checked ? [...old.keys, key] : old.keys.filter((k) => k !== key),
    }))
  async function commit(remove) {
    if (busy || (!remove && !draft.name.trim())) return
    lock(true)
    try {
      const f = {
        ...draft,
        name: draft.name.trim(),
        id: draft.id || crypto.randomUUID(),
      }
      const next = remove
        ? folders.filter((v) => v.id !== draft.id)
        : folders.map((v) =>
            v.id === f.id
              ? f
              : { ...v, keys: v.keys.filter((k) => !f.keys.includes(k)) },
          )
      if (!remove && !draft.id) next.push(f)
      await save(next)
      close()
    } catch (e) {
      fail(e.message)
      lock(false)
    }
  }
  const custom = !Object.values(swatches).includes(draft.color)
  return (
    <Sheet title="Network folders" close={close} className="folderSheet">
      {folders.length > 0 && (
        <div className="folderTabs" aria-label="Choose a folder">
          <button
            aria-pressed={!draft.id}
            onClick={() => change(emptyFolder())}
          >
            <Plus size={16} /> New
          </button>
          {folders.map((f) => (
            <button
              key={f.id}
              aria-pressed={f.id === draft.id}
              onClick={() => change(f)}
            >
              <Folder size={15} color={f.color} fill={f.color} />
              <span>{f.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="folderFields" style={{ '--swatch': draft.color }}>
        <div className="folderPreview">
          <FolderOpen size={30} strokeWidth={1.8} />
        </div>
        <label>
          Folder name
          <input
            type="text"
            autoFocus
            ref={input}
            placeholder="Friends, gaming, work…"
            maxLength={28}
            value={draft.name}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit(false)
            }}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
        </label>
      </div>
      <div className="folderColors" role="group" aria-label="Folder color">
        {Object.entries(swatches).map(([name, color]) => (
          <button
            key={name}
            title={name}
            aria-label={name}
            aria-pressed={draft.color === color}
            style={{ '--swatch': color }}
            onClick={() => set({ ...draft, color })}
          >
            {draft.color === color && <Check size={16} strokeWidth={3} />}
          </button>
        ))}
        <label
          title="Custom color"
          className={custom ? 'custom active' : 'custom'}
          style={{ '--swatch': draft.color }}
        >
          <Pipette size={16} />
          <input
            type="color"
            aria-label="Custom color"
            value={draft.color}
            onChange={(e) => set({ ...draft, color: e.target.value })}
          />
        </label>
      </div>
      <div className="folderListHead">
        <strong>Networks</strong>
        <span aria-live="polite">
          {list.filter((n) => draft.keys.includes(n.key)).length} selected
        </span>
      </div>
      {list.length > 5 && (
        <label className="folderSearch">
          <Search size={16} />
          <input
            aria-label="Search Networks"
            type="search"
            placeholder="Find a Network"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      <div className="folderNetworks">
        {rows.map((n) => {
          const name = title(n),
            other = folders.find(
              (f) => f.id !== draft.id && f.keys.includes(n.key),
            )
          const selected = draft.keys.includes(n.key)
          return (
            <label
              key={n.key}
              className={selected ? 'picked' : ''}
              title={name}
            >
              <NetworkIcon
                photo={n.meta?.photo || n.photo}
                name={name}
                size={34}
              />
              <span className="folderRowText">
                <strong>
                  {name === n.key && name.length > 20
                    ? name.slice(0, 10) + '…' + name.slice(-6)
                    : name}
                </strong>
                {other && (
                  <small>
                    {selected ? 'Moving from ' : 'In '}
                    {other.name}
                  </small>
                )}
              </span>
              <input
                type="checkbox"
                checked={selected}
                onChange={(e) => toggle(n.key, e.target.checked)}
              />
            </label>
          )
        })}
        {!rows.length && (
          <p>
            {query ? 'No matching Networks' : 'Join a Network to add it here.'}
          </p>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="folderActions">
        {draft.id && (
          <button
            className="removeFolder"
            aria-label="Remove folder and keep Networks"
            title="Remove folder and keep Networks"
            disabled={busy}
            onClick={() => commit(true)}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={busy || !draft.name.trim()}
          onClick={() => commit(false)}
        >
          Save folder
        </button>
      </div>
    </Sheet>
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
