import { Hosting } from './hosting'
import { Devices } from './devices'
import { NetworkIcon, PhotoPicker } from './photo'
import { RoleSelect, roleColor } from './roles'
import { HostingGuide, NewConversation } from './direct'
import { inviteInfo } from './invite-info'
import { useState, useEffect } from 'react'
import {
  Plus,
  Link2,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Trash2,
  Copy,
  ShieldCheck,
  MessageCircle,
  UserPlus,
  Network,
  KeyRound,
  Radio,
} from 'lucide-react'
import {
  api,
  Icon,
  Modal,
  Toggle,
  Input,
  Select,
  notice,
  safe,
  Avatar,
  AvatarInput,
  CopyButton,
} from './shared'
export const toggle = (list = [], id) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
export function Dialogs({
  calling,
  modal,
  close,
  open,
  s,
  net,
  choose,
  selectDM,
  setRoom,
  ask,
  pref,
  startCall,
}) {
  const { type, data } = modal
  const m = net?.meta,
    me = s.me,
    prefs = s.prefs
  const [v, set] = useState(
    type === 'create' && data?.privateDM
      ? { hosting: 'community', name: 'Private chat' }
      : type === 'settings'
        ? { ...prefs, ...s.profile }
        : type === 'channel'
          ? data || { type: 'text' }
          : type === 'join'
            ? { link: data || '', internet: prefs.internet ?? true }
            : type === 'network'
              ? { name: m.name }
              : type === 'invite'
                ? {
                    days: '7',
                    uses: '10',
                    internet: net.publicDht,
                    bridge: net.bridge || '',
                  }
                : {},
  )
  const [tab, T] = useState('Profile'),
    [devices, dev] = useState([]),
    [stats, st] = useState({}),
    [qr, Q] = useState(),
    [busy, B] = useState(false),
    [preparing, prepare] = useState(false)
  const photoPicker = (
    <PhotoPicker
      name={v.name}
      photo={v.photo ?? (type === 'network' ? m?.photo : '')}
      change={(photo) => update('photo', photo)}
      busy={preparing}
      onBusy={prepare}
      disabled={busy}
    />
  )
  useEffect(() => {
    if (type === 'settings') {
      api('stats').then(st)
      navigator.mediaDevices
        .enumerateDevices()
        .then(dev)
        .catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (v.link && type === 'invite')
      api('qr', { text: v.link })
        .then(Q)
        .catch(() => {})
  }, [v.link])
  const update = (key, val) => set((x) => ({ ...x, [key]: val }))
  const input = (key, label, props = {}) => (
    <Input
      label={label}
      value={v[key]}
      onChange={(x) => update(key, x)}
      {...props}
    />
  )
  const select = (key, label, choices) => (
    <Select
      label={label}
      choices={choices}
      value={v[key] || Object.keys(choices)[0]}
      onChange={(x) => update(key, x)}
    />
  )
  const check = (k, text) => (
    <Toggle checked={v[k]} onChange={(x) => update(k, x)}>
      {text}
    </Toggle>
  )
  function form(title, button, fn, children, wide) {
    return (
      <Modal title={title} close={close} wide={wide}>
        <form
          className="stack"
          onSubmit={safe(async (e) => {
            e.preventDefault()
            if (busy || preparing) return
            B(true)
            try {
              if ((await fn()) !== false) close()
            } finally {
              B(false)
            }
          })}
        >
          {children}
          {button && (
            <button disabled={busy || preparing} className="primary">
              {button}
              <ArrowRight />
            </button>
          )}
        </form>
      </Modal>
    )
  }
  const action = (label, fn, icon, cls = 'secondary') => (
    <button type="button" className={cls} onClick={safe(fn)}>
      {icon}
      {label}
    </button>
  )
  const staff =
    m && !m.standby && (m.owner === me || m.members[me]?.role === 'admin')
  const owner = !m?.standby && m?.owner === me
  const info = inviteInfo(v.link || '')
  const internetOptions = (
    <>
      {check('internet', 'Internet invites')}
      <p>
        Allow remote members to find this Network via{' '}
        {prefs.bootstrap ? 'custom' : 'public'} HyperDHT. Discovery peers can
        see your IP. This setting applies to the Network.
      </p>
      {v.internet &&
        input('bridge', 'Optional gnode relay', {
          placeholder: 'relay.example.org:45821',
          maxLength: 260,
        })}
    </>
  )
  if (type === 'hosting') return <Hosting {...{ net, me, ask, prefs, close }} />
  if (type === 'add')
    return form(
      'Add a Network',
      null,
      null,
      <>
        {action('Create Network', () => open('create'), <Plus />, 'primary')}
        {action('Join with an invite', () => open('join'), <Link2 />)}
      </>,
    )
  if (type === 'create')
    return form(
      'Create Network',
      v.hosting === 'dedicated'
        ? 'Connect to dedicated host'
        : 'Create Network',
      async () =>
        choose(await api(v.hosting === 'dedicated' ? 'join' : 'create', v)),
      <>
        {select('hosting', 'Hosting', {
          owner: 'Owner only',
          trusted: 'Trusted members',
          community: 'Community hosting',
          dedicated: 'Dedicated host',
        })}
        {v.hosting === 'dedicated' ? (
          <>
            <p>
              Run gnode-host on the computer that will stay online. Paste its
              one-use owner link here to claim the Network. The link gives
              ownership to the first person who uses it.
            </p>
            {input('link', 'Dedicated host setup link', {
              required: true,
              placeholder: 'gnode://join/…',
            })}
          </>
        ) : (
          <>
            <p>
              Start a Network on this computer. Members you authorize can help
              keep it online.
            </p>
            {photoPicker}
            {input('name', 'Network name', {
              required: true,
              autoFocus: true,
              maxLength: 48,
              placeholder: 'Friday night crew',
            })}
            {v.hosting && v.hosting !== 'owner' && (
              <p>
                Members opt in under Network hosting. Choose trusted members
                there after they join.
              </p>
            )}
            {select('template', 'Starting channels', {
              basic: 'General & Lounge',
              gaming: 'Gaming',
              community: 'Community',
            })}
            {prefs.mode === 'standard' && (
              <>
                {check('lan', 'Allow anyone on my LAN to find and join')}
                {internetOptions}
              </>
            )}
          </>
        )}
      </>,
    )
  if (type === 'join')
    return form(
      'Join a Network',
      'Join Network',
      async () => choose(await api('join', v)),
      <>
        <p>
          Use an invitation from someone you trust. Standard connections reveal
          your IP to the host.
        </p>
        {input('link', 'Invite link', {
          autoFocus: true,
          required: true,
          placeholder: 'gnode://join/…',
        })}
        {prefs.mode === 'standard' &&
          action('Find public Networks on this LAN', async () => {
            const found = await api('discover')
            update('found', found)
            if (!found.length) notice('No public Networks found nearby')
          })}
        {v.found?.map((n) => (
          <button
            key={n.key}
            className="row"
            type="button"
            onClick={() => update('link', n.link)}
          >
            {n.name} · {n.key.slice(0, 10)}
          </button>
        ))}
        {prefs.mode !== 'standard' ? (
          <p>Using {prefs.mode} routing only.</p>
        ) : info?.internet ? (
          <>
            {check('internet', 'Use Internet discovery for this Network')}
            <p>
              Discovery peers can see your IP.{' '}
              {info.bridge && 'Fallback relay · ' + info.bridge}
            </p>
          </>
        ) : (
          info && (
            <p>
              Direct invite. For remote access ask the host to generate a new
              link with Internet invites enabled.
            </p>
          )
        )}
      </>,
    )
  if (type === 'backup' || type === 'restore') {
    const save = type === 'backup'
    return form(
      save ? 'Back up this device' : 'Restore identity',
      save ? 'Save encrypted backup' : 'Open backup',
      async () => {
        if (await api(type, v)) {
          notice(save ? 'Backup saved' : 'Backup restored')
        } else return false
      },
      <>
        <p>
          {save
            ? 'Includes all accounts on this computer, local history and hosted Networks. Keep this file and its password safe. There is no password reset.'
            : 'Select the encrypted .gnode file after entering its password. Stop the previous host before restoring.'}
        </p>
        {input('password', 'Backup password', {
          type: 'password',
          required: true,
          minLength: 10,
          placeholder: 'At least 10 characters',
          autoFocus: true,
        })}
      </>,
    )
  }
  if (type === 'devices')
    return (
      <Modal title="Linked devices" close={close}>
        <Devices
          s={s}
          calling={calling}
          run={(args) => api('device', args)}
          copy={(text) => api('copy', { text })}
          close={close}
        />
      </Modal>
    )
  if (type === 'settings')
    return form(
      'Settings',
      'Save changes',
      async () => {
        const { name, bio, pronouns, status, presence, avatar, ...options } = v
        await api('prefs', options)
        await api('profile', { name, bio, pronouns, status, presence, avatar })
      },
      <>
        <div className="tabs">
          {['Profile', 'Appearance', 'Connections', 'Voice', 'Storage'].map(
            (x) => (
              <button
                type="button"
                key={x}
                className={tab === x ? 'selected' : ''}
                onClick={() => T(x)}
              >
                {x}
              </button>
            ),
          )}
        </div>
        {tab === 'Profile' && (
          <>
            {action('Linked devices', () => open('devices'), <Link2 />)}
            <AvatarInput value={v} change={set} />
            <div className="cols">
              {input('name', 'Display name', { required: true, maxLength: 32 })}
              {input('pronouns', 'Pronouns', { maxLength: 32 })}
            </div>
            {input('bio', 'About me', { maxLength: 300 })}
            <div className="cols">
              {input('status', 'Custom status', { maxLength: 64 })}
              {select('presence', 'Presence', {
                online: 'Online',
                idle: 'Idle',
                busy: 'Do not disturb',
                invisible: 'Invisible',
              })}
            </div>
            <div className="key">
              Identity <code>{me}</code>
              <CopyButton text={me} />
            </div>
            {action('Show identity QR', async () =>
              Q(await api('qr', { text: me })),
            )}
            {qr && <img className="qr" src={qr} alt="Identity QR code" />}
            {check('alerts', 'Desktop notifications')}
            {check('discreet', 'Hide Network and sender in alerts')}
          </>
        )}
        {tab === 'Appearance' && (
          <>
            {select('theme', 'Theme', {
              dark: 'Midnight',
              light: 'Daylight',
              contrast: 'High contrast',
            })}
            {select('accent', 'Accent', {
              cyan: 'Glacier',
              green: 'Mint',
              purple: 'Lilac',
              amber: 'Apricot',
            })}
            {select('size', 'Message text', {
              15: 'Default',
              13: 'Small',
              17: 'Large',
              20: 'Extra large',
            })}
            {check('compact', 'Compact messages')}
            {check('reduced', 'Reduce motion')}
            {check('tray', 'Keep running in the tray when closed')}
            {check('startup', 'Launch at login when installed')}
          </>
        )}
        {tab === 'Connections' && (
          <>
            <div className="info">
              <Radio /> {stats.hosts} hosted here · {stats.clients} saved
              Networks
            </div>
            {net && (
              <p>
                {m?.name} · {net.status} {net.via}{' '}
                {net.port && '· Hosting on port ' + net.port} · {net.pending}{' '}
                pending{' '}
                {net.publicDht && net.local
                  ? net.announced
                    ? '· Discovery active'
                    : '· Discovery pending'
                  : ''}
              </p>
            )}
            {select('mode', 'Remote Network connections', {
              standard: 'Standard · direct with fallback',
              relay: 'Privacy · fixed TCP relay only',
              tor: 'High privacy · Tor onion only',
            })}
            {v.mode === 'standard' && (
              <>
                {check('internet', 'Allow HyperDHT for Internet invites')}
                <p>
                  Uses public HyperDHT nodes unless you specify your own.
                  Discovery exposes your IP.
                </p>
                {input('bootstrap', 'Custom bootstrap nodes', {
                  placeholder: 'host:port,host:port',
                })}
              </>
            )}
            {v.mode !== 'tor'
              ? input('relay', 'TCP relay for one Network', {
                  placeholder: 'relay.example.org:4500',
                  required: v.mode === 'relay',
                })
              : input('onion', 'Network onion service', {
                  placeholder: 'address.onion:4500',
                  required: true,
                })}
            <p>
              {v.mode === 'tor'
                ? 'Requires local Tor SOCKS on port 9050. Calls are disabled.'
                : v.mode === 'relay'
                  ? 'Only this relay is used for remote text. Calls require TURN. The relay sees your IP.'
                  : 'Your host and call participants can see your IP.'}{' '}
              Locally hosted listeners remain active.
            </p>
          </>
        )}
        {tab === 'Voice' && (
          <>
            {action('Refresh audio and video devices', async () => {
              const s = await navigator.mediaDevices.getUserMedia({
                audio: true,
              })
              s.getTracks().forEach((t) => t.stop())
              dev(await navigator.mediaDevices.enumerateDevices())
            })}
            {['audioinput', 'audiooutput', 'videoinput'].map((k, i) => (
              <div key={k}>
                {select(
                  ['mic', 'output', 'camera'][i],
                  ['Microphone', 'Speaker', 'Camera'][i],
                  {
                    '': 'System default',
                    ...Object.fromEntries(
                      devices
                        .filter((d) => d.kind === k && d.deviceId)
                        .map((d, j) => [
                          d.deviceId,
                          d.label || 'Device ' + (j + 1),
                        ]),
                    ),
                  },
                )}
              </div>
            ))}
            {check('ptt', 'Push to talk · right Ctrl while focused')}
            {check('raw', 'Disable noise, echo and gain processing')}
            <div className="cols">
              {select('width', 'Share width', {
                1920: '1920',
                1280: '1280',
                2560: '2560',
                3840: '3840',
              })}
              {select('fps', 'Share frame rate', {
                30: '30 fps',
                60: '60 fps',
                15: '15 fps',
              })}
            </div>
            {input('ice', 'STUN or TURN URL', {
              placeholder: 'turns:relay.example.org:5349',
            })}
            <div className="cols">
              {input('turnUser', 'TURN username')}
              {input('turnPass', 'TURN credential', { type: 'password' })}
            </div>
            <p>Rejoin a call to apply device changes.</p>
          </>
        )}
        {tab === 'Storage' && (
          <>
            <p>
              {((stats.size || 0) / 1048576).toFixed(2)} MB in the encrypted
              local database. Includes saved messages, files and hosted
              Networks.
            </p>
            {action(
              'Save encrypted backup',
              () => open('backup'),
              <KeyRound />,
            )}
            {(prefs.blocked || []).map((id) => (
              <button
                type="button"
                key={id}
                className="secondary"
                onClick={() => update('blocked', toggle(v.blocked, id))}
              >
                {v.blocked?.includes(id) ? 'Unblock' : 'Block'}{' '}
                {id.slice(0, 16)}
              </button>
            ))}
          </>
        )}
      </>,
      true,
    )
  if (type === 'invite')
    return form(
      'Invite people',
      v.link ? null : 'Generate invite',
      async () => {
        if (
          net.local &&
          prefs.mode === 'standard' &&
          (!!v.internet !== !!net.publicDht || v.bridge !== (net.bridge || ''))
        )
          await api('reach', {
            key: net.key,
            on: !!v.internet,
            bridge: v.bridge,
          })
        update(
          'link',
          await ask('invite', {
            days: +(v.days || 7),
            uses: +(v.uses || 10),
            role: v.role,
          }),
        )
        return false
      },
      v.link ? (
        <>
          {qr && <img className="qr" src={qr} alt="Invite QR code" />}
          <div className="line">
            <input
              aria-label="Invite link"
              readOnly
              value={v.link}
              onFocus={(e) => e.target.select()}
            />
            <CopyButton text={v.link} />
          </div>
          <p>
            Send privately. The link contains host addresses and an access code.
          </p>
          {info?.internet && (
            <p>
              Internet invite ·{' '}
              {net.local
                ? net.announced
                  ? 'Discovery active'
                  : net.discoveryError
                    ? 'Discovery unavailable, retrying'
                    : 'Starting discovery…'
                : 'Discovery enabled'}{' '}
              {net.bridge &&
                net.local &&
                (net.relayReady ? '· Relay ready' : '· Relay pending')}
            </p>
          )}
        </>
      ) : (
        <>
          {net.local && prefs.mode === 'standard' ? (
            internetOptions
          ) : (
            <p>
              {net.publicDht
                ? 'Internet invite · members can use mobile data or Wi-Fi.'
                : 'Direct invite · the primary can enable Internet access.'}
            </p>
          )}
          <div className="cols">
            {select('days', 'Expires after', {
              7: '7 days',
              1: '1 day',
              30: '30 days',
            })}
            {select('uses', 'Maximum uses', { 10: '10', 1: '1', 50: '50' })}
          </div>
          {select('role', 'Join as', { member: 'Member', reader: 'Read only' })}
          {Object.entries(m.invites || {})
            .filter(([, x]) => x.uses && x.expires > Date.now())
            .map(([code, x]) => (
              <div className="line between" key={code}>
                <p>
                  {code.slice(0, 6)}… · {x.uses} uses left
                </p>
                {action('Revoke', () => ask('revoke', { code }))}
              </div>
            ))}
        </>
      ),
    )
  if (type === 'channel')
    return form(
      data?.id ? 'Edit channel' : 'Create channel',
      data?.id ? 'Save channel' : 'Create channel',
      async () => {
        const room = await ask('channel', {
          id: data?.id,
          channel: { ...v, type: v.type || 'text' },
        })
        setRoom(room)
      },
      <>
        {input('name', 'Channel name', {
          autoFocus: true,
          maxLength: 40,
          required: true,
        })}
        {!data?.id &&
          select('type', 'Channel type', {
            text: 'Text',
            voice: 'Voice',
            announcement: 'Announcements',
            forum: 'Forum',
          })}
        {input('topic', 'Topic', { maxLength: 150 })}
        {input('category', 'Category', { maxLength: 32 })}
        {input('slow', 'Slow mode in seconds', {
          type: 'number',
          min: 0,
          max: 3600,
        })}
        {!v.allow && check('private', 'Administrators only')}
        {Object.keys(m.roles || {}).length > 0 &&
          select('allow', 'Restrict to one role and admins', {
            '': 'No role restriction',
            ...Object.fromEntries(
              Object.entries(m.roles).map(([k, r]) => [k, r.name]),
            ),
          })}
        {v.type === 'voice' &&
          input('limit', 'Participant limit', {
            type: 'number',
            min: 1,
            max: 8,
            placeholder: '8',
          })}
        {data?.id && (
          <div className="line">
            {[true, false].map((up) => (
              <Icon
                key={String(up)}
                icon={up ? ArrowUp : ArrowDown}
                label={up ? 'Move up' : 'Move down'}
                onClick={safe(() => ask('move', { id: data.id, up }))}
              />
            ))}
            {action('Clone', () => open('clone', data))}
            {action(
              'Delete',
              () =>
                open('confirm', {
                  label: 'Delete #' + data.name,
                  run: () => ask('remove', { id: data.id }),
                }),
              <Trash2 />,
              'danger',
            )}
          </div>
        )}
      </>,
    )
  if (type === 'clone')
    return form(
      'Clone channel',
      'Clone',
      async () =>
        setRoom(await ask('channel', { channel: { ...data, name: v.name } })),
      input('name', 'New channel name', { required: true, maxLength: 40 }),
    )
  if (type === 'confirm')
    return form(
      data.label,
      'Confirm',
      data.run,
      <p>This action takes effect immediately.</p>,
    )
  if (type === 'role')
    return form(
      'Create role',
      'Create role',
      () =>
        ask('customRole', {
          name: v.name,
          color: v.color || '#62ddff',
          post: v.post,
          voice: v.voice,
        }),
      <>
        {input('name', 'Role name', { maxLength: 32, required: true })}
        <label>
          Color
          <input
            type="color"
            value={v.color || '#62ddff'}
            onChange={(e) => update('color', e.target.value)}
          />
        </label>
        {check('post', 'Send messages and files')}
        {check('voice', 'Join calls')}
      </>,
    )
  if (type === 'network')
    return form(
      'Network settings',
      staff ? 'Save changes' : null,
      () =>
        v.photo === undefined
          ? ask('rename', { name: v.name })
          : ask('networkPhoto', { name: v.name, photo: v.photo }),
      <>
        {staff ? (
          photoPicker
        ) : (
          <div className="line">
            <NetworkIcon name={m.name} photo={m.photo} size={54} />
            <strong>{m.name}</strong>
          </div>
        )}
        {staff &&
          input('name', 'Network name', { maxLength: 48, required: true })}
        <div className="key">
          <code>{net.key}</code>
          <CopyButton text={net.key} />
        </div>
        <p>
          {net.local
            ? 'Hosted on this computer · TCP ' + net.port
            : 'Remote host'}{' '}
          · {net.status} {net.fault || ''}
        </p>
        {action('Network hosting', () => open('hosting'), <Network />)}
        {Object.entries(m.bans || {}).map(([user, name]) => (
          <div className="line between" key={user}>
            {name}
            {action('Unban', () => ask('unban', { user }))}
          </div>
        ))}
        {owner && (
          <>
            <RoleSelect
              self
              roles={m.roles}
              member={m.members[me]}
              disabled={net.status !== 'Connected'}
              onChange={safe((role) => ask('role', { user: me, role }))}
            />
            {action('Create role', () => open('role'))}
            {Object.entries(m.roles || {}).map(([id, r]) => (
              <div className="line between" key={id}>
                <span style={{ color: r.color }}>{r.name}</span>
                <Icon
                  icon={Trash2}
                  label="Remove role"
                  onClick={() =>
                    open('confirm', {
                      label:
                        'Delete role and give affected members read-only access?',
                      run: () => ask('dropRole', { id }),
                    })
                  }
                />
              </div>
            ))}
          </>
        )}
        {staff && (
          <details>
            <summary>Audit log</summary>
            {m.audit?.map((a, i) => (
              <p key={i}>
                {new Date(a.time).toLocaleString()} ·{' '}
                {m.members[a.user]?.name || a.user.slice(0, 6)} · {a.op}{' '}
                {a.target?.slice(0, 8)}
              </p>
            ))}
          </details>
        )}
        {action(
          net.local ? 'Delete hosted Network' : 'Forget this Network',
          () =>
            open('confirm', {
              label: net.local
                ? 'Stop hosting and delete local Network data?'
                : 'Remove local history and disconnect?',
              run: () => api('forget', { key: net.key }),
            }),
          null,
          'danger',
        )}
      </>,
    )
  if (type === 'dmGuide')
    return (
      <Modal title="Stay connected" close={close}>
        <HostingGuide create={() => open('create', { privateDM: true })} />
      </Modal>
    )
  if (type === 'dm')
    return (
      <Modal title="New conversation" close={close}>
        <NewConversation
          inbox={s.inbox}
          me={me}
          open={(room, k) => {
            selectDM(room, k)
            close()
          }}
        />
      </Modal>
    )
  if (type === 'friends')
    return form(
      'Friends',
      null,
      null,
      <>
        {!m.social?.length && (
          <p>Select a member and send a friend request to get started.</p>
        )}
        {m.social?.map((f) => {
          const u = f.from === me ? f.to : f.from,
            p = m.members[u]
          return (
            <button
              type="button"
              key={u}
              className="row"
              onClick={() => open('person', u)}
            >
              <Avatar user={p} />
              <div>
                {p.name}
                <small>
                  {f.accepted
                    ? p.presence
                    : f.to === me
                      ? 'Incoming request'
                      : 'Request sent'}
                </small>
              </div>
            </button>
          )
        })}
      </>,
    )
  if (type === 'person') {
    const p = m.members[data]
    if (!p) return <Modal title="Member unavailable" close={close} />
    const mine = data === me
    const friend = m.social?.find((x) => x.from === data || x.to === data)
    const changeFriend = safe(async (action) => {
      await ask('friend', { action, user: data, note: v.note })
      notice(action === 'add' ? 'Request sent' : 'Updated')
    })
    const run = (op, args = {}) => ask(op, { user: data, ...args })
    return form(
      'Member profile',
      null,
      null,
      <>
        <div className="line">
          <Avatar user={p} size={58} />
          <div>
            <h2 style={{ color: roleColor(m.roles, p) }}>{p.name}</h2>
            <p>
              {[
                p.pronouns,
                data === m.owner && 'Owner',
                m.roles?.[p.role]?.name || (data !== m.owner && p.role),
                p.status || p.presence,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <p>{p.bio}</p>
        <div className="key">
          <code>{data}</code>
          <CopyButton text={data} />
        </div>
        {owner && (
          <RoleSelect
            self={mine}
            roles={m.roles}
            member={p}
            disabled={net.status !== 'Connected'}
            onChange={safe((role) => run('role', { role }))}
          />
        )}
        {mine ? (
          action('Edit profile', () => open('settings'))
        ) : (
          <>
            {action(
              'Message',
              () => {
                setRoom('dm:' + [data, me].sort().join(','))
                close()
              },
              <MessageCircle />,
              'primary',
            )}
            {!m.standby &&
              (friend ? (
                <>
                  {friend.note && <p>{friend.note}</p>}
                  {friend.to === me &&
                    !friend.accepted &&
                    action(
                      'Accept friend request',
                      () => changeFriend('accept'),
                      <UserPlus />,
                    )}
                  {action(
                    friend.accepted
                      ? 'Remove friend'
                      : friend.from === me
                        ? 'Cancel friend request'
                        : 'Decline request',
                    () => changeFriend('remove'),
                  )}
                </>
              ) : (
                <>
                  {input('note', 'Friend request note', {
                    maxLength: 120,
                    placeholder: 'Optional',
                  })}
                  {action(
                    'Send friend request',
                    () => changeFriend('add'),
                    <UserPlus />,
                  )}
                </>
              ))}
            {action(
              prefs.friends?.includes(data)
                ? 'Remove from favorites'
                : 'Add to favorites',
              () => pref({ friends: toggle(prefs.friends, data) }),
              <UserPlus />,
            )}
            {action(
              prefs.blocked?.includes(data) ? 'Unblock' : 'Block locally',
              () => pref({ blocked: toggle(prefs.blocked, data) }),
            )}
            {staff && data !== m.owner && (
              <>
                <div className="line">
                  {action(
                    p.until > Date.now() ? 'Clear timeout' : 'Timeout 10 min',
                    () => run('timeout', { clear: p.until > Date.now() }),
                  )}
                  {['kick', 'ban', ...(owner ? ['transfer'] : [])].map((op) => (
                    <button
                      type="button"
                      key={op}
                      className="danger"
                      onClick={() =>
                        open('confirm', {
                          label:
                            op === 'transfer'
                              ? 'Transfer ownership to ' + p.name + '?'
                              : op + ' ' + p.name + '?',
                          run: () => run(op),
                        })
                      }
                    >
                      {op}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </>,
    )
  }
  return null
}
