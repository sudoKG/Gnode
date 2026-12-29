import { JoinNotice } from './join-notice'
import { useHistory } from './use-history'
import { useState, useEffect, useRef } from 'react'
import { MessageStatus } from './direct'
import { InlineEdit } from './inline-edit'
import { ImageAttachment } from './image-viewer'
import { PollCreator, PollResults } from './polls'
import { GifPicker, GifButton } from './gifs'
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
  Reply,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
  Download,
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
import { grants, roleColor } from './roles'
import { EmojiPicker, insertEmoji } from './emoji'
const readFile = (f) =>
  new Promise((resolve, reject) => {
    if (f.size > 4 * 1024 * 1024)
      return reject(Error('Choose a file under 4 MiB for this transport.'))
    const r = new FileReader()
    r.onload = () => resolve({ url: r.result, name: f.name })
    r.onerror = () => reject(Error('Could not read file'))
    r.readAsDataURL(f)
  })
const isRecording = (file) => file?.url?.startsWith('data:audio/webm;')
function File({ file, allowBrowser }) {
  const src = file.url
  const image = /^data:image\/(jpeg|jpg|gif|png|webp);/.test(src)
  const download = safe(() => api('download', file))
  return (
    <div className="file">
      {image ? (
        <ImageAttachment
          src={src}
          title={file.name}
          notify={notice}
          download={download}
          browser={
            allowBrowser ? () => api('openImage', { url: src }) : undefined
          }
        />
      ) : src.startsWith('data:audio/') ? (
        <audio
          controls
          src={src}
          aria-label={isRecording(file) ? 'Voice message' : file.name}
        />
      ) : src.startsWith('data:video/') ? (
        <video controls src={src} />
      ) : null}
      {!image && !isRecording(file) && (
        <button className="line" onClick={download}>
          <Download size={16} />
          {file.name}
        </button>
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
import { ReportButton } from './community-tools'
export function Chat({
  s,
  net,
  room,
  name,
  staff,
  open,
  filters,
  ask,
  dm,
  dmWritable,
  go,
  memberMenu,
}) {
  const { me, prefs } = s,
    { meta: m, key } = net,
    scope = dm ? room : key + room
  const [{ items, total, anchor, resultView, earlier, readEdge }, set] =
      useState({
        items: [],
        total: 0,
      }),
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
    [record, G] = useState(false)
  const input = useRef(),
    files = useRef(),
    rec = useRef(),
    last = useRef(0),
    timer = useRef()
  useEffect(() => {
    if (memberMenu.at) P(null)
  }, [memberMenu.at])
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
    pins = filters.pins
  const view = q || pins || thread ? JSON.stringify([q, pins, thread]) : ''
  const hasLocal = total > items.length
  const loadOlder = () => {
    if (hasLocal) L(limit + 80)
    else if (earlier?.more && !earlier.loading) {
      L(limit + 25)
      api('earlier', { key, room }).catch((e) => notice(e.message))
    }
  }
  const [box, bottom] = useHistory({
    loadOlder:
      !view &&
      (hasLocal || (earlier?.more && !earlier.loading && !earlier.retry))
        ? loadOlder
        : null,
    request: api,
    readEdge,
    me,
    network: key,
    room,
    items,
    anchor,
    view,
    ready: resultView === view,
  })
  useEffect(() => {
    let live = true
    api('messages', { key, room, limit, q, pins, thread }).then((r) => {
      if (live) {
        set({ ...r, resultView: view })
        if (r.items.length > limit) L(r.items.length)
      }
    })
    return () => {
      live = false
    }
  }, [s.version, key, room, limit, q, pins, thread, prefs.blocked])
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
    const save = () => api('draft', { scope, ...draft })
    const handle = setTimeout(save, 400)
    return () => {
      clearTimeout(handle)
      save()
    }
  }, [draft])
  const send = (body, kind, ref, target = room) => {
    const original = ref && items.find((x) => x.id === ref)
    if (original?.archived) throw Error('This saved message is read only.')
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
      },
      'message',
    )
    T({ text: '' })
    F(null)
    R(null)
    P(null)
    bottom()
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
    <EmojiPicker
      assets={pop === 'emoji' && !dm ? m.community?.assets : null}
      user={me}
      choose={safe(fn)}
      close={() => P(null)}
    />
  )
  const sourceMeta = (x) =>
    x.source
      ? (
          s.networks.find((n) => n.key === x.source) ||
          s.inbox.peers?.find((n) => n.key === x.source)
        )?.meta
      : m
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
        {(hasLocal || earlier?.more) && (
          <button
            className="link"
            disabled={earlier?.loading}
            onClick={loadOlder}
          >
            {earlier?.loading
              ? 'Loading earlier messages…'
              : earlier?.retry
                ? 'Retry earlier messages'
                : 'Load earlier messages'}
          </button>
        )}
        {q || pins ? (
          <div className="results">
            {total} {pins ? 'pinned' : 'matching'} messages
          </div>
        ) : (
          !hasLocal &&
          !earlier?.more &&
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
          const profile = () => open('person', x.author)
          const authorActions = m.members[x.author]
            ? memberMenu.trigger(x.author, profile)
            : { onClick: profile }
          if (x.join)
            return (
              <JoinNotice
                key={x.id}
                row={x}
                name={author(x)}
                actions={authorActions}
                canGreet={
                  writable &&
                  !own &&
                  net.status === 'Connected' &&
                  !(m.members[me]?.until > Date.now())
                }
                send={(body) => send(body, 'message')}
                notify={notice}
              />
            )
          const date = new Date(x.time)
          return (
            <div
              data-message-id={x.id}
              key={x.id + (x.pending ? 'pending' : '')}
            >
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
                    aria-label={'Profile of ' + author(x)}
                    {...authorActions}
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
                      {...authorActions}
                    >
                      {author(x)}
                    </button>
                    <MessageStatus
                      message={x}
                      own={own}
                      dm={dm}
                      label={date.toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    />
                    {x.archived && <small>Saved on this device</small>}
                    {x.pin && <Pin />}
                    {x.edited && <small>edited</small>}
                  </div>
                  {channel?.type === 'forum' && !thread && x.reply == null && (
                    <button className="link" onClick={() => W(x.id)}>
                      <MessagesSquare />
                      Open thread
                    </button>
                  )}
                  {edit === x.id && own ? (
                    <InlineEdit
                      message={x}
                      context={mentionContext}
                      save={(body) => send(body, 'edit', x.id)}
                      close={() => E((id) => (id === x.id ? null : id))}
                    />
                  ) : (
                    <Rich
                      channels={!dm ? m.channels : undefined}
                      go={go}
                      community={!dm ? m.community : undefined}
                      message={x}
                      roles={m.roles}
                      members={m.members}
                      me={me}
                      showProfile={(id) => open('person', id)}
                    />
                  )}
                  {x.file && (
                    <File
                      file={x.file}
                      allowBrowser={prefs.mode === 'standard'}
                    />
                  )}
                  <PollResults
                    message={x}
                    me={me}
                    vote={safe((index) => send({ index }, 'vote', x.id))}
                  />
                  <div className="line wrap">
                    {Object.entries(x.reactions || {})
                      .filter(([, u]) => u.length)
                      .map(([e, u]) => (
                        <button
                          key={e}
                          className={
                            'react ' + (u.includes(me) ? 'selected' : '')
                          }
                          disabled={x.archived}
                          onClick={safe(() => react(x, e))}
                        >
                          {e} {u.length}
                        </button>
                      ))}
                  </div>
                  {x.pending && (
                    <div className="line">
                      {x.failed ||
                        (x.source?.startsWith('friend:')
                          ? x.room?.split(',').length > 2
                            ? 'Waiting for a group member'
                            : 'Waiting for your friend'
                          : 'Waiting for host')}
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
                      {isRecording(x.file) && (
                        <button
                          className="link"
                          onClick={safe(() => {
                            P(null)
                            return api('download', x.file)
                          })}
                        >
                          <Download size={16} /> Download recording
                        </button>
                      )}
                      {x.text && (
                        <CopyButton
                          text={x.text}
                          label="Copy text"
                          showLabel
                          onCopied={() => P(null)}
                        />
                      )}
                      {!dm && !x.pending && x.author !== me && !m.standby && (
                        <ReportButton
                          message={x}
                          send={(a) => ask('report', a)}
                          done={() => {
                            P(null)
                            notice('Report sent')
                          }}
                        />
                      )}
                      {!x.archived && (dm || staff) && (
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
                      {!x.archived && own && (
                        <Icon
                          icon={Pencil}
                          label="Edit message"
                          onClick={() => {
                            P(null)
                            E(x.id)
                          }}
                        />
                      )}
                      {!x.archived && (own || (staff && !dm)) && (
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
                {!x.pending && edit !== x.id && (
                  <div className="tools">
                    {x.text && pop !== x.id && (
                      <CopyButton text={x.text} label="Copy text" />
                    )}
                    <Icon
                      icon={Smile}
                      disabled={x.archived}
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
          {pop === 'poll' && (
            <Modal title="Create a poll" close={() => P(null)}>
              <PollCreator
                cancel={() => P(null)}
                publish={async (body) => {
                  await send({ ...body, reply: thread || reply?.id }, 'message')
                  P(null)
                  R(null)
                  bottom()
                }}
              />
            </Modal>
          )}
          {pop === 'gif' && (
            <Modal title="Search GIFs" close={() => P(null)} wide>
              <GifPicker
                request={api}
                choose={(asset) => {
                  F(asset)
                  P(null)
                  requestAnimationFrame(() => input.current?.focus())
                }}
              />
            </Modal>
          )}
          {pop === 'emoji' && picker((e) => insertEmoji(input, draft, T, e))}
          {(file || reply) && (
            <div className="line context">
              {/^data:image\/(gif|webp);/.test(file?.url) && (
                <img className="gifDraft" src={file.url} alt="Selected GIF" />
              )}
              <div className="grow">
                {isRecording(file)
                  ? 'Voice message'
                  : file?.name || (reply && 'Replying to ' + author(reply))}
              </div>
              <Icon
                icon={X}
                label="Cancel"
                onClick={() => {
                  F(null)
                  R(null)
                  P(null)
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
            {!window.gnode.member &&
              prefs.mode === 'standard' &&
              prefs.internet !== false && (
                <GifButton open={() => P('gif')} disabled={!!file} />
              )}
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
                ? net.meta?.independent
                  ? net.meta.group
                    ? 'Your message will send when a group member connects.'
                    : 'Your message will send when your friend connects.'
                  : 'Messages will wait for the host.'
                : ''}
          </div>
        </div>
      ) : (
        <div className="readOnly">You have read-only access here.</div>
      )}
    </div>
  )
}
