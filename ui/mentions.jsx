import { useId, useLayoutEffect, useRef, useState } from 'react'
import {
  AtSign,
  Hash,
  CornerDownLeft,
  Radio,
  Shield,
  Users,
} from 'lucide-react'
import { roleColor, builtIn } from '../core/roles.cjs'
import {
  suggestions,
  updateDraft,
  mentionQuery,
  insertTag,
} from './mention-draft.cjs'
import './mentions.css'

export function MentionInput({
  as: Input = 'textarea',
  inputRef,
  draft,
  onDraft,
  context,
  onKeyDown,
  ...props
}) {
  const local = useRef()
  const ref = inputRef || local
  const menuId = useId()
  const [caret, setCaret] = useState(null)
  const [index, select] = useState(0)
  const [dismissed, dismiss] = useState(false)
  const composing = useRef(false)
  const restore = useRef(null)
  const match = !dismissed && mentionQuery(draft, caret)
  const options =
    match && (draft.mentions?.length || 0) < 96
      ? suggestions(context, match.query, match.trigger).filter(
          (p) =>
            draft.text.length + p.name.length - (caret - match.start - 1) <=
            props.maxLength,
        )
      : []
  const names = new Map()
  for (const p of options) {
    const name = p.name.toLowerCase()
    names.set(name, (names.get(name) || 0) + 1)
  }
  const active = Math.min(index, options.length - 1)
  const opened = active >= 0
  const activeId = opened ? menuId + '-' + active : undefined
  useLayoutEffect(() => {
    if (restore.current == null) return
    ref.current.focus()
    ref.current.setSelectionRange(restore.current, restore.current)
    restore.current = null
  }, [draft])
  useLayoutEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId, match?.query])
  function track(input) {
    const pos = input.selectionStart
    setCaret(!composing.current && pos === input.selectionEnd ? pos : null)
  }
  function choose(person) {
    const next = insertTag(draft, match.start, caret, person, props.maxLength)
    restore.current = next.caret
    dismiss(true)
    onDraft(next.draft)
  }
  function keyDown(e) {
    if (e.nativeEvent.isComposing || composing.current) return
    if (opened && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        select(
          (active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) %
            options.length,
        )
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        choose(options[active])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismiss(true)
        return
      }
    }
    onKeyDown?.(e)
  }
  return (
    <>
      <Input
        {...props}
        ref={ref}
        value={draft.text}
        aria-autocomplete="list"
        aria-controls={opened ? menuId : undefined}
        aria-activedescendant={activeId}
        onFocus={(e) => track(e.target)}
        onBlur={() => setCaret(null)}
        onCompositionStart={() => {
          composing.current = true
          setCaret(null)
        }}
        onCompositionEnd={(e) => {
          composing.current = false
          track(e.target)
        }}
        onSelect={(e) => track(e.target)}
        onChange={(e) => {
          onDraft(updateDraft(draft, e.target.value, e.target.selectionStart))
          dismiss(false)
          select(0)
          track(e.target)
        }}
        onKeyDown={keyDown}
      />
      {opened && (
        <div className="tagMenu">
          <div className="tagMenuTitle">
            {match.trigger === '#' ? (
              <>
                <Hash size={15} /> Channels
              </>
            ) : match.trigger === ':' ? (
              'Network emoji and stickers'
            ) : (
              <>
                <AtSign size={15} /> Mentions
              </>
            )}
            <span>{options.length}</span>
          </div>
          <div role="listbox" aria-label="Mentions" id={menuId}>
            {options.map((p, i) => {
              const duplicate = !p.kind && names.get(p.name.toLowerCase()) > 1
              const GroupIcon =
                p.kind === 'role' ? Shield : p.kind === 'here' ? Radio : Users
              return (
                <button
                  key={p.id}
                  id={menuId + '-' + i}
                  role="option"
                  type="button"
                  tabIndex={-1}
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => select(i)}
                  onClick={() => choose(p)}
                >
                  {p.kind ? (
                    <span
                      className="tagAvatar tagGroup"
                      style={{ color: p.color }}
                      aria-hidden="true"
                    >
                      {p.kind === 'channel' ? (
                        <Hash size={17} />
                      ) : p.src ? (
                        <img src={p.src} alt="" />
                      ) : (
                        <GroupIcon size={17} />
                      )}
                    </span>
                  ) : (
                    <span className="tagAvatar" aria-hidden="true">
                      {p.avatar ? (
                        <img src={p.avatar} alt="" />
                      ) : (
                        Array.from(p.name)[0].toUpperCase()
                      )}
                      <i data-presence={p.presence} />
                    </span>
                  )}
                  <span
                    className="tagName"
                    style={{ color: p.color || roleColor(context.roles, p) }}
                  >
                    {p.kind && (match.trigger || '@')}
                    {p.name}
                  </span>
                  {p.kind && (
                    <small>
                      {match.trigger
                        ? p.kind
                        : p.kind === 'role'
                          ? 'Role'
                          : p.kind === 'here'
                            ? 'Online'
                            : 'All members'}
                    </small>
                  )}
                  {p.id === context.me && <small>You</small>}
                  {duplicate && <small>{p.id.slice(0, 8)}</small>}
                  {i === active && (
                    <CornerDownLeft className="tagEnter" size={15} />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

export function Mention({
  tag,
  members,
  me,
  showProfile,
  text,
  roles,
  channels,
  go,
  community,
}) {
  if (tag.kind === 'channel') {
    const ch = channels?.find((c) => c.id === tag.id && c.type !== 'voice')
    return ch && go ? (
      <button type="button" className="tagLink" onClick={() => go(ch.id)}>
        #{ch.name}
      </button>
    ) : (
      <span className="tagLink">#unavailable</span>
    )
  }
  if (tag.kind === 'emoji' || tag.kind === 'sticker') {
    const asset = community?.assets?.find(
      (x) => x.id === tag.id && x.kind === tag.kind,
    )
    return asset ? (
      <img
        className={'customExpression ' + asset.kind}
        src={asset.src}
        title={asset.name}
        alt={':' + asset.name + ':'}
      />
    ) : (
      text.slice(tag.start, tag.end)
    )
  }
  if (tag.kind) {
    const role = tag.kind === 'role' && roles?.[tag.id]
    const name = tag.kind === 'role' ? role?.name || builtIn[tag.id] : tag.kind
    if (!name) return text.slice(tag.start, tag.end)
    return (
      <span
        className="tagLink tagAudience"
        title={
          tag.kind === 'role'
            ? 'Role mention'
            : tag.kind === 'here'
              ? 'Online members'
              : 'Everyone in this channel'
        }
        data-self={tag.hit}
        style={{ color: role?.color }}
      >
        @{name}
      </span>
    )
  }
  const person = members[tag.id]
  if (!person) return text.slice(tag.start, tag.end)
  return (
    <button
      type="button"
      className="tagLink"
      data-self={tag.id === me}
      title={'View profile of ' + person.name}
      onClick={() => showProfile(tag.id)}
    >
      @{person.name}
    </button>
  )
}

export function MentionText({ message, ...props }) {
  const { text, mentions } = message
  if (!mentions?.length) return text
  const parts = []
  let cursor = 0
  for (const tag of mentions) {
    parts.push(
      text.slice(cursor, tag.start),
      <Mention key={tag.start} text={text} tag={tag} {...props} />,
    )
    cursor = tag.end
  }
  parts.push(text.slice(cursor))
  return parts
}
