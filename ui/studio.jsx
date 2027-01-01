import { Resilience } from '../ui/resilience'
import { useState } from 'react'
import { visible, grants, roleIds, builtIn } from '../core/roles.cjs'
import './studio.css'
export const pages = ['Events & identity', 'Safety & access', 'Voice rooms']
async function cover(f) {
  const img = await createImageBitmap(f)
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 180
  const scale = Math.max(640 / img.width, 180 / img.height)
  const w = img.width * scale,
    h = img.height * scale
  canvas.getContext('2d').drawImage(img, (640 - w) / 2, (180 - h) / 2, w, h)
  img.close()
  for (const q of [0.85, 0.7, 0.5, 0.3]) {
    const result = canvas.toDataURL('image/webp', q)
    if (result.length < 42000) return result
  }
  throw Error('Try a simpler banner')
}
export function Banner({ m }) {
  const x = m.studio
  if (!x?.description && !x?.banner && !x?.accent) return null
  return (
    <div className="gnCover" style={{ borderColor: x.accent }}>
      {x.banner && <img src={x.banner} alt="" />}
      <strong style={{ color: x.accent }}>{m.name}</strong>
      <p>{x.description}</p>
    </div>
  )
}
function DevicePanel({ request, prefs, savePrefs, run }) {
  const [auto, enable] = useState(false),
    [sync, setSync] = useState({}),
    [d, set] = useState(),
    [ids, choose] = useState([]),
    [id, change] = useState('')
  async function refresh() {
    const r = await request('devices', { action: 'list' })
    enable(await request('syncDevice', { action: 'status' }))
    setSync(await request('syncDevice', { action: 'details' }))
    set(r)
    choose(r.allowed.length ? r.allowed : [r.current])
  }
  return (
    <details>
      <summary>Devices & encrypted sync</summary>
      <p>
        Approval applies to this Network. Adding a list blocks older clients and
        standalone web accounts here. Keep another approved device available.
        Removing a device cannot erase copies, change shared account keys or
        revoke access on other Networks or stale offline hosts.
      </p>
      <button onClick={() => run(refresh)}>Check linked devices</button>
      {d && (
        <>
          <p>
            {d.allowed.length
              ? 'Only listed devices can reconnect.'
              : 'Any linked account device can currently connect.'}
          </p>
          {[...new Set([d.current, ...d.allowed, ...ids, ...d.online])].map(
            (k) => (
              <div key={k}>
                <label>
                  <input
                    type="checkbox"
                    checked={ids.includes(k)}
                    disabled={k === d.current}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...ids, k]
                          : ids.filter((v) => v !== k),
                      )
                    }
                  />{' '}
                  {k === d.current
                    ? 'This device'
                    : d.online.includes(k)
                      ? 'Online'
                      : 'Offline'}{' '}
                  · <code>{k}</code>
                </label>
                {k !== d.current && d.allowed.includes(k) && savePrefs && (
                  <button
                    onClick={() =>
                      run(() =>
                        request('syncDevice', {
                          action: 'send',
                          target: k,
                          data: prefs,
                        }),
                      )
                    }
                  >
                    Send appearance & drafts
                  </button>
                )}
              </div>
            ),
          )}
          <input
            placeholder="Verified public device ID"
            value={id}
            onChange={(e) => change(e.target.value.trim())}
          />
          <button
            disabled={!id || ids.includes(id)}
            onClick={() => {
              choose([...ids, id])
              change('')
            }}
          >
            Add device
          </button>
          <button
            className="primary"
            disabled={ids.length < 2 && !d.allowed.length}
            onClick={() =>
              run(async () => {
                await request('devices', {
                  action: 'update',
                  ids,
                  previous: d.allowed,
                })
                await refresh()
              })
            }
          >
            Apply device list
          </button>
          {d.allowed.length > 0 && (
            <>
              <button
                onClick={() =>
                  run(async () => {
                    await request('devices', {
                      action: 'update',
                      ids: [],
                      previous: d.allowed,
                    })
                    await refresh()
                  })
                }
              >
                Allow all linked devices
              </button>
              <label>
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={(e) => {
                    const value = e.target.checked
                    run(async () =>
                      enable(
                        await request('syncDevice', {
                          action: 'auto',
                          enable: value,
                          data: prefs,
                        }),
                      ),
                    )
                  }}
                />
                Automatically share appearance and text channel drafts with
                approved devices
              </label>
              <p>
                Enable on both devices. Changes queue offline and resume at the
                primary host. Pending local edits take priority in the same
                field.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={!!sync.workspace}
                  onChange={(e) => {
                    const enable = e.target.checked
                    run(async () => {
                      await request('syncDevice', {
                        action: 'workspace',
                        enable,
                      })
                      await refresh()
                    })
                  }}
                />{' '}
                Sync my account across these approved devices
              </label>
              <p>
                Enable here on both devices. Shares Internet Network
                memberships, friend and group links, appearance, and text drafts
                including DMs. Histories load from available hosts or trusted
                friends. Hosting keys and direct connection permissions stay on
                this device. Re-enable to add newly approved devices.
              </p>
              {auto && (
                <div className="nsStack">
                  <small role="status">
                    {sync.pending
                      ? 'Changes waiting to send'
                      : sync.sent
                        ? 'Last sent ' + new Date(sync.sent).toLocaleString()
                        : 'Automatic sync on'}
                    {sync.received
                      ? ' · Last received ' +
                        new Date(sync.received).toLocaleString()
                      : ''}
                  </small>
                  <button
                    type="button"
                    onClick={() =>
                      run(async () =>
                        setSync(
                          await request('syncDevice', {
                            action: 'now',
                            data: prefs,
                          }),
                        ),
                      )
                    }
                  >
                    Sync now
                  </button>
                </div>
              )}
              {savePrefs && (
                <button
                  onClick={() =>
                    run(async () => {
                      const { data } = await request('syncDevice', {
                        action: 'get',
                      })
                      await savePrefs({
                        ...prefs,
                        ...data,
                        drafts: { ...prefs.drafts, ...data.drafts },
                      })
                    })
                  }
                >
                  Import latest settings & drafts
                </button>
              )}
            </>
          )}
          <p>
            History loads from the Network when connected. Import replaces
            matching drafts and preferences. Verify device IDs in person before
            approving.
          </p>
        </>
      )}
    </details>
  )
}
export function Studio({
  page,
  request,
  staff,
  owner,
  m,
  net,
  me,
  run,
  ready,
  busy,
  prefs,
  savePrefs,
}) {
  const x = m.studio || {},
    people = Object.entries(m.members),
    voice = m.channels.filter((c) => c.type === 'voice')
  const [v, set] = useState({
    user: me,
    name: m.members[me]?.nickname || '',
    limit: x.raid || 0,
    minutes: 0,
    afk: x.afk || '',
    idle: x.idle || 10,
    description: x.description || '',
    accent: x.accent || '#52d9f7',
    banner: x.banner || '',
    roles: Object.keys(m.roles || {}).sort(
      (a, b) => (m.roles[a].rank || 100) - (m.roles[b].rank || 100),
    ),
    icons: Object.fromEntries(
      Object.entries(m.roles || {}).map(([k, r]) => [k, r.icon || '']),
    ),
    room: '',
    dest: voice[0]?.id || '',
    offline: [],
    bot: '',
    commands: '',
    rooms: [],
    paused: false,
    extra: [],
  })
  const patch = (a) => set((s) => ({ ...s, ...a })),
    input = (k) => ({
      value: v[k] ?? '',
      onChange: (e) => patch({ [k]: e.target.value }),
    })
  const act = (action, args = {}) =>
    run(() => request('studio', { action, ...args }))
  const button = (label, action, args) => (
    <button type="button" onClick={() => act(action, args)}>
      {label}
    </button>
  )
  const members = people.map(([k, p]) => (
    <option key={k} value={k}>
      {p.name} · {k.slice(0, 6)}
    </option>
  ))
  const rooms = voice.map((c) => (
    <option key={c.id} value={c.id}>
      {c.name}
    </option>
  ))
  const toggle = (key, k) => ({
    type: 'checkbox',
    checked: v[key].includes(k),
    onChange: (e) =>
      patch({
        [key]: e.target.checked
          ? [...v[key], k]
          : v[key].filter((i) => i !== k),
      }),
  })
  const move = (a, b) => {
    if (a < 0 || b < 0 || b >= v.roles.length) return
    const roles = [...v.roles]
    roles.splice(b, 0, ...roles.splice(a, 1))
    patch({ roles })
  }
  const hosts = [...new Set((m.sharing?.hosts || []).map((h) => h.user))],
    copies = hosts.filter(
      (k) => m.sharing.ready?.includes(k) && !v.offline.includes(k),
    )
  const person = m.members[v.user] || {},
    sim = {
      ...person,
      ...(v.extra.length
        ? { role: v.extra[0], extraRoles: v.extra.slice(1) }
        : {}),
    },
    meta = { ...m, members: { ...m.members, [v.user]: sim } }
  return (
    <div className="gnTools">
      <h3>{page}</h3>
      {page === pages[0] && (
        <>
          <Banner m={m} />
          <details open>
            <summary>My Network nickname</summary>
            <input
              placeholder={m.members[me]?.name}
              maxLength={32}
              {...input('name')}
            />
            {button('Save nickname', 'nickname', { user: me, name: v.name })}
          </details>
          <details open>
            <summary>Upcoming events</summary>
            {!x.events?.length && <p>No plans yet.</p>}
            {x.events?.map((e) => (
              <div key={e.id}>
                <b>{e.title}</b>
                <p>
                  {new Date(e.at).toLocaleString()} ·{' '}
                  {voice.find((c) => c.id === e.room)?.name} {e.going.length}{' '}
                  going
                </p>
                {button(e.going.includes(me) ? 'Leave event' : 'RSVP', 'rsvp', {
                  event: e.id,
                  going: !e.going.includes(me),
                })}
                {staff &&
                  button('Cancel event', 'cancelEvent', { event: e.id })}
              </div>
            ))}
            {staff && (
              <>
                <input
                  placeholder="Event name"
                  maxLength={80}
                  {...input('title')}
                />
                <input type="datetime-local" {...input('date')} />
                <select {...input('room')}>
                  <option value="">No voice room</option>
                  {rooms}
                </select>
                {button('Schedule', 'event', {
                  title: v.title,
                  at: new Date(v.date).getTime(),
                  room: v.room,
                })}
              </>
            )}
          </details>
          {staff && (
            <details>
              <summary>Network appearance</summary>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files[0]
                  if (f) run(async () => patch({ banner: await cover(f) }))
                }}
              />
              <input type="color" {...input('accent')} />
              <textarea
                placeholder="Network description"
                maxLength={260}
                {...input('description')}
              />
              <Banner m={{ ...m, studio: v }} />
              <button onClick={() => patch({ banner: '' })}>
                Remove banner
              </button>
              {button('Save appearance', 'appearance', {
                banner: v.banner,
                accent: v.accent,
                description: v.description,
              })}
            </details>
          )}
          {owner && (
            <details>
              <summary>Role priority & icons</summary>
              <p>
                Highest role supplies the member color. Permissions combine
                across assigned roles.
              </p>
              {v.roles.map((k, i) => (
                <div
                  key={k}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', k)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) =>
                    move(
                      v.roles.indexOf(e.dataTransfer.getData('text/plain')),
                      i,
                    )
                  }
                >
                  <b>{m.roles[k]?.name}</b>{' '}
                  <input
                    aria-label="Role icon"
                    style={{ width: 68 }}
                    maxLength={8}
                    value={v.icons[k]}
                    onChange={(e) =>
                      patch({ icons: { ...v.icons, [k]: e.target.value } })
                    }
                  />
                  <button onClick={() => move(i, i - 1)}>↑</button>
                  <button onClick={() => move(i, i + 1)}>↓</button>
                </div>
              ))}
              {button('Save priorities', 'hierarchy', {
                order: v.roles,
                icons: v.icons,
              })}
            </details>
          )}
        </>
      )}
      {page === pages[1] && (
        <>
          <details open>
            <summary>Privacy check</summary>
            <p>
              Messages are encrypted for their recipients. The active host can
              see connecting addresses. Direct calls and trusted direct friends
              can expose your IP to peers.
            </p>
            <p>
              {m.listed ? 'Publicly discoverable' : 'Unlisted'} ·{' '}
              {prefs?.mode || 'standard'} routing ·{' '}
              {prefs?.directFriends === false
                ? 'Direct friends off'
                : 'Review trusted friends before connecting directly'}
              .
            </p>
            <p>
              {prefs?.webMembers
                ? 'Web joins enabled. The gateway sees connection metadata.'
                : 'Web hosting disabled on this device.'}{' '}
              {prefs?.ice
                ? 'Check your TURN provider before calling.'
                : 'Use a host tunnel or configure TURN to avoid direct calls.'}
            </p>
          </details>
          <details>
            <summary>What if the primary goes offline?</summary>
            <Resilience
              sharing={m.sharing}
              connected={net.status === 'Connected'}
              standby={m.standby}
              offline={v.offline}
            />
            <p>Select additional hosts to take offline in this simulation.</p>
            {hosts.map((k) => (
              <label key={k}>
                <input {...toggle('offline', k)} />
                {m.members[k]?.name} ·{' '}
                {m.sharing.ready?.includes(k) ? 'Ready' : 'Unconfirmed'}
              </label>
            ))}
            <p>
              {copies.length
                ? copies.length +
                  ' ready host(s) remain. Actual reachability depends on their connections.'
                : 'No confirmed backup remains. Invite members to host.'}
            </p>
          </details>
          {!window.gnode?.web && net.pool?.enabled && (
            <details>
              <summary>Volunteer file cache</summary>
              <p>
                Cache encrypted files addressed to you for up to seven days. On
                Mesh, other volunteers can fill gaps in your cache and fetch
                chunks addressed to them. Hosting limits apply. Turning this off
                removes your cached copies.
              </p>
              <button
                onClick={() =>
                  run(() =>
                    request('transferPart', {
                      action: 'cache',
                      enable: !net.pool.cacheFiles,
                    }),
                  )
                }
              >
                {net.pool.cacheFiles
                  ? 'Stop caching'
                  : 'Cache files for members'}
              </button>
            </details>
          )}
          {!window.gnode?.web && (
            <DevicePanel {...{ request, prefs, savePrefs, run }} />
          )}
          {staff && (
            <>
              <details>
                <summary>Join protection</summary>
                <p>
                  {x.lockedUntil > Date.now()
                    ? 'Locked until ' + new Date(x.lockedUntil).toLocaleString()
                    : 'Joins open'}
                </p>
                <select {...input('limit')}>
                  {[0, 3, 5, 10, 20].map((n) => (
                    <option key={n} value={n}>
                      {n
                        ? n + ' joins per minute, then lock for 10 min'
                        : 'No automatic limit'}
                    </option>
                  ))}
                </select>
                <select {...input('minutes')}>
                  {[0, 10, 60, 1440].map((n) => (
                    <option key={n} value={n}>
                      {n ? 'Pause joins for ' + n + ' min' : 'Open joins'}
                    </option>
                  ))}
                </select>
                {button('Apply join policy', 'raid', {
                  limit: +v.limit,
                  minutes: +v.minutes,
                })}
              </details>
              <details>
                <summary>Preview permissions</summary>
                <select {...input('user')}>{members}</select>
                <p>
                  Current roles ·{' '}
                  {roleIds(person)
                    .map((k) => m.roles[k]?.name || builtIn[k])
                    .join(', ')}
                  . Select alternatives to simulate.
                </p>
                {Object.entries({ ...builtIn, ...m.roles }).map(([k, r]) => (
                  <label key={k}>
                    <input {...toggle('extra', k)} />
                    {r.name || r}
                  </label>
                ))}
                <p>
                  Visible ·{' '}
                  {m.channels
                    .filter((c) => visible(meta, c, v.user))
                    .map((c) => c.name)
                    .join(', ') || 'None'}
                </p>
                <p>
                  Role grants ·{' '}
                  {[
                    'post',
                    'voice',
                    'watchPlayback',
                    'mentionEveryone',
                    'mentionHere',
                    'mentionRoles',
                  ]
                    .filter(
                      (k) => v.user === m.owner || grants(m.roles, sim, k),
                    )
                    .join(', ') || 'None'}
                </p>
              </details>
            </>
          )}
          {owner && (
            <details>
              <summary>Bot permissions</summary>
              <p>
                Use a dedicated bot account. Channel limits apply to future
                access. Only compatible bots honor command lists.
              </p>
              <select
                value={v.bot}
                onChange={(e) => {
                  const bot = e.target.value,
                    b = m.members[bot]?.bot
                  patch({
                    bot,
                    rooms: b?.rooms || [],
                    commands: b?.commands.join(' ') || '',
                    paused: !!b?.paused,
                  })
                }}
              >
                <option value="">Select bot account</option>
                {members}
              </select>
              {v.bot && (
                <>
                  {m.channels
                    .filter((c) => c.type !== 'voice')
                    .map((c) => (
                      <label key={c.id}>
                        <input {...toggle('rooms', c.id)} />
                        {c.name}
                      </label>
                    ))}
                  <input
                    placeholder="Commands separated by spaces"
                    {...input('commands')}
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={v.paused}
                      onChange={(e) => patch({ paused: e.target.checked })}
                    />
                    Paused
                  </label>
                  {m.members[v.bot]?.bot && (
                    <p>
                      {m.members[v.bot].bot.posts || 0} posts since registration
                      ·{' '}
                      {m.members[v.bot].bot.lastPost
                        ? new Date(
                            m.members[v.bot].bot.lastPost,
                          ).toLocaleString()
                        : 'No activity'}
                    </p>
                  )}
                  {button('Apply restrictions', 'bot', {
                    user: v.bot,
                    commands: v.commands,
                    rooms: v.rooms,
                    paused: v.paused,
                  })}
                </>
              )}
            </details>
          )}
        </>
      )}
      {page === pages[2] && (
        <>
          {staff && (
            <details open>
              <summary>Idle members</summary>
              <select {...input('afk')}>
                <option value="">Stay in current room</option>
                {rooms}
              </select>
              <select {...input('idle')}>
                {[5, 10, 15, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
              {button('Save AFK channel', 'afk', {
                room: v.afk,
                minutes: +v.idle,
              })}
            </details>
          )}
          {voice.map((c) => {
            const stage = x.stage?.[c.id]
            return (
              <details key={c.id} open>
                <summary>
                  {c.name}
                  {stage ? ' · Stage' : ''}
                </summary>
                {staff &&
                  button(stage ? 'End stage' : 'Start stage', 'stage', {
                    room: c.id,
                    on: !stage,
                  })}
                {stage &&
                  m.members[me]?.voice === c.id &&
                  button(
                    stage.hands.includes(me) ? 'Lower hand' : 'Raise hand',
                    'hand',
                    { raise: !stage.hands.includes(me) },
                  )}
                {people
                  .filter(([, p]) => p.voice === c.id)
                  .map(([user, p]) => (
                    <div key={user}>
                      <p>
                        {p.name} {stage?.hands.includes(user) && '✋'}
                      </p>
                      {staff && user !== me && user !== m.owner && (
                        <>
                          {stage &&
                            button(
                              stage.speakers.includes(user)
                                ? 'Return to audience'
                                : 'Invite to speak',
                              'speaker',
                              {
                                room: c.id,
                                user,
                                on: !stage.speakers.includes(user),
                              },
                            )}
                          {['muted', 'deaf'].map((control, i) => (
                            <span key={control}>
                              {button(
                                (x.voice?.[user]?.[control] ? 'Un' : '') +
                                  (i ? 'deafen' : 'mute'),
                                'voiceControl',
                                {
                                  user,
                                  control,
                                  on: !x.voice?.[user]?.[control],
                                },
                              )}
                            </span>
                          ))}
                          <select {...input('dest')}>{rooms}</select>
                          {button('Move', 'voiceControl', {
                            user,
                            control: 'move',
                            room: v.dest,
                          })}
                          {button('Disconnect', 'voiceControl', {
                            user,
                            control: 'disconnect',
                          })}
                        </>
                      )}
                    </div>
                  ))}
              </details>
            )
          })}
        </>
      )}
    </div>
  )
}
