import { Status, StatusEditor, editingProfile } from '../ui/status'
import { NotificationSettings } from '../ui/notifications'
import { UpdateSettings } from '../ui/update-banner'
import { useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  UserRound,
  Palette,
  Radio,
  Mic,
  HardDrive,
  KeyRound,
  Bell,
  Copy,
  QrCode,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { Courier } from '../ui/community-tools'
import { NetworkIcon, PhotoPicker, profileImage } from '../ui/photo'
const tabs = [
  ['Profile', UserRound],
  ['Notifications', Bell],
  ['Appearance', Palette],
  ['Connections', Radio],
  ['Voice & video', Mic],
  ['Storage', HardDrive],
]
export const defaults = {
  theme: 'dark',
  accent: 'cyan',
  size: '15',
  compact: false,
  reduced: false,
  raw: false,
  voiceSounds: true,
  keepConnected: false,
  adaptivePower: true,
  width: '640',
  facing: 'user',
  ice: '',
  turnUser: '',
  turnPass: '',
  discovery: true,
  directFriends: true,
  webMembers: false,
  checkUpdates: true,
}
export const presenceNames = {
  online: 'Online',
  idle: 'Idle',
  busy: 'Do not disturb',
  invisible: 'Invisible',
  offline: 'Offline',
}
export function Avatar({
  person = {},
  name = person.name || '?',
  online = person.online,
}) {
  const photo = profileImage(person)
  return (
    <span
      className={'avatar tint' + (name.charCodeAt(0) % 5)}
      aria-hidden="true"
    >
      {photo ? (
        <img src={photo} alt="" />
      ) : (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => Array.from(w)[0])
          .join('')
          .toUpperCase()
      )}
      {online && <i className={person.presence} />}
    </span>
  )
}
export function SettingsScreen({
  page,
  request,
  s,
  go,
  close,
  notify,
  doIt,
  busy,
  storage,
  call,
}) {
  const [v, set] = useState(() =>
    page === 'Profile'
      ? { ...editingProfile(s.profile) }
      : { ...defaults, ...s.prefs },
  )
  const [preparing, prepare] = useState(false)
  const [qr, showQr] = useState('')
  const change = (key, val) => set((prev) => ({ ...prev, [key]: val }))
  const field = (key, label, limit, props = {}) => (
    <label>
      {label}
      <input
        value={v[key] || ''}
        maxLength={limit}
        onChange={(e) => change(key, e.target.value)}
        {...props}
      />
    </label>
  )
  const toggle = (key, label) => (
    <label className="switch">
      <input
        type="checkbox"
        checked={!!v[key]}
        onChange={(e) => change(key, e.target.checked)}
      />
      {label}
    </label>
  )
  const select = (key, label, options) => (
    <label>
      {label}
      <select value={v[key]} onChange={(e) => change(key, e.target.value)}>
        {Object.entries(options).map(([k, x]) => (
          <option value={k} key={k}>
            {x}
          </option>
        ))}
      </select>
    </label>
  )
  const copy = () => {
    Phone.copy(s.me)
    notify('Public identity copied')
  }
  useEffect(() => {
    if (page === 'Storage') doIt('stats')
  }, [page])
  function save() {
    const profile = page === 'Profile'
    if (page === 'Voice & video' && v.ice) {
      try {
        new RTCPeerConnection({
          iceServers: [
            { urls: v.ice, username: v.turnUser, credential: v.turnPass },
          ],
        }).close()
      } catch {
        return notify('Check the media server URL and credentials.')
      }
    }
    doIt(
      profile ? 'profile' : 'settings',
      profile ? { account: v } : { settings: v },
      () => {
        go('Settings')
        notify(profile ? 'Profile saved on this phone' : 'Settings saved')
      },
    )
  }
  const home = page === 'Settings'
  return (
    <div
      className="settingsScreen"
      role="dialog"
      aria-modal="true"
      aria-label={page}
    >
      <div className="bar">
        <button
          aria-label="Back"
          onClick={() => go(home ? (s.key ? 'menu' : '') : 'Settings')}
        >
          <ChevronLeft />
        </button>
        <h2>{page}</h2>
        <button aria-label="Close settings" onClick={close}>
          <X />
        </button>
      </div>
      {home && (
        <>
          <button className="row accountRow" onClick={() => go('Profile')}>
            <Avatar
              person={s.profile}
              online={s.profile.presence !== 'invisible'}
            />
            <span className="grow">
              <b>{s.name}</b>
              <small>
                <Status
                  person={s.profile}
                  fallback={presenceNames[s.profile.presence]}
                />
              </small>
            </span>
            <ChevronRight />
          </button>
          <button className="row settingsLink" onClick={() => go('recovery')}>
            <KeyRound />
            <span className="grow">Account & recovery</span>
            <ChevronRight />
          </button>
          <button className="row settingsLink" onClick={() => go('devices')}>
            <QrCode />
            <span className="grow">Linked devices</span>
            <ChevronRight />
          </button>
          {tabs.map(([label, Icon]) => (
            <button
              key={label}
              className="row settingsLink"
              onClick={() => go(label)}
            >
              <Icon />
              <span className="grow">{label}</span>
              <ChevronRight />
            </button>
          ))}
          <UpdateSettings
            request={request}
            notify={notify}
            calling={!!call}
            mobile
            offline={s.prefs.discovery === false}
          />
        </>
      )}
      {page === 'Notifications' && (
        <>
          <section className="connectionPref">
            {toggle('keepConnected', 'Stay connected in the background')}
            <p>
              Keep receiving messages when you switch apps or lock your phone.
              This uses battery and data. Your phone only hosts Networks you
              already enabled.
            </p>
            {v.keepConnected && (
              <>
                {toggle('adaptivePower', 'Adaptive battery use')}
                <p>
                  Slow background retries on poor connections and check for
                  extra Mesh routes less often when idle. Calls and hosting keep
                  full speed.
                </p>
                <small>
                  Android shows an ongoing notification. Battery restrictions
                  can delay messages. Force-stopping Gnode or restarting the
                  phone requires reopening it.
                </small>
                <button
                  type="button"
                  onClick={() => window.Phone?.notificationSettings?.()}
                >
                  Android notification settings
                </button>
              </>
            )}
          </section>
          <NotificationSettings
            networks={s.networks}
            value={v}
            change={change}
          />
        </>
      )}
      {page === 'Profile' && (
        <>
          <PhotoPicker
            personal
            name={v.name}
            photo={v.avatar}
            change={(x) => change('avatar', x)}
            busy={preparing}
            onBusy={prepare}
            disabled={busy || !!call}
          />
          {call && <small>Disconnect before choosing a picture.</small>}
          {field('name', 'Display name', 32)}
          {field('pronouns', 'Pronouns', 32, { placeholder: 'Optional' })}
          <label>
            About me
            <textarea
              maxLength={300}
              rows={3}
              value={v.bio || ''}
              onChange={(e) => change('bio', e.target.value)}
            />
          </label>
          <StatusEditor value={v} set={set} user={s.me} />
          {select('presence', 'Presence', {
            online: 'Online',
            idle: 'Idle',
            busy: 'Do not disturb',
            invisible: 'Invisible',
          })}
          <p>
            Your profile is shared across Networks on this phone. Offline
            changes sync when each primary reconnects.
          </p>
          <label>Public identity</label>
          <code>{s.me}</code>
          <button className="plain" onClick={copy}>
            <Copy />
            Copy public identity
          </button>
          <button
            className="plain"
            onClick={async () => {
              try {
                showQr(qr ? '' : await QRCode.toDataURL(s.me, { width: 280 }))
              } catch {
                notify('Could not create QR code')
              }
            }}
          >
            <QrCode />
            {qr ? 'Hide identity QR' : 'Show identity QR'}
          </button>
          {qr && <img className="identityQR" src={qr} alt="Identity QR code" />}
        </>
      )}
      {page === 'Appearance' && (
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
            13: 'Small',
            15: 'Default',
            17: 'Large',
            20: 'Extra large',
          })}
          {toggle('compact', 'Compact messages')}
          {toggle('reduced', 'Reduce motion')}
          <article className={'example ' + (v.compact ? 'dense' : '')}>
            <Avatar person={s.profile} />
            <div className="grow">
              <b>{s.name}</b>
              <div className="copy" style={{ fontSize: Number(v.size) }}>
                Here’s how your messages will look.
              </div>
            </div>
          </article>
        </>
      )}
      {page === 'Connections' && (
        <>
          {toggle('discovery', 'Use Internet discovery for new invites')}
          <p>
            Sets the default when joining a Network. Discovery peers can see
            your IP address.
          </p>
          {v.discovery && (
            <>
              {toggle('directFriends', 'Allow independent friend DMs')}
              <Courier
                mail={s.mail}
                save={(args) => request('courier', { args })}
              />
              <p>
                Only trusted friends and groups connect directly. They and
                discovery peers may see your IP. Choose Manage trust in a DM to
                pause access.
              </p>
            </>
          )}
          {v.discovery && (
            <>
              {toggle(
                'webMembers',
                'Allow web access when I host as a volunteer',
              )}
              <p>
                During an outage, keep Gnode open to connect returning members.
                Gnode checks your gateway every six seconds with this phone’s IP
                and volunteer ID. Direct connections use Google STUN and can use
                extra battery and data.
              </p>
              {v.webMembers &&
                field('gateway', 'Community web gateway', 320, {
                  placeholder: 'https://gnode.chat/app/connect.php',
                })}
              {toggle('checkUpdates', 'Check GitHub for app updates')}
              <p>
                GitHub sees your IP address. Downloads start only when you
                choose them.
              </p>
            </>
          )}
          <h3>Saved Networks · {s.networks.length}</h3>
          {s.networks.map((n) => (
            <div key={n.key} className="row">
              <NetworkIcon name={n.name} photo={n.photo} />
              <span className="grow">
                {n.name}
                <small>
                  {n.status}
                  {n.local
                    ? ' · Hosted here'
                    : n.status === 'Connected'
                      ? ' · ' + n.via
                      : ''}
                  {n.pending ? ' · ' + n.pending + ' queued' : ''}
                </small>
              </span>
            </div>
          ))}
          {s.key && (
            <button className="secondary" onClick={() => go('hosting')}>
              Network hosting
            </button>
          )}
        </>
      )}
      {page === 'Voice & video' && (
        <>
          {toggle('voiceSounds', 'Voice join and leave sounds')}
          {select('facing', 'Default camera', {
            user: 'Front',
            environment: 'Rear',
          })}
          {select('width', 'Preferred video width', {
            320: '320 px · Data saver',
            640: '640 px · Balanced',
            1280: '1280 px · High quality',
          })}
          {toggle('raw', 'Disable noise, echo and gain processing')}
          <h3>Optional media server</h3>
          <p>
            Leave blank to use the Network host. Enter TURN for calls with
            browsers. Direct connections are reserved for trusted DMs. Rejoin to
            apply changes.
          </p>
          {field('ice', 'STUN or TURN URL', 300, {
            autoCapitalize: 'none',
            placeholder: 'turns:relay.example.org:5349',
          })}
          {/^turns?:/.test(v.ice) && (
            <>
              {field('turnUser', 'TURN username', 128, {
                autoCapitalize: 'none',
              })}
              {field('turnPass', 'TURN credential', 512, {
                type: 'password',
                autoComplete: 'off',
              })}
            </>
          )}
        </>
      )}
      {page === 'Storage' && (
        <>
          <h3>Encrypted storage</h3>
          <p>
            {storage
              ? (storage.bytes / 1048576).toFixed(2) +
                ' MB · ' +
                storage.events +
                ' event records'
              : 'Measuring…'}
          </p>
          <p>
            Includes all local accounts, chat history, settings and any hosted
            copies on this device.
          </p>
          <h3>Hosting on this phone</h3>
          <p>
            {s.serving ? 'Hosting is enabled.' : 'No active hosts.'}{' '}
            {s.networks.reduce((sum, n) => sum + n.pending, 0)} queued messages.
          </p>
          <p>
            Uninstalling or clearing app storage removes all local accounts and
            history. Save your words or an encrypted file under Account &
            recovery first.
          </p>
        </>
      )}
      {!home && page !== 'Storage' && (
        <div className="settingsSave">
          <button
            className="primary"
            onClick={save}
            disabled={
              preparing || busy || (page === 'Profile' && !v.name?.trim())
            }
          >
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  )
}
