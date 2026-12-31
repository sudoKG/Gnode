import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Clock,
  Smile,
  PawPrint,
  Apple,
  Trophy,
  Plane,
  Lightbulb,
  Heart,
  Flag,
  X,
  Search,
} from 'lucide-react'
import { categories, emojis } from '@emoji-mart/data'
import { updateDraft, insertTag } from './mention-draft.cjs'
import './emoji.css'

const sections = [
  ['Recent', Clock],
  ['Smileys & people', Smile],
  ['Animals & nature', PawPrint],
  ['Food & drink', Apple],
  ['Activities', Trophy],
  ['Travel & places', Plane],
  ['Objects', Lightbulb],
  ['Symbols', Heart],
  ['Flags', Flag],
]
const tones = [
  'Default',
  'Light',
  'Medium light',
  'Medium',
  'Medium dark',
  'Dark',
]
const choices = new Map()
const glyph = (id, tone) =>
  (emojis[id].skins[tone] || emojis[id].skins[0]).native
const index = Object.values(emojis).map((e) => [
  e.id,
  [e.name, e.id, ...e.keywords].join(' ').toLowerCase().replaceAll('_', ' '),
])

export function insertEmoji(ref, draft, save, value) {
  const el = ref.current
  if (!el) return
  const start = el.selectionStart ?? draft.text.length,
    end = el.selectionEnd ?? start
  if (typeof value === 'object') {
    const next = insertTag(draft, start, end, value)
    if (next.draft.text.length > 8000) return false
    save(next.draft)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(next.caret, next.caret)
    })
    return
  }
  const text = draft.text.slice(0, start) + value + draft.text.slice(end)
  if (text.length > 8000) return false
  const caret = start + value.length
  save(updateDraft(draft, text, caret))
  requestAnimationFrame(() => {
    if (ref.current === el) {
      el.focus()
      el.setSelectionRange(caret, caret)
    }
  })
}

export function ReactionIcon({ value, assets }) {
  if (!value.startsWith(':gnode:')) return value
  const a = assets?.find((x) => x.kind === 'emoji' && x.id === value.slice(7))
  return a ? (
    <img
      className="reactionGlyph"
      alt={':' + a.name + ':'}
      title={':' + a.name + ':'}
      src={a.src}
    />
  ) : (
    <span title="Emoji removed">◇</span>
  )
}
export function EmojiPicker({ user, choose, close, assets, reaction = false }) {
  const dialog = useRef(),
    grid = useRef()
  const last = choices.get(user) || { recent: [], tone: 0 }
  const [tone, setTone] = useState(last.tone),
    [tab, setTab] = useState(last.recent.length ? 0 : 1),
    [query, setQuery] = useState(''),
    [error, setError] = useState('')
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    grid.current.scrollTop = 0
  }, [tab, query])
  const words = query.toLowerCase().replace(/[:_]/g, ' ').trim()
  const custom = assets?.filter(
    (x) =>
      (x.kind === 'emoji' || (!reaction && x.kind === 'sticker')) &&
      x.name.replaceAll('_', ' ').includes(words),
  )
  const ids = words
    ? index
        .filter(([, terms]) =>
          words.split(/\s+/).every((w) => terms.includes(w)),
        )
        .map(([id]) => id)
    : tab
      ? categories[tab - 1].emojis
      : last.recent
  const pick = async (id) => {
    if ((await choose(glyph(id, tone))) === false) {
      setError('This message is too long.')
      return
    }
    choices.set(user, {
      recent: [id, ...last.recent.filter((v) => v !== id)].slice(0, 32),
      tone,
    })
    close()
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="emojiMenu"
      aria-label="Emoji picker"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === dialog.current) close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <section>
        <div className="emojiSearch">
          <Search size={17} />
          <input
            aria-label="Search emoji"
            type="search"
            placeholder="Search emoji"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                ids.length &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                pick(ids[0])
              }
            }}
          />
          <button type="button" aria-label="Close emoji picker" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {!!custom?.length && (
          <div className="networkExpressions">
            {custom.map((x) => (
              <button
                type="button"
                title={x.kind + ' · ' + x.name}
                key={x.id}
                onClick={() => {
                  choose(reaction ? ':gnode:' + x.id : x)
                  close()
                }}
              >
                <img src={x.src} alt={x.name} />
              </button>
            ))}
          </div>
        )}
        <div className="emojiTabs">
          {sections.map(([name, Icon], i) => (
            <button
              type="button"
              key={name}
              disabled={!i && !last.recent.length}
              aria-label={name}
              title={name}
              aria-pressed={!words && tab === i}
              onClick={() => {
                setTab(i)
                setQuery('')
              }}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
        <div className="emojiLabel">
          {error || (words ? 'Search results' : sections[tab][0])}
        </div>
        <div ref={grid} className="emojiGrid">
          {ids.map((id) => (
            <button
              type="button"
              key={id}
              title={emojis[id].name}
              aria-label={emojis[id].name}
              onClick={() => pick(id)}
            >
              {glyph(id, tone)}
            </button>
          ))}
          {!ids.length && <p>No emoji found</p>}
        </div>
        <div className="emojiTones">
          <span>Skin tone</span>
          {tones.map((name, i) => (
            <button
              key={name}
              type="button"
              title={name}
              aria-label={name + ' skin tone'}
              aria-pressed={i === tone}
              onClick={() => {
                setTone(i)
                choices.set(user, { ...last, tone: i })
              }}
            >
              {glyph('+1', i)}
            </button>
          ))}
        </div>
      </section>
    </dialog>,
    document.body,
  )
}
