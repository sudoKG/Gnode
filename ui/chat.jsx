import { useState, useEffect, useRef } from 'react'
import { mentioned } from '../core/roles.cjs'
import { Mention, MentionInput } from './mentions'
import { messageBody } from './mention-draft.cjs'
import Markdown from 'react-markdown'
import { ChannelWelcome } from './channel-welcome'
import gfm from 'remark-gfm'
import {
  Hash,
  Plus,
  Paperclip,
  Smile,
  SendHorizontal,
  Pin,
  Bookmark,
  Reply,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
  Download,
  CheckCheck,
  Clock,
  RefreshCw,
  BarChart3,
  Mic,
  Square,
  Lock,
  UserPlus,
  MessagesSquare,
  Forward,
  Search,
} from 'lucide-react'
import {
  Avatar,
  CopyButton,
  Icon,
  api,
  on,
  notice,
  safe,
  Modal,
  Input,
} from './shared'
import { toggle } from './dialogs'
import { grants, roleColor } from './roles'
const emoji = [
  '👍',
  '❤️',
  '😂',
  '🎉',
  '👀',
  '🔥',
  '😄',
  '🙌',
  '🤔',
  '😎',
  '😢',
  '🚀',
  '✨',
  '👋',
  '💯',
  '✅',
  '🫡',
  '💙',
  '👏',
  '🥳',
]
const readFile = (f) =>
  new Promise((resolve, reject) => {
    if (f.size > 4 * 1024 * 1024)
      return reject(Error('Choose a file under 4 MiB for this transport.'))
    const r = new FileReader()
    r.onload = () => resolve({ url: r.result, name: f.name })
    r.onerror = () => reject(Error('Could not read file'))
    r.readAsDataURL(f)
  })
