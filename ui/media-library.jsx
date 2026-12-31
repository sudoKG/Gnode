import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  Check,
  ImagePlus,
  Pencil,
  Play,
  Search,
  Scissors,
  Smile,
  Square,
  Sticker,
  Trash2,
  Upload,
} from 'lucide-react'
import { decodeClip, encodeClip } from './clip-edit'
import './media-library.css'

const kinds = {
  emoji: {
    label: 'Emoji',
    item: 'emoji',
    Icon: Smile,
    help: 'Use in messages and reactions.',
  },
  sticker: {
    label: 'Stickers',
    item: 'sticker',
    Icon: Sticker,
    help: 'Send larger artwork in chat.',
  },
  sound: {
    label: 'Sounds',
    item: 'sound',
    Icon: AudioLines,
    help: 'Play from the soundboard during a call.',
  },
}
const imageTypes = 'image/png,image/jpeg,image/gif,image/webp'
const audioTypes =
  'audio/mpeg,audio/ogg,audio/webm,audio/wav,audio/x-wav,audio/wave'
const limit = 262144
const size = (n) => Math.ceil((n * 3) / 4096) + ' KiB'
function validName(value, assets, id) {
  if (!/^[a-z0-9_-]{1,24}$/i.test(value))
    return 'Use 1–24 letters, numbers, dashes or underscores.'
  if (assets.some((x) => x.name === value.toLowerCase() && x.id !== id))
    return 'That name is already in use.'
  return ''
}
async function imageData(file, kind) {
  if (!imageTypes.split(',').includes(file.type))
    throw Error('Choose a PNG, GIF, JPEG or WebP image.')
  const shrink = kind === 'emoji' && file.type !== 'image/gif'
  if (file.size > (shrink ? 8388608 : 65536))
    throw Error(
      shrink ? 'Choose an image up to 8 MiB.' : 'Choose a file up to 64 KiB.',
    )
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Unable to read image.'))
    reader.readAsDataURL(file)
  })
  const img = new Image()
  img.src = src
  await img.decode()
  if (file.size <= 65536) return src
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 112 / Math.max(img.width, img.height))
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

function ClipEditor({ clip, settings, change }) {
  const { seconds, peaks } = clip
  const { start, length, gain } = settings
  const end = Math.min(start + length, seconds)
  const slider = (label, value, max, update, unit = 's') => (
    <label className="mlSlider">
      {label}
      <input
        aria-label={label}
        type="range"
        min={label === 'Length' ? Math.min(0.05, max) : 0}
        max={max}
        step={unit === 's' ? 0.01 : 1}
        value={value}
        onChange={(e) => update(+e.target.value)}
      />
      <output>
        {unit === 's' ? value.toFixed(2) : value}
        {unit}
      </output>
    </label>
  )
  return (
    <div className="mlTrim">
      <div aria-hidden="true" className="mlWave">
        {peaks.map((x, i) => (
          <i
            key={i}
            style={{ height: Math.max(5, x * 100) + '%' }}
            data-selected={
              (i * seconds) / peaks.length < end &&
              ((i + 1) * seconds) / peaks.length > start
            }
          />
        ))}
      </div>
      {slider('Start', start, Math.max(0, seconds - 0.05), (v) =>
        change({ ...settings, start: v }),
      )}
      {slider('Length', end - start, Math.min(4, seconds - start), (v) =>
        change({ ...settings, length: v }),
      )}
      {slider('Gain', gain, 150, (v) => change({ ...settings, gain: v }), '%')}
    </div>
  )
}

export function Library({ m, save, disabled }) {
  const [kind, choose] = useState('emoji')
  const assets = m.community?.assets || []
  return (
    <div className="ml">
      <div>
        <h3>Emoji, stickers &amp; sounds</h3>
        <p>Customize what members can share in {m.name}.</p>
      </div>
      <div className="mlTabs">
        {Object.entries(kinds).map(([id, { label, Icon }]) => (
          <button
            type="button"
            key={id}
            aria-label={label}
            aria-pressed={kind === id}
            onClick={() => choose(id)}
          >
            <Icon />
            {label}
            <span>{assets.filter((a) => a.kind === id).length}</span>
          </button>
        ))}
      </div>
      <Collection key={kind} {...{ assets, kind, save, disabled }} />
    </div>
  )
}

