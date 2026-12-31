import { useState, useEffect } from 'react'
import { EmojiPicker } from './emoji'
import './status.css'

export function editingProfile(p) {
  return p?.statusUntil && p.statusUntil <= Date.now()
    ? { ...p, status: '', statusUntil: 0 }
    : p
}
export function Status({ person, fallback = null, as: Tag = 'span' }) {
  const until = person?.statusUntil
  const [, tick] = useState(0)
  useEffect(() => {
    let timer
    function expire() {
      const left = until - Date.now()
      if (left > 0) timer = setTimeout(expire, Math.min(left, 2147483647))
      else tick((t) => t + 1)
    }
    if (until && until > Date.now()) expire()
    return () => clearTimeout(timer)
  }, [until])
  const value = editingProfile(person)?.status
  return value ? (
    <Tag title={until ? 'Clears ' + new Date(until).toLocaleString() : value}>
      {value}
    </Tag>
  ) : (
    fallback
  )
}
export function StatusEditor({ value, set, user }) {
  const [open, show] = useState(false)
  const change = (text) =>
    set((old) => ({
      ...old,
      status: text,
      statusUntil:
        text.trim() && old.statusUntil > Date.now() ? old.statusUntil : 0,
    }))
  const text = value.status || ''
  return (
    <div className="gnStatus">
      <label>
        Custom status
        <input
          maxLength={64}
          value={text}
          placeholder="What are you up to?"
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <div>
        <button
          type="button"
          onClick={() => show(true)}
          aria-label="Add status emoji"
        >
          ☺ Emoji
        </button>
        <select
          aria-label="Clear status after"
          disabled={!text.trim()}
          value={value.statusUntil > Date.now() ? 'current' : '0'}
          onChange={(e) => {
            const mins = Number(e.target.value)
            set((old) => ({
              ...old,
              statusUntil: mins ? Date.now() + mins * 60000 : 0,
            }))
          }}
        >
          {value.statusUntil > Date.now() && (
            <option value="current" disabled>
              Until{' '}
              {new Date(value.statusUntil).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </option>
          )}
          <option value="0">Don’t clear</option>
          <option value="30">30 minutes</option>
          <option value="60">1 hour</option>
          <option value="240">4 hours</option>
          <option value="1440">24 hours</option>
          <option value="10080">7 days</option>
        </select>
        {text && (
          <button type="button" onClick={() => change('')}>
            Clear
          </button>
        )}
      </div>
      {open && (
        <EmojiPicker
          user={user}
          close={() => show(false)}
          choose={(emoji) => {
            const next = (emoji + ' ' + text).trim()
            if (next.length > 64) return false
            change(next)
          }}
        />
      )}
    </div>
  )
}
