import { Status, StatusEditor, editingProfile } from './status'
import { ProfileDetails } from './community'
import { WebHost } from './web-host'
import { NotificationSettings } from './notifications'
import { UpdateSettings } from './update-banner'
import { Hosting } from './hosting'
import { Recovery } from './recovery'
import { Devices } from './devices'
import { PhotoPicker } from './photo'
import { Directory } from './directory'
import { VerifyIdentity, Courier } from './community-tools'
import { Banner } from './community'
import { NetworkSettings } from './network-settings'
import { MemberRoles, roleColor } from './roles'
import { FriendTools, GroupTools } from './peer-tools'
import { StayConnected, NewConversation } from './direct'
import { inviteInfo, nativeInvite } from './invite-info'
import { InviteLimits, InviteSummary, inviteLimits } from './invite-limits'
import { activeInvite } from '../core/invites.cjs'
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
  dmGuide,
  calling,
  modal,
  close,
  open,
  s,
  net,
  choose,
  selectDM,
  messageMember,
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
        ? {
            checkUpdates: true,
            directFriends: true,
            ...prefs,
            ...editingProfile(s.profile),
            shareGame: s.gameActivity?.enabled,
            voiceSounds: prefs.voiceSounds !== false,
          }
        : type === 'channel'
          ? data || { type: 'text' }
          : type === 'join'
            ? { link: data || '', internet: prefs.internet ?? true }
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
      photo={v.photo || ''}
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
        !window.gnode.web &&
        prefs.internet !== false &&
        prefs.webMembers && (
          <p>
            Browser access is on. Gnode checks your connection gateway for
            requests, sharing your IP and the Network ID. You can turn this off
            in Settings under Connections.
          </p>
        )}
      {v.internet &&
        input('bridge', 'Optional gnode relay', {
          placeholder: 'relay.example.org:45821',
          maxLength: 260,
        })}
    </>
  )
  if (type === 'webConnection') {
    const count = net.pool.webHosts
    return (
      <Modal title="Network connection" close={close}>
        <div className="stack">
          <strong>
            {net.status === 'Connected'
              ? m?.standby
                ? 'Connected through a member host'
                : 'Connected to the primary host'
              : net.status}
          </strong>
          {m?.standby && net.status === 'Connected' && (
            <p>
              {m.provisional
                ? 'You can chat and call now. Your membership is pending confirmation when the primary returns.'
                : 'Chat and calls are available. Administration resumes when the primary returns.'}
            </p>
          )}
          <p>
            {count
              ? count +
                (count === 1
                  ? ' authorized member host saved.'
                  : ' authorized member hosts saved.') +
                ' Gnode tries them automatically if the primary goes offline. A saved host must be online with web access enabled.'
              : 'No current web fallback saved. Connect while the primary and a web-enabled volunteer are synchronized.'}
          </p>
          {net.pool.mesh?.eligible && (
            <>
              <Toggle
                checked={net.pool.mesh.use}
                onChange={safe((enabled) =>
                  api('webMesh', { key: net.key, enabled }),
                )}
              >
                Use Mesh delivery in this session
              </Toggle>
              <p>
                {net.pool.mesh.via
                  ? 'Receiving via ' +
                    (m.members[net.pool.mesh.via]?.name || 'a volunteer') +
                    ' (' +
                    net.pool.mesh.received +
                    (net.pool.mesh.received === 1 ? ' post)' : ' posts)')
                  : 'A web-enabled volunteer can forward encrypted channel posts over WebRTC. That host may see your IP. DMs stay on the primary.'}
              </p>
            </>
          )}
          <p>
            Keep a recent encrypted account file to bring these connections to
            another browser.
          </p>
          <button className="secondary" onClick={() => open('recovery')}>
            Account &amp; recovery
          </button>
        </div>
      </Modal>
    )
  }
  if (type === 'webExport')
    return (
      <Modal title="Link desktop" close={close}>
        <div className="stack">
          <p>
            Save your encrypted account file. Keep it and your password private.
            Together they grant full access to your identity.
          </p>
          <button
            className="primary"
            onClick={safe(async () => {
              window.gnode.backup()
              notice('Backup requested. Check your downloads.')
            })}
          >
            Save account file
          </button>
          <p>
            On Windows, Linux or Android 0.4.15+, choose Recover account, then
            Open account backup. Enter your web password and allow Internet
            access to reconnect.
          </p>
          <p>
            Hosting is available on desktop. Connected Networks can restore
            available chat history. Unsent messages stay in this tab.
          </p>
          <button
            className="secondary"
            onClick={() => api('open', { url: 'https://gnode.chat/#download' })}
          >
            Get the desktop app
          </button>
        </div>
      </Modal>
    )
  if (type === 'hosting') return <Hosting {...{ net, me, ask, prefs, close }} />
  if (type === 'directory')
    return (
      <Modal title="Public Networks" close={close} wide>
        <Directory
          browse={() => api('directory')}
          join={async (row) => {
            choose(await api('joinPublic', row))
            close()
          }}
        />
      </Modal>
    )
  if (type === 'importPrimary')
    return form(
      'Import Network',
      'Choose encrypted file',
      async () => {
        const k = await api('importPrimary', {
          password: v.password,
          internet: v.internet === true,
        })
        if (!k) return false
        choose(k)
      },
      <>
        <p>
          Only import a file from a trusted owner after the old primary has
          stopped. Use the intended owner account. This device will become the
          primary host.
        </p>
        {input('password', 'Archive password', {
          type: 'password',
          required: true,
          minLength: 10,
        })}
        <label className="ctCheck">
          <input
            type="checkbox"
            checked={!!v.internet}
            onChange={(e) => update('internet', e.target.checked)}
          />
          Enable Internet hosting on this computer
        </label>
        <p>
          With Internet hosting off, members may need fresh LAN invitations.
          Keep the transfer file secure until members reconnect.
        </p>
      </>,
    )
  if (type === 'add')
    return form(
      'Add a Network',
      null,
      null,
      <>
        {action('Create Network', () => open('create'), <Plus />, 'primary')}
        {action('Join with an invite', () => open('join'), <Link2 />)}
        {!window.gnode.web &&
          action('Import Network', () => open('importPrimary'), <Link2 />)}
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
      info?.short && window.gnode.member
        ? null
        : busy && info?.short
          ? 'Looking up invite…'
          : 'Join Network',
      async () =>
        choose(await api('join', { ...v, link: nativeInvite(v.link) })),
      <>
        <p>
          Use an invitation from someone you trust. Standard connections reveal
          your IP to the host.
        </p>
        {input('link', 'Invite link', {
          autoFocus: true,
          required: true,
          maxLength: 8192,
          placeholder: 'https://…/#join/… or gnode://join/…',
        })}
        {!window.gnode.member &&
          prefs.mode === 'standard' &&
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
        {info?.publicKey && (
          <p>
            Public Network · verify this key with the owner before joining.
            <br />
            <code style={{ overflowWrap: 'anywhere' }}>{info.publicKey}</code>
          </p>
        )}
        {info?.preview && (
          <div className="gnCover" style={{ borderColor: info.preview.accent }}>
            <small>Invite preview · supplied by sender</small>
            <b>{info.preview.name}</b>
            <p>{info.preview.description}</p>
          </div>
        )}
        {info && (
          <p>
            {info.short
              ? window.gnode.member
                ? 'Open this short link in the desktop or Android app, or ask the sender for the full invite to join on Web.'
                : 'Gnode will look up this short invite on HyperDHT when you join. If unavailable, ask for the full invite.'
              : info.offline
                ? 'This link includes volunteer hosts. If you join through one, the primary confirms membership when it returns.'
                : 'This link needs the primary host for a first-time join.'}
          </p>
        )}
        {window.gnode.member ? (
          <p>
            Web access must be enabled. The website sees connection IPs and host
            IDs.
          </p>
        ) : prefs.mode !== 'standard' ? (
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
  if (type === 'recovery')
    return (
      <Modal
        title={s.me ? 'Account & recovery' : 'Recover account'}
        close={close}
      >
        <Recovery s={s} run={(args) => api('recovery', args)} close={close} />
      </Modal>
    )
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
  if (type === 'web') return <WebHost me={me} close={close} />
  if (type === 'settings')
    return form(
      'Settings',
      'Save changes',
      async () => {
        const {
          name,
          bio,
          pronouns,
          status,
          statusUntil,
          shareGame,
          presence,
          avatar,
          ...options
        } = v
        if (
          !window.gnode.web &&
          s.gameActivity &&
          !shareGame &&
          s.gameActivity.enabled
        )
          await api('gameSharing', { enabled: false })
        await api('prefs', options)
        await api('profile', {
          name,
          bio,
          pronouns,
          status,
          statusUntil,
          presence,
          avatar,
        })
        if (
          !window.gnode.web &&
          s.gameActivity &&
          shareGame &&
          !s.gameActivity.enabled
        )
          await api('gameSharing', { enabled: true })
      },
      <>
        <div className="tabs">
          {(window.gnode.web
            ? ['Profile', 'Notifications', 'Appearance', 'Voice']
            : [
                'Profile',
                'Notifications',
                'Appearance',
                'Connections',
                'Voice',
                'Storage',
              ]
          ).map((x) => (
            <button
              type="button"
              key={x}
              className={tab === x ? 'selected' : ''}
              onClick={() => T(x)}
            >
              {x}
            </button>
          ))}
        </div>
        {tab === 'Profile' && (
          <>
            {action('Account & recovery', () => open('recovery'), <KeyRound />)}
            {!window.gnode.web &&
              action('Linked devices', () => open('devices'), <Link2 />)}
            {!window.gnode.web &&
              prefs.mode === 'standard' &&
              action('Gnode Web', () => open('web'), <Link2 />)}
            <AvatarInput value={v} change={set} />
            <div className="cols">
              {input('name', 'Display name', { required: true, maxLength: 32 })}
              {input('pronouns', 'Pronouns', { maxLength: 32 })}
            </div>
            {input('bio', 'About me', { maxLength: 300 })}
            <div className="cols">
              <StatusEditor value={v} set={set} user={me} />
              {select('presence', 'Presence', {
                online: 'Online',
                idle: 'Idle',
                busy: 'Do not disturb',
                invisible: 'Invisible',
              })}
            </div>
            {!window.gnode.web && s.gameActivity && (
              <div className="gnGameShare">
                <label>
                  <input
                    type="checkbox"
                    checked={!!v.shareGame}
                    onChange={(e) => set({ ...v, shareGame: e.target.checked })}
                  />{' '}
                  Show detected games on this PC
                </label>
                <small>
                  Checks running apps locally every 15 seconds. Only the
                  recognized game name appears on connected Networks with
                  updated hosts. Pauses while invisible or outside Standard
                  mode.
                </small>
                {s.gameActivity.title && (
                  <small>Playing {s.gameActivity.title}</small>
                )}
              </div>
            )}
            <div className="key">
              Identity <code>{me}</code>
              <CopyButton text={me} />
            </div>
            {action('Show identity QR', async () =>
              Q(await api('qr', { text: me })),
            )}
            {qr && <img className="qr" src={qr} alt="Identity QR code" />}
            {!window.gnode.web && (
              <UpdateSettings
                request={api}
                calling={calling}
                notify={notice}
                offline={prefs.internet === false || prefs.mode !== 'standard'}
              />
            )}
          </>
        )}
        {tab === 'Notifications' && (
          <NotificationSettings
            networks={s.networks}
            value={v}
            change={update}
            desktop={!window.gnode.web}
          />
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
                {v.internet !== false && (
                  <>
                    {check('directFriends', 'Allow independent friend DMs')}
                    <Courier
                      mail={s.mail}
                      save={(args) => api('courier', args)}
                    />
                    <p>
                      Only explicitly trusted connections use HyperDHT. To pause
                      a specific friend or group, open its DM and choose Manage
                      trust. Discovery peers and trusted participants may see
                      your IP.
                    </p>
                    {check(
                      'webMembers',
                      'Allow web members on Internet Networks I host',
                    )}
                    <p>
                      On by default. During outages, authorized volunteers can
                      reconnect existing web members. Active hosts check the
                      selected gateway about every six seconds, sharing their IP
                      and host ID. Connections use Google STUN. Turning this off
                      stops checks here. Offline volunteers can keep their last
                      permissions for up to seven days.
                    </p>
                    {v.webMembers &&
                      input('gateway', 'Community web gateway', {
                        placeholder: 'https://gnode.chat/app/connect.php',
                        maxLength: 320,
                        required: false,
                      })}
                    {check('checkUpdates', 'Check GitHub for app updates')}
                    <p>
                      GitHub sees your IP address. Downloads start only when you
                      choose them.
                    </p>
                  </>
                )}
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
                  : 'The active Network host can see your IP. Calls use the host tunnel or your configured TURN server.'}{' '}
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
            {check('voiceSounds', 'Voice join and leave sounds')}
            {check('ptt', 'Push to talk · right Ctrl while focused')}
            {!window.gnode.web && v.ptt && (
              <>
                {select('talkKey', 'Background push to talk', {
                  '': 'Off',
                  F6: 'F6',
                  F7: 'F7',
                  F8: 'F8',
                  F9: 'F9',
                })}
                <p>
                  Reserves this key during calls. Hold to transmit using system
                  key repeat. Without repeat, audio stops after a short pulse.
                </p>
              </>
            )}
            {check('raw', 'Disable noise, echo and gain processing')}
            <div className="cols">
              {select('width', 'Share width', {
                854: '854',
                1920: '1920',
                1280: '1280',
                2560: '2560',
                3840: '3840',
              })}
              {select('fps', 'Share frame rate', {
                10: '10 fps',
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
            <p>
              Network calls use the host tunnel on desktop and Android. Set TURN
              for calls with browsers. TURN sees your IP and never falls back to
              a direct call. Rejoin to apply changes.
            </p>
          </>
        )}
        {tab === 'Storage' && (
          <>
            <p>
              {((stats.size || 0) / 1048576).toFixed(2)} MB in the encrypted
              local database. Includes saved messages, files and hosted
              Networks.
            </p>
            {!window.gnode.web &&
              action(
                'Account & recovery',
                () => open('recovery'),
                <KeyRound />,
              )}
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
            ...inviteLimits(v),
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
          <InviteSummary value={v} offline={info?.offline} />
          {info?.canShorten && (
            <p>
              Paste this invite at gnode.chat/join to create a short link. Keep
              the full invite for Web and older apps.
            </p>
          )}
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
          <InviteLimits
            value={v}
            update={(field, value) => !busy && update(field, value)}
            sharing={m.sharing}
          />
          {select('role', 'Join as', { member: 'Member', reader: 'Read only' })}
          {Object.entries(m.invites || {})
            .filter(([, x]) => activeInvite(x))
            .map(([code, x]) => (
              <div className="line between" key={code}>
                <p>
                  {code.slice(0, 6)}… ·{' '}
                  {x.reusable
                    ? 'Unlimited uses'
                    : x.uses + (x.uses === 1 ? ' use left' : ' uses left')}
                  {x.expires === null && ' · Never expires'}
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
        {v.type !== 'voice' && (
          <label>
            Welcome message
            <textarea
              rows={4}
              maxLength={1500}
              value={v.welcome || ''}
              onChange={(e) => update('welcome', e.target.value)}
            />
          </label>
        )}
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
            max: m?.sharing?.mesh ? 16 : 8,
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
  if (type === 'network')
    return (
      <Modal title="Network settings" close={close} wide="network">
        {m && (
          <NetworkSettings
            prefs={prefs}
            savePrefs={(next) => api('prefs', next)}
            tools={
              !window.gnode.web &&
              ((op, args) => api(op, { key: net.key, args }))
            }
            key={net.key}
            {...{ net, m, me, close }}
            request={ask}
            hosting={() => open('hosting')}
            invite={() => open('invite')}
            copy={() => api('copy', { text: net.key })}
            leave={() => api('leaveNetwork', { key: net.key })}
            forget={() => api('forget', { key: net.key })}
          />
        )}
      </Modal>
    )
  if (type === 'friendCode' || type === 'directGroup') {
    const open = (room, key) => {
      selectDM(room, key)
      close()
    }
    return (
      <Modal
        title={type === 'friendCode' ? 'Add friend' : 'New group DM'}
        close={close}
      >
        {type === 'friendCode' ? (
          <FriendTools
            s={s}
            calling={calling}
            run={api}
            copy={(text) => api('copy', { text })}
            open={open}
          />
        ) : (
          <GroupTools inbox={s.inbox} me={me} open={open} run={api} />
        )}
      </Modal>
    )
  }
  if (type === 'dmGuide')
    return (
      <Modal title="Stay connected" close={close}>
        {dmGuide && (
          <StayConnected
            {...dmGuide}
            browserCall={
              !window.gnode.web &&
              !calling &&
              ((user) => {
                startCall(dmGuide.room, user)
                close()
              })
            }
            useDirect={(key) => {
              selectDM(dmGuide.room, key)
              close()
            }}
            create={() => open('create', { privateDM: true })}
          />
        )}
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
                p.flair?.pronouns || p.pronouns,
                data === m.owner && 'Owner',
                p.presence,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <Banner flair={p.flair} />
        <Status person={p} as="p" />
        <ProfileDetails flair={p.flair} />
        <p>{p.flair?.bio || p.bio}</p>
        <VerifyIdentity key={data} me={me} user={data} />
        <div className="key">
          <code>{data}</code>
          <CopyButton text={data} />
        </div>
        <MemberRoles
          key={data}
          self={mine}
          roles={m.roles}
          member={p}
          disabled={net.status !== 'Connected'}
          onChange={owner ? (args) => run('role', args) : undefined}
        />
        {mine ? (
          action('Edit profile', () => open('settings'))
        ) : (
          <>
            {action(
              'Message',
              () => {
                messageMember('dm:' + [data, me].sort().join(','))
              },
              <MessageCircle />,
              'primary',
            )}
            {!m.group &&
              !m.standby &&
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
                  {!window.gnode.member && prefs.directFriends !== false && (
                    <small>
                      Friend requests keep DMs on a shared Network. Direct
                      access requires separate approval.
                    </small>
                  )}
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
              prefs.blocked?.includes(data) ? 'Unblock' : 'Block locally',
              () => pref({ blocked: toggle(prefs.blocked, data) }),
            )}
            {staff && data !== m.owner && (owner || p.role !== 'admin') && (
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