function Collection({ assets, kind, save, disabled }) {
  const [draft, setDraft] = useState(null),
    [name, setName] = useState(''),
    [error, fail] = useState(''),
    [pending, wait] = useState(false)
  const [settings, adjust] = useState({ start: 0, length: 4, gain: 100 })
  const [query, search] = useState(''),
    [editing, edit] = useState(null),
    [playing, setPlaying] = useState(null)
  const player = useRef(),
    seq = useRef(0)
  const sound = kind === 'sound'
  const { item, help, label } = kinds[kind]
  const items = assets.filter((x) => x.kind === kind)
  const results = items.filter((x) =>
    x.name.includes(query.trim().toLowerCase()),
  )
  const replaceId = draft?.replaceId
  const used = assets.reduce(
    (n, a) => (a.id === replaceId ? n : n + a.src.length),
    0,
  )
  const editor = useRef(null)
  useEffect(() => {
    if (replaceId) editor.current?.scrollIntoView({ block: 'nearest' })
  }, [replaceId])
  const src = useMemo(() => {
    if (!draft) return ''
    if (!sound) return draft.src
    const { start, length, gain } = settings
    return encodeClip(draft.clip.data, start, start + length, gain)
  }, [draft, sound, settings])
  const full = (!replaceId && assets.length >= 32) || used + src.length > limit
  const problem =
    draft &&
    (validName(name, assets, replaceId) ||
      (full
        ? 'Library full. Remove an item or use a smaller file.'
        : !src
          ? 'Select a longer clip.'
          : ''))
  function stop() {
    player.current?.pause()
    player.current = null
    setPlaying(null)
  }
  useEffect(
    () => () => {
      seq.current++
      player.current?.pause()
      player.current = null
    },
    [],
  )
  function listen(id, url) {
    stop()
    if (playing === id) return
    const audio = new Audio(url)
    player.current = audio
    setPlaying(id)
    audio.onended = () => {
      if (player.current === audio) stop()
    }
    audio.play().catch(() => {
      if (player.current === audio) {
        stop()
        fail('Could not play that clip.')
      }
    })
  }
  function reset() {
    seq.current++
    stop()
    wait(false)
    setDraft(null)
    setName('')
    fail('')
    edit(null)
  }
  async function pick(file) {
    if (!file || disabled) return
    reset()
    const id = seq.current
    wait(true)
    try {
      if (
        sound &&
        (file.size > 4194304 || !audioTypes.split(',').includes(file.type))
      )
        throw Error('Choose an MP3, WAV, Ogg or WebM up to 4 MiB.')
      const data = sound
        ? { clip: await decodeClip(file) }
        : { src: await imageData(file, kind) }
      if (id !== seq.current) return
      adjust({ start: 0, length: 4, gain: 100 })
      setName(
        file.name
          .replace(/\.[^.]+$/, '')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .slice(0, 24),
      )
      setDraft(data)
    } catch (e) {
      if (id === seq.current) fail(e.message || 'Could not read that file.')
    } finally {
      if (id === seq.current) wait(false)
    }
  }
  async function trim(asset) {
    reset()
    const id = seq.current
    wait(true)
    try {
      const raw = atob(asset.src.split(',')[1])
      const clip = await decodeClip(
        new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))]),
      )
      if (seq.current !== id) return
      adjust({ start: 0, length: 4, gain: 100 })
      setName(asset.name)
      setDraft({ clip, replaceId: asset.id })
    } catch {
      if (seq.current === id) fail('Could not decode this sound.')
    } finally {
      if (seq.current === id) wait(false)
    }
  }
  function preview(id, url) {
    const on = playing === id
    return (
      <button
        className="mlPlay"
        type="button"
        aria-label={
          (on ? 'Stop ' : 'Preview ') +
          (id === 'draft' ? 'sound' : assets.find((x) => x.id === id)?.name)
        }
        onClick={() => listen(id, url)}
      >
        {on ? <Square /> : <Play />}
      </button>
    )
  }
  const addText = replaceId ? 'Save sound' : 'Add ' + item
  return (
    <>
      <div className="mlStorage">
        <span>{assets.length} / 32 items</span>
        <meter
          aria-label="Library storage"
          min="0"
          max={limit}
          value={used + src.length}
        />
        <span>{size(used + src.length)} / 192 KiB</span>
      </div>
      {!draft ? (
        <label
          className="mlDrop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            pick(e.dataTransfer.files[0])
          }}
        >
          <input
            type="file"
            disabled={disabled || pending}
            aria-label={'Upload ' + item}
            accept={sound ? audioTypes : imageTypes}
            onChange={(e) => {
              pick(e.target.files[0])
              e.target.value = ''
            }}
          />
          <span>{sound ? <AudioLines /> : <ImagePlus />}</span>
          <b>{pending ? 'Preparing…' : 'Upload ' + item}</b>
          <small>
            {sound
              ? 'MP3, WAV, Ogg or WebM · Up to 4 MiB and 60 seconds. Trim to 4 seconds.'
              : kind === 'emoji'
                ? 'PNG, JPEG or WebP up to 8 MiB · GIF up to 64 KiB'
                : 'PNG, JPEG, WebP or GIF up to 64 KiB'}
          </small>
        </label>
      ) : (
        <div className="mlDraft" ref={editor}>
          <div className="mlLine">
            {sound ? preview('draft', src) : <img src={src} alt="Preview" />}
            <label>
              Name
              <input
                maxLength={24}
                value={name}
                readOnly={!!replaceId}
                onChange={(e) => setName(e.target.value.toLowerCase())}
              />
            </label>
          </div>
          {sound && (
            <ClipEditor
              clip={draft.clip}
              settings={settings}
              change={(v) => {
                stop()
                adjust(v)
              }}
            />
          )}
          <small>
            {sound ? 'Preview plays only on this device. ' : ''}
            {replaceId
              ? 'Saving replaces this clip for everyone.'
              : 'Members and volunteer hosts receive a copy when you add this.'}
          </small>
          {problem && <small role="alert">{problem}</small>}
          <div className="mlActions">
            <button onClick={reset}>Cancel</button>
            <button
              className="primary"
              disabled={disabled || !!problem}
              onClick={() =>
                save(
                  'expression',
                  replaceId
                    ? { kind: 'editSound', id: replaceId, src }
                    : { kind, name, src },
                  () => {
                    reset()
                    search('')
                  },
                )
              }
            >
              <Upload />
              {addText}
            </button>
          </div>
        </div>
      )}
      {error && <small role="alert">{error}</small>}
      <div className="mlSection">
        <div>
          <h4>{label}</h4>
          <small>{help}</small>
        </div>
        {items.length > 0 && (
          <label className="mlSearch">
            <Search />
            <input
              type="search"
              aria-label="Search library"
              placeholder="Search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="mlList">
        {!results.length && (
          <p>
            {items.length
              ? 'No matches.'
              : 'No custom ' +
                (kind === 'emoji' ? 'emoji' : label.toLowerCase()) +
                ' yet.'}
          </p>
        )}
        {results.map((a) => {
          const selected = editing?.id === a.id
          const warning =
            selected && !editing.remove && validName(editing.name, assets, a.id)
          return (
            <div className="mlItem" key={a.id}>
              <div className="mlLine">
                {sound ? preview(a.id, a.src) : <img alt="" src={a.src} />}
                {selected && !editing.remove ? (
                  <input
                    aria-label="New name"
                    maxLength={24}
                    value={editing.name}
                    onChange={(e) =>
                      edit({ ...editing, name: e.target.value.toLowerCase() })
                    }
                  />
                ) : (
                  <div>
                    <b>{kind === 'emoji' ? ':' + a.name + ':' : a.name}</b>
                    <small>{size(a.src.length)}</small>
                  </div>
                )}
                {!selected && !draft && (
                  <>
                    {sound && (
                      <button
                        aria-label={'Edit sound ' + a.name}
                        title="Trim and adjust volume"
                        disabled={disabled || pending}
                        onClick={() => trim(a)}
                      >
                        <Scissors />
                      </button>
                    )}
                    <button
                      aria-label={'Rename ' + a.name}
                      title="Rename"
                      onClick={() => edit({ id: a.id, name: a.name })}
                    >
                      <Pencil />
                    </button>
                    <button
                      aria-label={'Remove ' + a.name}
                      title="Remove"
                      disabled={disabled}
                      onClick={() => edit({ id: a.id, remove: true })}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
              {warning && <small role="alert">{warning}</small>}
              {selected && (
                <>
                  {editing.remove && <p>Remove this {item} for everyone?</p>}
                  <div className="mlActions">
                    <button onClick={() => edit(null)}>Cancel</button>
                    <button
                      className={editing.remove ? 'danger' : 'primary'}
                      disabled={disabled || !!warning}
                      onClick={() =>
                        save(
                          'expression',
                          editing.remove
                            ? { remove: a.id }
                            : { rename: a.id, name: editing.name },
                          () => {
                            stop()
                            edit(null)
                          },
                        )
                      }
                    >
                      {editing.remove ? <Trash2 /> : <Check />}
                      {editing.remove ? 'Remove' : 'Save'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