function File({ file }) {
  const [full, F] = useState(false)
  const src = file.url
  return (
    <div className="file">
      {/^data:image\/(jpeg|jpg|gif|png|webp);/.test(src) ? (
        <button onClick={() => F(true)}>
          <img src={src} alt={file.name} />
        </button>
      ) : src.startsWith('data:audio/') ? (
        <audio controls src={src} />
      ) : src.startsWith('data:video/') ? (
        <video controls src={src} />
      ) : null}
      <button className="line" onClick={safe(() => api('download', file))}>
        <Download size={16} />
        {file.name}
      </button>
      {full && (
        <Modal title={file.name} close={() => F(false)} wide>
          <img className="preview" alt={file.name} src={src} />
        </Modal>
      )}
    </div>
  )
}
// Resolve only the inline nodes we inserted at known offsets. A member's
// display name never becomes Markdown syntax or a link destination.
function Rich({ message, ...profile }) {
  const { text, mentions } = message
  let offset = 0
  function render(part, i) {
    const start = offset
    offset += part.length
    if (i % 2)
      return (
        <button
          key={i}
          className="spoiler"
          onClick={(e) => e.currentTarget.classList.toggle('revealed')}
        >
          {part.slice(2, -2)}
        </button>
      )
    let source = '',
      cursor = start
    const tagged = new Map()
    for (const tag of mentions || []) {
      if (tag.start < start || tag.end > offset) continue
      // Editing can put backticks around a tag that was already chosen.
      if ((text.slice(0, tag.start).match(/\x60/g)?.length || 0) % 2) continue
      source += text.slice(cursor, tag.start)
      tagged.set(source.length, tag)
      source += '![mention]()'
      cursor = tag.end
    }
    source += text.slice(cursor, offset)
    return (
      <Markdown
        key={i}
        skipHtml
        remarkPlugins={[gfm]}
        components={{
          img: ({ alt, node }) => {
            const tag = tagged.get(node.position?.start.offset)
            return tag ? (
              <Mention tag={tag} text={text} {...profile} />
            ) : (
              <span>{alt}</span>
            )
          },
          a: ({ href, children, node }) =>
            node.children.some(
              (child) =>
                child.tagName === 'img' &&
                tagged.has(child.position?.start.offset),
            ) ? (
              <span>{children}</span>
            ) : (
              <button
                className="link"
                title={href}
                onClick={safe(() => api('open', { url: href }))}
              >
                {children}
              </button>
            ),
        }}
      >
        {source}
      </Markdown>
    )
  }
  return <div className="md">{text.split(/(\|\|[^|]+\|\|)/g).map(render)}</div>
}
export function Chat({
  s,
  net,
  room,
  name,
  staff,
  open,
  pref,
  filters,
  ask,
  dm,
  dmWritable,
}) {
  const { me, prefs } = s,
    { meta: m, key } = net,
    scope = dm ? room : key + room
  const [{ items, total }, set] = useState({ items: [], total: 0 }),
    [limit, L] = useState(80),
    [file, F] = useState(),
    [draft, T] = useState(() => {
      const value = prefs.drafts?.[scope] ?? prefs.drafts?.[key + room] ?? ''
      return typeof value === 'string' ? { text: value } : value
    }),
    [pop, P] = useState(),
    [edit, E] = useState(),
    [reply, R] = useState(),
    [typing, Y] = useState(),
    [thread, W] = useState(''),
    [poll, V] = useState(''),
    [record, G] = useState(false)
  const box = useRef(),
    input = useRef(),
    files = useRef(),
    rec = useRef(),
    last = useRef(0),
    timer = useRef(),
    first = useRef(true)
  const { text } = draft
  const channel = m.channels.find((c) => c.id === room)
  const mentionContext = { ...m, room, channel, me, blocked: prefs.blocked }
  const writable = dm
    ? dmWritable
    : (m.owner === me ||
        m.members[me]?.role === 'admin' ||
        (grants(m.roles, m.members[me], 'post') &&
          channel?.type !== 'announcement')) &&
      net.status !== 'Denied'
  const q = filters.q,
    pins = filters.pins,
    saved = filters.saved
  useEffect(() => {
    let live = true
    const el = box.current,
      scroll =
        first.current || el.scrollHeight - el.scrollTop - el.clientHeight < 110
    api('messages', { key, room, limit, q, pins, saved, thread }).then((r) => {
      if (live) {
        set(r)
        if (scroll && (r.items.length || !channel?.welcome))
          requestAnimationFrame(() => {
            if (box.current) box.current.scrollTop = box.current.scrollHeight
          })
        first.current = false
      }
    })
    return () => {
      live = false
    }
  }, [
    s.version,
    key,
    room,
    limit,
    q,
    pins,
    saved,
    thread,
    prefs.saved,
    prefs.blocked,
  ])
  useEffect(() => {
    const off = on('typing', ({ key: k, data }) => {
      if (
        (k === key || dm) &&
        room === data.room &&
        !prefs.blocked?.includes(data.typing)
      ) {
        Y(data.typing)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => Y(null), 3200)
      }
    })
    return () => {
      off()
      clearTimeout(timer.current)
      if (rec.current) {
        rec.current.onstop = null
        rec.current.stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])
  useEffect(() => {
    if (edit) return
    const save = () => api('draft', { scope, ...draft })
    const handle = setTimeout(save, 400)
    return () => {
      clearTimeout(handle)
      save()
    }
  }, [draft, edit])
  const send = (body, kind, ref, target = room) => {
    const original =
      ref && (edit?.id === ref ? edit : items.find((x) => x.id === ref))
    return api('send', {
      key: original?.source || key,
      room: target,
      body,
      kind,
      ref,
    })
  }
  const attach = safe(async (f) => {
    if (f) F(await readFile(f))
  })
  const submit = safe(async () => {
    if (!text.trim() && !file) return
    await send(
      {
        ...messageBody(draft, mentionContext),
        file,
        reply: thread || reply?.id,
        ...(poll.trim() ? { poll: poll.trim().split('\n').slice(0, 10) } : {}),
      },
      edit ? 'edit' : 'message',
      edit?.id,
    )
    T({ text: '' })
    F(null)
    E(null)
    R(null)
    P(null)
    V('')
    requestAnimationFrame(() =>
      box.current?.scrollTo(0, box.current.scrollHeight),
    )
  })
  const voice = safe(async () => {
    if (rec.current) {
      rec.current.stop()
      return
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const chunks = [],
      r = new MediaRecorder(stream, { mimeType: 'audio/webm' })
    rec.current = r
    r.ondataavailable = (e) => {
      chunks.push(e.data)
      if (chunks.length >= 100 && r.state === 'recording') r.stop()
    }
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      attach(
        new window.File(chunks, 'Voice message.webm', { type: 'audio/webm' }),
      )
      rec.current = null
      G(false)
    }
    r.start(1000)
    G(true)
  })
  function react(x, e) {
    P(null)
    return send(
      { text: e, active: !x.reactions?.[e]?.includes(me) },
      'reaction',
      x.id,
    )
  }
  const picker = (fn) => (
    <div className="picker">
      {emoji.map((e) => (
        <button key={e} onClick={safe(() => fn(e))}>
          {e}
        </button>
      ))}
    </div>
  )
  const sourceMeta = (x) =>
    x.source ? s.networks.find((n) => n.key === x.source)?.meta : m
  const author = (x) =>
    sourceMeta(x)?.members[x.author]?.name ||
    m.members[x.author]?.name ||
    x.author.slice(0, 9)
  return (
    <div
      className="chat"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (writable) attach(e.dataTransfer.files[0])
      }}
    >
      {thread && (
        <button className="joinCall" onClick={() => W('')}>
          <X size={15} />
          Close thread
        </button>
      )}
      <div
        ref={box}
        className="history"
        role="log"
        aria-label="Messages"
        onClick={(e) => {
          if (!e.target.closest('button')) P(null)
        }}
      >
        {total > items.length && (
          <button className="link" onClick={() => L(limit + 80)}>
            Load earlier messages
          </button>
        )}
        {q || pins || saved ? (
          <div className="results">
            {total} {pins ? 'pinned' : saved ? 'saved' : 'matching'} messages
          </div>
        ) : (
          total <= items.length &&
          (channel?.welcome && !dm ? (
            <ChannelWelcome channel={channel} photo={m.photo} name={m.name} />
          ) : (
            <div className="begin">
              <div className="channelMark">
                {dm ? (
                  <Lock />
                ) : channel?.type === 'forum' ? (
                  <MessagesSquare />
                ) : (
                  <Hash />
                )}
              </div>
              <h2>{dm ? name : 'Welcome to #' + name}</h2>
              <p>
                {channel?.topic ||
                  (dm
                    ? 'Only the selected members receive message keys.'
                    : 'This is the beginning of the channel. Say hello to get things started.')}
              </p>
              {staff && !dm && Object.keys(m.members).length === 1 && (
                <button className="link" onClick={() => open('invite')}>
                  <UserPlus size={16} />
                  Invite people
                </button>
              )}
            </div>
          ))
        )}
        {items.map((x, i) => {
          const origin = sourceMeta(x)
          const a = origin?.members[x.author] || m.members[x.author],
            own = x.author === me,
            orig = items.find((z) => z.id === x.reply)
          const date = new Date(x.time)
          return (
            <div key={x.id + (x.pending ? 'pending' : '')}>
              {x.time > 0 &&
                date.toDateString() !==
                  new Date(items[i - 1]?.time).toDateString() && (
                  <div className="date">
                    {date.toLocaleDateString(undefined, {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </div>
                )}
              <article
                className={x.pending ? 'pending' : ''}
                data-mentioned={mentioned(x, me)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  P(x.id)
                }}
              >
                {!prefs.compact && (
                  <button
                    className="portrait"
                    onClick={() => open('person', x.author)}
                  >
                    <Avatar user={a} />
                  </button>
                )}
                <div className="grow">
                  {orig && (
                    <button
                      className="reply"
                      onClick={() =>
                        document
                          .getElementById(orig.id)
                          ?.scrollIntoView({ block: 'center' })
                      }
                    >
                      <Reply size={14} />
                      <span
                        style={{
                          color: roleColor(
                            sourceMeta(orig)?.roles,
                            sourceMeta(orig)?.members[orig.author],
                          ),
                        }}
                      >
                        {author(orig)}
                      </span>
                      {' · '}
                      {orig.text.slice(0, 64)}
                    </button>
                  )}
                  <div className="by" id={x.id}>
                    <button
                      style={{ color: roleColor(origin?.roles, a) }}
                      onClick={() => open('person', x.author)}
                    >
                      {author(x)}
                    </button>
                    <time>
                      {x.time
                        ? date.toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Queued'}
                    </time>
                    {dm && x.sourceName && <small>{x.sourceName}</small>}
                    {x.pin && <Pin />}
                    {x.edited && <small>edited</small>}
                    {own && (x.pending ? <Clock /> : <CheckCheck />)}
                  </div>
                  {channel?.type === 'forum' && !thread && x.reply == null && (
                    <button className="link" onClick={() => W(x.id)}>
                      <MessagesSquare />
                      Open thread
                    </button>
                  )}
                  <Rich
                    message={x}
                    roles={m.roles}
                    members={m.members}
                    me={me}
                    showProfile={(id) => open('person', id)}
                  />
                  {x.file && <File file={x.file} />}
                  {x.poll?.map((option, n) => (
                    <button
                      className={
                        'vote ' + (x.votes?.[me] === n ? 'selected' : '')
                      }
                      key={n}
                      onClick={safe(() => send({ index: n }, 'vote', x.id))}
                    >
                      {option} ·{' '}
                      {
                        Object.values(x.votes || {}).filter((j) => j === n)
                          .length
                      }
                    </button>
                  ))}
                  <div className="line wrap">
                    {Object.entries(x.reactions || {})
                      .filter(([, u]) => u.length)
                      .map(([e, u]) => (
                        <button
                          key={e}
                          className={
                            'react ' + (u.includes(me) ? 'selected' : '')
                          }
                          onClick={safe(() => react(x, e))}
                        >
                          {e} {u.length}
                        </button>
                      ))}
                  </div>
                  {x.pending && (
                    <div className="line">
                      {x.failed || 'Waiting for host'}
                      {x.failed && (
                        <Icon
                          icon={RefreshCw}
                          label="Retry"
                          onClick={() =>
                            api('pending', { key: x.source || key, uid: x.id })
                          }
                        />
                      )}
                      <Icon
                        label="Discard"
                        icon={Trash2}
                        onClick={() =>
                          api('pending', {
                            key: x.source || key,
                            uid: x.id,
                            discard: true,
                          })
                        }
                      />
                    </div>
                  )}
                  {pop === 'react' + x.id && picker((e) => react(x, e))}
                  {pop === x.id && (
                    <div className="options">
                      {x.text && (
                        <CopyButton
                          text={x.text}
                          label="Copy text"
                          showLabel
                          onCopied={() => P(null)}
                        />
                      )}
                      {(dm || staff) && (
                        <Icon
                          icon={Pin}
                          label={x.pin ? 'Unpin' : 'Pin'}
                          onClick={safe(() => {
                            P(null)
                            return send({ active: !x.pin }, 'pin', x.id)
                          })}
                        />
                      )}
                      <Icon
                        icon={Bookmark}
                        active={prefs.saved?.includes(x.id)}
                        label="Bookmark"
                        onClick={() => {
                          P(null)
                          pref({ saved: toggle(prefs.saved, x.id) })
                        }}
                      />
                      <Icon
                        icon={MessagesSquare}
                        label="Open thread"
                        onClick={() => {
                          W(x.reply || x.id)
                          P(null)
                        }}
                      />
                      <Icon
                        icon={Forward}
                        label="Forward"
                        onClick={() => P('forward' + x.id)}
                      />
                      {own && (
                        <Icon
                          icon={Pencil}
                          label="Edit message"
                          onClick={() => {
                            P(null)
                            T({ text: x.text, mentions: x.mentions })
                            E(x)
                            input.current?.focus()
                          }}
                        />
                      )}
                      {(own || (staff && !dm)) && (
                        <Icon
                          icon={Trash2}
                          label="Delete message"
                          onClick={() => {
                            P(null)
                            open('confirm', {
                              label: 'Delete this message?',
                              run: () => send({}, 'delete', x.id),
                            })
                          }}
                        />
                      )}
                    </div>
                  )}
                  {pop === 'forward' + x.id && (
                    <Modal title="Forward message" close={() => P(null)}>
                      {m.channels.map((c) => (
                        <button
                          key={c.id}
                          className="row"
                          onClick={safe(async () => {
                            await send(
                              { text: x.text, file: x.file },
                              'message',
                              '',
                              c.id,
                            )
                            P(null)
                            notice('Forwarded')
                          })}
                        >
                          # {c.name}
                        </button>
                      ))}
                    </Modal>
                  )}
                </div>
                {!x.pending && (
                  <div className="tools">
                    {x.text && pop !== x.id && (
                      <CopyButton text={x.text} label="Copy text" />
                    )}
                    <Icon
                      icon={Smile}
                      label="React"
                      onClick={() => P('react' + x.id)}
                    />
                    <Icon
                      icon={Reply}
                      label="Reply"
                      onClick={() => {
                        R(x)
                        input.current.focus()
                      }}
                    />
                    <Icon
                      icon={MoreHorizontal}
                      label="More actions"
                      onClick={() => P(pop === x.id ? null : x.id)}
                    />
                  </div>
                )}
              </article>
            </div>
          )
        })}
      </div>
      {writable ? (
        <div className="composer">
          {pop === 'emoji' &&
            picker((e) => {
              T({ ...draft, text: text + e })
              P(null)
              input.current.focus()
            })}
          {(file || reply || edit || pop === 'poll' || poll) && (
            <div className="line context">
              <div className="grow">
                {file?.name ||
                  (reply
                    ? 'Replying to ' + author(reply)
                    : edit
                      ? 'Editing message'
                      : 'Poll options')}
                {(pop === 'poll' || poll) && (
                  <textarea
                    aria-label="Poll options"
                    placeholder="One option per line"
                    value={poll}
                    onChange={(e) => V(e.target.value)}
                  />
                )}
              </div>
              <Icon
                icon={X}
                label="Cancel"
                onClick={() => {
                  if (edit) T({ text: '' })
                  E(null)
                  F(null)
                  R(null)
                  P(null)
                  V('')
                }}
              />
            </div>
          )}
          <div className="composeLine">
            <input
              ref={files}
              hidden
              type="file"
              onChange={(e) => {
                attach(e.target.files[0])
                e.target.value = ''
              }}
            />
            <Icon
              icon={Paperclip}
              label="Attach file"
              disabled={!!edit}
              onClick={() => files.current.click()}
            />
            <MentionInput
              inputRef={input}
              context={mentionContext}
              rows="1"
              aria-label="Message"
              placeholder={
                thread ? 'Reply to thread' : 'Message ' + (dm ? '' : '#') + name
              }
              maxLength={8000}
              draft={draft}
              onDraft={(next) => {
                T(next)
                if (Date.now() - last.current > 2200) {
                  last.current = Date.now()
                  ask('typing', { room }).catch(() => {})
                }
              }}
              onPaste={(e) => {
                if (e.clipboardData.files.length)
                  attach(e.clipboardData.files[0])
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault()
                  submit()
                }
              }}
            />
            <Icon icon={BarChart3} label="Poll" onClick={() => P('poll')} />
            <Icon
              icon={Smile}
              label="Emoji"
              onClick={() => P(pop === 'emoji' ? null : 'emoji')}
            />
            <Icon
              icon={record ? Square : Mic}
              active={record}
              label="Voice message"
              onClick={voice}
            />
            <Icon
              icon={SendHorizontal}
              label="Send"
              disabled={!text.trim() && !file}
              active
              onClick={submit}
            />
          </div>
          <div className="typing" aria-live="polite">
            {typing
              ? m.members[typing]?.name + ' is typing…'
              : net.status !== 'Connected'
                ? 'Messages will wait for the host.'
                : ''}
          </div>
        </div>
      ) : (
        <div className="readOnly">You have read-only access here.</div>
      )}
    </div>
  )
}
