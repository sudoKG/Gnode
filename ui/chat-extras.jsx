import { useState, useEffect, useRef } from 'react'
import { Sheet } from './community-tools'
import { updateDraft } from './mention-draft.cjs'
import { api } from './shared'
import './extras.css'
const part = 262144
async function digest(data) {
  const bytes = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(bytes)]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
}
function encode(data) {
  const bytes = new Uint8Array(data)
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export function useExtras(scope, room, request) {
  const [files, set] = useState([]),
    [ttl, time] = useState(0),
    [status, show] = useState(''),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    generation = useRef(0)
  useEffect(() => {
    set([])
    time(0)
    show('')
    fail('')
    lock(false)
    return () => {
      generation.current++
    }
  }, [scope])
  async function prepare() {
    const epoch = generation.current
    const check = () => {
      if (epoch !== generation.current) throw Error('Upload cancelled')
    }
    if (busy) return
    if (!files.length) return ttl ? { expires: Date.now() + ttl * 60000 } : {}
    lock(true)
    fail('')
    try {
      const result = []
      for (const f of files) {
        show('Preparing ' + f.name)
        const hash = await digest(await f.arrayBuffer()),
          count = Math.ceil(f.size / part)
        check()
        const args = { room, count, hash }
        const { next, key } = await request('transferPart', {
          ...args,
          action: 'progress',
        })
        for (let index = next; index < count; index++) {
          check()
          show(f.name + ' · ' + Math.round((100 * index) / count) + '%')
          const content = encode(
            await f.slice(index * part, (index + 1) * part).arrayBuffer(),
          )
          await request('transferPart', {
            room,
            key,
            index,
            count,
            content,
            action: 'put',
          })
        }
        result.push({
          name: f.name.slice(0, 160),
          size: f.size,
          type: f.type.split('/')[0],
          hash,
          id: key,
          count,
        })
      }
      check()
      return {
        ...(ttl ? { expires: Date.now() + ttl * 60000 } : {}),
        ...(result.length ? { files: result } : {}),
      }
    } catch (e) {
      if (epoch === generation.current) fail(e.message)
    } finally {
      if (epoch === generation.current) {
        lock(false)
        show('')
      }
    }
  }
  const add = (list) => {
    const arr = Array.from(list)
    if (
      arr.some((f) => !f.size || f.size > 64 * 1048576) ||
      arr.length + files.length > 10
    )
      return fail('Choose up to ten nonempty files, each at most 64 MiB.')
    set([...files, ...arr])
    fail('')
  }
  return {
    add,
    files,
    set,
    ttl,
    time,
    busy,
    status,
    error,
    prepare,
    clear: () => {
      set([])
      time(0)
      fail('')
    },
    cancel: () => {
      generation.current++
      lock(false)
      show('')
    },
  }
}
function Preview({ f }) {
  const [url, set] = useState()
  useEffect(() => {
    if (!/^image\/(png|webp|jpeg|gif)$/.test(f.type)) return
    const u = URL.createObjectURL(f)
    set(u)
    return () => URL.revokeObjectURL(u)
  }, [f])
  return url ? <img alt="" src={url} /> : null
}
export function ComposeTools({
  extra: x,
  draft,
  input,
  change,
  members,
  room,
}) {
  const [open, toggle] = useState(false),
    selection = useRef()
  const format = (a, b) => {
    const el = input.current
    const [start, end] = selection.current || [
      el.selectionStart,
      el.selectionEnd,
    ]
    const text =
      draft.text.slice(0, start) +
      a +
      draft.text.slice(start, end) +
      b +
      draft.text.slice(end)
    if (text.length > 8000) return
    change(updateDraft(draft, text, end + a.length + b.length))
    toggle(false)
    selection.current = null
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + a.length, end + a.length)
    })
  }
  const commands = [
    ...new Set(
      Object.values(members || {}).flatMap((p) =>
        p.bot && !p.bot.paused && p.bot.rooms.includes(room)
          ? p.bot.commands
          : [],
      ),
    ),
  ]
  const chosen = commands.find((name) =>
    draft.text.startsWith('/' + name + ' '),
  )
  const matches = /^\/\S*$/.test(draft.text)
    ? commands.filter((k) => ('/' + k).startsWith(draft.text)).slice(0, 6)
    : []
  return (
    <div className="gnExtras">
      {chosen && (
        <label>
          /{chosen} arguments{' '}
          <input
            type="text"
            value={draft.text.slice(chosen.length + 2)}
            maxLength={7998 - chosen.length}
            onChange={(e) =>
              change({ text: '/' + chosen + ' ' + e.target.value })
            }
            placeholder="Separate with spaces"
            onKeyDown={(e) => {
              if (e.key === 'Enter') input.current.focus()
            }}
          />
        </label>
      )}
      {matches.map((k) => (
        <button
          type="button"
          key={k}
          onClick={() => {
            change({ text: '/' + k + ' ' })
            input.current.focus()
          }}
        >
          /{k} <small>arguments…</small>
        </button>
      ))}
      {x.files.map((f, i) => (
        <div key={i + f.name} className="gnPart">
          <Preview f={f} />
          <span>
            {f.name} · {Math.ceil(f.size / 1024)} KiB
          </span>
          <button
            type="button"
            disabled={i === 0 || x.busy}
            onClick={() => {
              const arr = x.files.slice()
              arr.splice(i - 1, 0, ...arr.splice(i, 1))
              x.set(arr)
            }}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Remove attachment"
            disabled={x.busy}
            onClick={() => x.set(x.files.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </div>
      ))}
      {x.files.length > 0 && (
        <small>
          Encrypted · available for 7 days on the primary host. Send again to
          resume an interrupted upload.
        </small>
      )}
      {x.error && <small role="alert">{x.error}</small>}
      {x.busy && (
        <button type="button" onClick={x.cancel}>
          {x.status} · Cancel
        </button>
      )}
      <button
        type="button"
        title="Formatting, attachments & expiration"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const el = input.current
          selection.current = [el.selectionStart, el.selectionEnd]
          toggle(!open)
        }}
      >
        Aa ＋ {x.ttl ? x.ttl + ' min' : ''}
      </button>
      {open && (
        <div className="gnFormat">
          {[
            ['Bold', '**'],
            ['Italic', '*'],
            ['Spoiler', '||'],
            ['Quote', '> ', ''],
            ['Code', String.fromCharCode(96)],
          ].map(([k, a, b]) => (
            <button
              type="button"
              key={k}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => format(a, b ?? a)}
            >
              {k}
            </button>
          ))}
          <label>
            Attach files
            <input
              type="file"
              accept="*/*"
              multiple
              onChange={(e) => {
                x.add(e.target.files)
                e.target.value = ''
                toggle(false)
              }}
            />
          </label>
          <select
            aria-label="Disappear after"
            value={x.ttl}
            onChange={(e) => x.time(+e.target.value)}
          >
            {[0, 5, 60, 1440, 10080].map((n, i) => (
              <option key={n} value={n}>
                {['Keep message', '5 minutes', '1 hour', '1 day', '7 days'][i]}
              </option>
            ))}
          </select>
          {x.ttl > 0 && (
            <small>
              Disappears in updated chats. Recipients, file caches and backups
              may keep copies.
            </small>
          )}
        </div>
      )}
    </div>
  )
}
function Attachment({ f, msg, request }) {
  const [status, set] = useState(''),
    [busy, lock] = useState(false),
    resume = useRef([])
  async function download() {
    lock(true)
    try {
      const chunks = resume.current
      for (let index = chunks.length; index < f.count; index++) {
        set('Downloading · ' + Math.round((index / f.count) * 100) + '%')
        const { content } = await request('transferPart', {
          action: 'get',
          index,
          key: f.id,
          count: f.count,
          room: msg.room,
          author: msg.author,
        })
        const data = Uint8Array.from(atob(content), (c) => c.charCodeAt(0))
        if (data.length !== Math.min(part, f.size - index * part))
          throw Error('Incorrect part size')
        chunks.push(data)
      }
      const blob = new Blob(chunks, { type: 'application/octet-stream' })
      if ((await digest(await blob.arrayBuffer())) !== f.hash) {
        resume.current = []
        throw Error('File verification failed')
      }
      if (window.Phone?.savePart) {
        for (let i = 0; i < chunks.length; i++)
          if (!Phone.savePart(f.name, i, chunks.length, encode(chunks[i])))
            throw Error('Could not prepare file')
      } else if (window.gnode?.web) {
        const url = URL.createObjectURL(blob),
          a = document.createElement('a')
        a.href = url
        a.download = f.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 30000)
      } else
        await api('download', {
          name: f.name,
          url:
            'data:application/octet-stream;base64,' +
            encode(await blob.arrayBuffer()),
        })
      resume.current = []
      set('')
    } catch (e) {
      set(e.message + ' · Retry')
    } finally {
      lock(false)
    }
  }
  return (
    <button className="gnPart" disabled={busy} onClick={download}>
      ↓ {f.name} · {Math.ceil(f.size / 1024)} KiB {status}
    </button>
  )
}
export function MessageExtras({ msg, request }) {
  const link = msg.text?.match(/https:\/\/[^\s<>|]+/i)?.[0]
  let url
  try {
    if (link && !msg.text.includes('||')) url = new URL(link)
  } catch {}
  return (
    <>
      {msg.expires && (
        <small>Disappears {new Date(msg.expires).toLocaleString()}</small>
      )}
      {url && (
        <div className="gnPreview" title="Local link preview · no request sent">
          <strong>{url.hostname}</strong>
          <small>{url.pathname.slice(0, 100)}</small>
        </div>
      )}
      {msg.files
        ?.filter((f) => f.id)
        .map((f, i) => (
          <Attachment key={f.id + i} {...{ msg, request, f }} />
        ))}
    </>
  )
}
export function SearchMessages({ run, label }) {
  const [open, show] = useState(false),
    [q, set] = useState(''),
    [rows, list] = useState([]),
    [status, note] = useState('')
  return (
    <>
      <button
        aria-label="Search all channels"
        className={label ? 'row' : ''}
        title="Search all channels"
        onClick={() => show(true)}
      >
        ⌕ {label}
      </button>
      {open && (
        <Sheet title="Search messages" close={() => show(false)}>
          <div className="gnTools">
            <p>
              Search this Network · from:name in:general has:image
              before:2026-06-01 after:2026-05-01
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const rows = await run(q)
                  list(rows)
                  note(rows.length + ' results · latest 100')
                } catch (e) {
                  note(e.message)
                }
              }}
            >
              <input
                placeholder="Search messages"
                value={q}
                onChange={(e) => set(e.target.value)}
              />
              <button disabled={!q.trim()}>Search</button>
            </form>
            <p>{status}</p>
            {rows.map((r) => (
              <details key={r.id}>
                <summary>
                  #{r.channel} · {r.name} · {new Date(r.time).toLocaleString()}
                </summary>
                {r.text}
              </details>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
