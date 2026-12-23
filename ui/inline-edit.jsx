import { useLayoutEffect, useRef, useState } from 'react'
import { MentionInput } from './mentions'
import { messageBody } from './mention-draft.cjs'
import './inline-edit.css'

export function InlineEdit({ message, context, save, close }) {
  const [draft, setDraft] = useState(() => ({
    text: message.text || '',
    mentions: message.mentions,
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef()
  const root = useRef()
  useLayoutEffect(() => {
    const field = input.current
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
    root.current.scrollIntoView({ block: 'nearest' })
  }, [])
  useLayoutEffect(() => {
    const field = input.current
    field.style.height = 'auto'
    field.style.height = field.scrollHeight + 2 + 'px'
  }, [draft.text])
  const submit = async () => {
    if (busy || !draft.text.trim()) return
    setBusy(true)
    try {
      await save(messageBody(draft, context))
      close()
    } catch (e) {
      setBusy(false)
      setError(e.message || 'Could not save this message.')
    }
  }
  return (
    <div
      ref={root}
      className="inlineEdit tagEdit"
      onContextMenu={(e) => e.stopPropagation()}
    >
      <MentionInput
        aria-label="Edit message"
        inputRef={input}
        draft={draft}
        onDraft={setDraft}
        rows={1}
        maxLength={8000}
        context={context}
        disabled={busy}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) {
            e.preventDefault()
            close()
          }
          if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            (window.gnode || e.ctrlKey || e.metaKey)
          ) {
            e.preventDefault()
            submit()
          }
        }}
      />
      {error && <span role="alert">{error}</span>}
      <div className="editActions">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || !draft.text.trim()}
          onClick={submit}
        >
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </div>
  )
}
