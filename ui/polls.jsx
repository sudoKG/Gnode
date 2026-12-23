import { useRef, useState } from 'react'
import { BarChart3, Check, Plus, X } from 'lucide-react'
import './polls.css'

export function PollCreator({ publish, cancel }) {
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputs = useRef([])
  const poll = options.map((v) => v.trim())
  const unique = new Set(poll.filter(Boolean).map((v) => v.toLowerCase()))
  const duplicate = unique.size !== poll.filter(Boolean).length
  const ready = question.trim() && unique.size === poll.length
  const focus = (i) => requestAnimationFrame(() => inputs.current[i]?.focus())
  const add = () => {
    if (options.length >= 10) return
    setOptions([...options, ''])
    focus(options.length)
  }
  const send = async () => {
    if (!ready || busy) return
    setBusy(true)
    try {
      await publish({ text: question.trim(), poll })
    } catch (e) {
      setError(e.message || 'Could not post your poll.')
      setBusy(false)
    }
  }
  return (
    <div className="pollCreator">
      <label>
        <span className="pollLabel">
          Question <small>{question.length} / 300</small>
        </span>
        <input
          autoFocus={!!window.gnode}
          placeholder="What would you like to ask?"
          aria-label="Question"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) focus(0)
          }}
        />
      </label>
      <div className="pollLabel">
        Answers <small>{options.length} / 10</small>
      </div>
      {options.map((option, i) => (
        <div key={i} className="pollRow">
          <span>{i + 1}</span>
          <input
            ref={(node) => {
              inputs.current[i] = node
            }}
            placeholder={'Option ' + (i + 1)}
            aria-label={'Option ' + (i + 1)}
            value={option}
            maxLength={128}
            disabled={busy}
            onChange={(e) =>
              setOptions(
                options.map((value, n) => (n === i ? e.target.value : value)),
              )
            }
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              if (i < options.length - 1) focus(i + 1)
              else if (option.trim()) add()
            }}
          />
          {options.length > 2 && (
            <button
              type="button"
              aria-label={'Remove option ' + (i + 1)}
              disabled={busy}
              onClick={() => {
                setOptions(options.filter((_, n) => n !== i))
                focus(Math.min(i, options.length - 2))
              }}
            >
              <X size={17} />
            </button>
          )}
        </div>
      ))}
      <button
        className="pollAdd"
        type="button"
        disabled={busy || options.length >= 10}
        onClick={add}
      >
        <Plus size={17} />
        Add option
      </button>
      <small role="status">
        {error ||
          (duplicate
            ? 'Use a different answer for each option.'
            : 'Everyone can pick one answer and change their vote.')}
      </small>
      <div className="pollActions">
        <button type="button" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={!ready || busy}
          onClick={send}
        >
          <BarChart3 size={17} />
          {busy ? 'Posting…' : 'Post poll'}
        </button>
      </div>
    </div>
  )
}

export function PollResults({ message, me, vote }) {
  const { poll, votes = {} } = message
  if (!poll?.length) return null
  const counts = poll.map(() => 0)
  let total = 0
  for (const index of Object.values(votes)) {
    if (Number.isInteger(index) && index >= 0 && index < poll.length) {
      counts[index]++
      total++
    }
  }
  return (
    <div className="pollResults" role="group" aria-label="Poll answers">
      {poll.map((option, i) => {
        const percent = total ? Math.round((counts[i] * 100) / total) : 0
        return (
          <button
            key={i}
            type="button"
            className="pollOption"
            aria-pressed={votes[me] === i}
            onClick={() => vote(i)}
            disabled={!!message.pending}
          >
            <span className="pollFill" style={{ width: percent + '%' }} />
            <span className="pollMark">
              {votes[me] === i && <Check size={13} />}
            </span>
            <span className="pollAnswer">{option}</span>
            <small>
              {counts[i]} · {percent}%
            </small>
          </button>
        )
      })}
      <small>
        {total} {total === 1 ? 'vote' : 'votes'} ·{' '}
        {votes[me] != null
          ? 'Pick another answer to change your vote'
          : 'Choose one'}
      </small>
    </div>
  )
}
