import { useState, useLayoutEffect, useRef } from 'react'
import { interestRole } from '../core/roles.cjs'
import './community.css'
import { PhotoPicker } from './photo'
const themes = ['', 'tide', 'ember', 'lilac', 'leaf', 'sky']
export function Banner({ flair }) {
  if (!flair?.accent && !flair?.theme && !flair?.motto) return null
  return (
    <div
      className="profileStripe"
      style={
        /^#[0-9a-f]{6}$/i.test(flair.accent)
          ? {
              background:
                'linear-gradient(120deg,' + flair.accent + ',#141925)',
              textShadow: '0 1px 4px #000',
            }
          : {}
      }
      data-theme={flair.theme}
    >
      {flair.motto}
    </div>
  )
}
export function ProfileDetails({ flair }) {
  if (!flair) return null
  const tags = Array.isArray(flair.interests)
    ? flair.interests.filter((x) => typeof x === 'string').slice(0, 6)
    : []
  const site =
    typeof flair.website === 'string' && flair.website.startsWith('https://')
      ? flair.website.slice(0, 180)
      : ''
  if (!site && !tags.length) return null
  return (
    <div className="gnDetails">
      {tags.map((t, i) => (
        <span key={i}>{t}</span>
      ))}
      {site && <code title="Website">{site}</code>}
    </div>
  )
}
export function NetworkProfile({ m, me, save, disabled }) {
  const [busy, prepare] = useState(false)
  const [p, set] = useState(m.members[me]?.flair || { theme: '', motto: '' })
  const [tags, change] = useState((p.interests || []).join(', '))
  const interests = tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  const invalid = interests.length > 6 || interests.some((x) => x.length > 24)
  return (
    <div className="nsStack">
      <h3>My Network profile</h3>
      <p>Choose how you appear in {m.name}.</p>
      <div className="gnPreview">
        <Banner flair={p} />
        <strong>{m.members[me]?.nickname || m.members[me]?.name}</strong>{' '}
        <small>{p.pronouns || m.members[me]?.pronouns}</small>
        <p>{p.bio || m.members[me]?.bio}</p>
        <ProfileDetails flair={{ ...p, interests }} />
      </div>
      <p>
        These details apply only here. Leave fields empty to use your main
        profile. Other members may still see your main profile.
      </p>
      <PhotoPicker
        personal
        name={m.members[me]?.name}
        photo={p.avatar}
        busy={busy}
        onBusy={prepare}
        disabled={disabled}
        change={(avatar) => set({ ...p, avatar })}
      />
      <small>Animated GIFs up to 17 KiB · 512 × 512</small>
      <label>
        Pronouns
        <input
          maxLength={32}
          value={p.pronouns || ''}
          onChange={(e) => set({ ...p, pronouns: e.target.value })}
        />
      </label>
      <label>
        About me
        <textarea
          maxLength={300}
          value={p.bio || ''}
          onChange={(e) => set({ ...p, bio: e.target.value })}
        />
      </label>
      <label>
        Interests
        <input
          aria-describedby="gnInterestsHelp"
          value={tags}
          maxLength={160}
          placeholder="Music, gaming, design"
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <small id="gnInterestsHelp" role={invalid ? 'alert' : undefined}>
        Up to six comma-separated interests, 24 characters each.
      </small>
      <label>
        Website
        <input
          type="url"
          placeholder="https://example.com"
          maxLength={180}
          value={p.website || ''}
          onChange={(e) => set({ ...p, website: e.target.value })}
        />
      </label>
      <label>
        Custom banner color
        <input
          type="color"
          value={p.accent || '#3ccbee'}
          onChange={(e) => set({ ...p, accent: e.target.value })}
        />
      </label>
      <div className="nsActions">
        {themes.map((theme) => (
          <button
            type="button"
            key={theme}
            data-theme={theme}
            className="profileStripe swatch"
            aria-pressed={p.theme === theme}
            onClick={() => set({ ...p, theme, accent: '' })}
          >
            {theme || 'None'}
          </button>
        ))}
      </div>
      <label>
        Tagline
        <input
          maxLength={48}
          value={p.motto}
          placeholder="A little about you"
          onChange={(e) => set({ ...p, motto: e.target.value })}
        />
      </label>
      <button
        className="primary"
        disabled={disabled || busy || invalid}
        onClick={() => save('flair', { ...p, interests })}
      >
        Save profile
      </button>
    </div>
  )
}
function Interests({ roles, ids, value, change }) {
  if (!ids?.length) return null
  return (
    <div className="interestOptions">
      {ids
        .filter((id) => roles?.[id])
        .map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={value.includes(id)}
            onClick={() =>
              change(
                value.includes(id)
                  ? value.filter((k) => k !== id)
                  : [...value, id],
              )
            }
          >
            <i style={{ backgroundColor: roles[id].color }} />
            {roles[id].name}
          </button>
        ))}
    </div>
  )
}
export function Guide({ cfg, roles, person, accept, go, disabled }) {
  const [interests, choose] = useState([])
  const offered =
    person?.role === 'member' && !person.extraRoles?.length && cfg?.interests
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  if (
    !cfg?.revision ||
    (!cfg.intro && !cfg.rules && !cfg.start && !offered?.length) ||
    person?.acceptedGuide === cfg.revision
  )
    return null
  return (
    <aside className="guideCard">
      <strong>Welcome to the Network</strong>
      {cfg.intro && <p>{cfg.intro}</p>}
      {cfg.rules && (
        <>
          <b>Community rules</b>
          <p>{cfg.rules}</p>
        </>
      )}
      {!!offered?.length && (
        <>
          <b>Choose your interests · optional</b>
          <Interests
            roles={roles}
            ids={offered}
            value={interests}
            change={choose}
          />
        </>
      )}
      {disabled ? (
        <small>Reconnect to the primary host to continue.</small>
      ) : (
        <button
          disabled={busy}
          className="primary"
          onClick={async () => {
            wait(true)
            try {
              await accept({
                revision: cfg.revision,
                interests: offered
                  ? interests.filter((id) => offered.includes(id))
                  : [],
              })
              if (cfg.start) go(cfg.start)
            } catch (e) {
              fail(e.message)
            } finally {
              wait(false)
            }
          }}
        >
          {cfg.rules ? 'Accept rules' : 'Got it'}
          {cfg.start ? ' and open the start channel' : ''}
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </aside>
  )
}
export function Setup({ m, me, save, disabled }) {
  const choices = Object.keys(m.roles || {}).filter((id) => interestRole(m, id))
  const [v, set] = useState(() => {
    const { intro = '', rules = '', start = '', burst = 0 } = m.community || {}
    return {
      intro,
      rules,
      start,
      burst,
      interests: m.community?.interests || [],
    }
  })
  const bind = (k) => ({
    value: v[k],
    onChange: (e) => set({ ...v, [k]: e.target.value }),
  })
  return (
    <div className="nsStack">
      <h3>First steps</h3>
      <label>
        Welcome message
        <textarea
          placeholder="Introduce your community"
          maxLength={350}
          {...bind('intro')}
        />
      </label>
      <label>
        Start channel
        <select {...bind('start')}>
          <option value="">Stay in the current channel</option>
          {m.channels
            .filter((c) => c.type !== 'voice' && !c.allow && !c.private)
            .map((c) => (
              <option key={c.id} value={c.id}>
                #{c.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Community rules
        <textarea
          rows={5}
          maxLength={1200}
          {...bind('rules')}
          placeholder="Optional. Leave blank to skip acceptance."
        />
      </label>
      <p>
        With rules enabled, members must accept before posting or joining voice.
        Editing the guide asks everyone to review it again. Administrators are
        exempt.
      </p>
      {m.owner === me && (
        <>
          <h3>Interest roles</h3>
          <p>
            Choose up to 12 optional roles for new members. Eligible roles allow
            posting and voice, with no group mentions or restricted channel
            access. Review membership before granting additional permissions
            later.
          </p>
          {!choices.length && (
            <small>Create a role with these permissions in Roles.</small>
          )}
          <Interests
            roles={m.roles}
            ids={choices}
            value={v.interests}
            change={(interests) => set({ ...v, interests })}
          />
        </>
      )}
      <label>
        Spam protection
        <select {...bind('burst')}>
          <option value={0}>Off</option>
          {[3, 5, 10].map((n) => (
            <option value={n} key={n}>
              {n} messages per member every 10 seconds
            </option>
          ))}
        </select>
      </label>
      <p>Applies across channels, excluding DMs and administrators.</p>
      <button
        className="primary"
        disabled={disabled}
        onClick={() => save('community', v)}
      >
        Save onboarding
      </button>
    </div>
  )
}
export function Library({ m, save, disabled }) {
  const [name, set] = useState(''),
    [kind, type] = useState('emoji'),
    [src, load] = useState(''),
    [error, fail] = useState('')
  const [filter, search] = useState(''),
    [editing, edit] = useState(null)
  const sequence = useRef(0)
  const assets = m.community?.assets || []
  const used = assets.reduce((n, a) => n + a.src.length, 0)
  function pick(file) {
    fail('')
    load('')
    if (!file) return
    const id = ++sequence.current
    const fit =
      kind === 'emoji' &&
      file.size > 65536 &&
      ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    if (file.size > (fit ? 8388608 : 65536))
      return fail(
        fit
          ? 'Select an image under 8 MiB.'
          : 'Select a file no larger than 64 KiB.',
      )
    if (!name)
      set(
        file.name
          .replace(/\.[^.]+$/, '')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .slice(0, 24),
      )
    const reader = new FileReader()
    const failed = () => {
      if (sequence.current === id) fail('Could not read this file.')
    }
    reader.onload = () => {
      if (sequence.current !== id) return
      if (!fit)
        return load(
          reader.result.replace('data:audio/x-wav;', 'data:audio/wav;'),
        )
      const img = new Image()
      img.onerror = failed
      img.onload = () => {
        if (sequence.current !== id) return
        try {
          const canvas = document.createElement('canvas')
          const scale = Math.min(1, 112 / Math.max(img.width, img.height))
          canvas.width = Math.max(1, Math.round(img.width * scale))
          canvas.height = Math.max(1, Math.round(img.height * scale))
          canvas
            .getContext('2d')
            .drawImage(img, 0, 0, canvas.width, canvas.height)
          load(canvas.toDataURL('image/png'))
        } catch {
          failed()
        }
      }
      img.src = reader.result
    }
    reader.onerror = failed
    reader.readAsDataURL(file)
  }
  return (
    <div className="nsStack">
      <h3>Network expressions · {assets.length}/32</h3>
      <p>
        Use original art and short sound effects. Network members and volunteer
        hosts receive a copy. Keep each file under 64 KiB and the library under
        192 KiB. Larger PNG, JPEG and WebP emoji are resized locally to a still
        image.
      </p>
      <label>
        Type
        <select
          value={kind}
          onChange={(e) => {
            sequence.current++
            type(e.target.value)
            load('')
            fail('')
          }}
        >
          <option value="emoji">Emoji</option>
          <option value="sticker">Sticker</option>
          <option value="sound">Soundboard clip</option>
        </select>
      </label>
      <label>
        Name
        <input
          value={name}
          placeholder="e.g. wave"
          maxLength={24}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        {kind === 'sound' ? 'MP3, Ogg, WebM or WAV' : 'PNG, JPEG, GIF or WebP'}
        <input
          key={kind + ':' + sequence.current}
          type="file"
          accept={
            kind === 'sound'
              ? 'audio/mpeg,audio/ogg,audio/webm,audio/wav'
              : 'image/png,image/jpeg,image/gif,image/webp'
          }
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>
      {src && kind !== 'sound' && (
        <div className="expressionRow">
          <img src={src} alt="Preview" />
          <span>:{name}:</span>
        </div>
      )}
      <small>
        {Math.round(((used + src.length) * 3) / 4096)} / 192 KiB{' '}
        {used + src.length > 262144 ? ' · Library full' : ''}
      </small>
      {error && <small role="alert">{error}</small>}
      <button
        className="primary"
        disabled={
          disabled ||
          !src ||
          !name ||
          used + src.length > 262144 ||
          assets.length >= 32
        }
        onClick={() =>
          save('expression', { kind, name, src }, () => {
            set('')
            load('')
            sequence.current++
          })
        }
      >
        Add to Network
      </button>
      {assets.length > 0 && (
        <input
          aria-label="Search library"
          placeholder="Find by name or type"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {assets
        .filter((a) =>
          (a.name + ' ' + a.kind).includes(filter.toLowerCase().trim()),
        )
        .map((a) => (
          <div className="expressionRow" key={a.id}>
            {a.kind === 'sound' ? (
              <audio controls preload="none" src={a.src} />
            ) : (
              <img src={a.src} alt="" />
            )}
            {editing?.rename === a.id ? (
              <>
                <input
                  aria-label="New name"
                  maxLength={24}
                  value={editing.name}
                  onChange={(e) => edit({ ...editing, name: e.target.value })}
                />
                <button
                  disabled={disabled || !editing.name}
                  onClick={() => save('expression', editing, () => edit(null))}
                >
                  Save
                </button>
                <button onClick={() => edit(null)}>Cancel</button>
              </>
            ) : (
              <>
                <span>
                  {a.name}
                  <small>{a.kind}</small>
                </span>
                <button
                  disabled={disabled}
                  onClick={() => edit({ rename: a.id, name: a.name })}
                >
                  Rename
                </button>
              </>
            )}
            <button
              disabled={disabled}
              onClick={() => save('expression', { remove: a.id })}
            >
              Remove
            </button>
          </div>
        ))}
    </div>
  )
}
// Draw only the routes that the current host reports. Distances are layout,
// not estimates of physical locations or network latency.
function Connections({ state }) {
  const svg = useRef()
  const [lines, set] = useState([])
  useLayoutEffect(() => {
    const el = svg.current
    const panel = el.parentElement
    const nodes = Array.from(panel.querySelectorAll('.mapNode'))
    function measure() {
      const bounds = el.getBoundingClientRect()
      const [you, primary, ...copies] = nodes.map((node) => {
        const r = node.getBoundingClientRect()
        return {
          x: r.x + r.width / 2 - bounds.x,
          top: r.top - bounds.y,
          bottom: r.bottom - bounds.y,
          live: node.dataset.live === 'true',
        }
      })
      function link(a, b) {
        const mid = (a.bottom + b.top) / 2
        return {
          d: ['M', a.x, a.bottom, 'C', a.x, mid, b.x, mid, b.x, b.top].join(
            ' ',
          ),
          live: a.live && b.live,
        }
      }
      set([link(you, primary), ...copies.map((copy) => link(primary, copy))])
    }
    const observer = new ResizeObserver(measure)
    for (const el of [panel, ...nodes]) observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [state])
  return (
    <svg ref={svg} aria-hidden="true" className="mapRoutes">
      {lines.map(({ d, live }, i) => (
        <g key={i}>
          <path d={d} />
          {live && <path className="flow" d={d} />}
        </g>
      ))}
    </svg>
  )
}
export function Health({ net, m, me }) {
  const { hosts = [], ready = [], mode } = m.sharing || {}
  const active = m.standby,
    online = net.status === 'Connected'
  const peers = [...new Set(hosts.map((x) => x.user))]
  const copies = peers.filter((u) => ready.includes(u) && u !== active)
  const status = !online
    ? 'Disconnected'
    : active
      ? 'Member hosting'
      : copies.length
        ? 'Backup available'
        : 'No confirmed backup'
  const name = (u) => (u === me ? 'You' : m.members[u]?.name || 'Member')
  return (
    <div className="nsStack">
      <h3>{status}</h3>
      <div className="mapPanel">
        <Connections state={JSON.stringify([peers, active, online, copies])} />
        <div className="mapNode" data-live={online}>
          You
        </div>
        <div style={{ height: 32 }} />
        <div className="mapNode" data-live={online}>
          {active
            ? name(active) + ' · Member host'
            : net.local
              ? 'This device · Primary'
              : m.sharing?.dedicated
                ? 'Dedicated host'
                : 'Primary host'}
        </div>
        {active && <small className="primaryLost">Primary unavailable</small>}
        <div className="mapPeers">
          {peers
            .filter((u) => u !== active)
            .map((u) => (
              <div
                className="mapNode"
                key={u}
                data-live={online && copies.includes(u)}
              >
                {name(u)}
                <small>
                  {online && copies.includes(u) ? 'Replicating' : 'Unconfirmed'}
                </small>
              </div>
            ))}
        </div>
      </div>
      <p>
        {!online
          ? 'Showing the last known roster.'
          : active
            ? 'The primary is unavailable. Backup status will refresh on its return.'
            : copies.length
              ? 'A connected volunteer is receiving updates. Reachability can still vary by device.'
              : 'If the primary disconnects, service may pause.'}
      </p>
      <div className="healthFacts">
        <span>
          Hosting policy<b>{mode || 'Owner'}</b>
        </span>
        <span>
          Online members
          <b>
            {online
              ? Object.values(m.members).filter((p) => p.presence !== 'offline')
                  .length
              : '—'}
          </b>
        </span>
        <span>
          Registered hosts<b>{peers.length}</b>
        </span>
        <span>
          Live replicas<b>{online && !active ? copies.length : '—'}</b>
        </span>
      </div>
      {net.pool?.enabled && (
        <p>
          Your copy ·{' '}
          {net.pool.syncing ? 'Syncing' : net.pool.ready ? 'Ready' : 'Waiting'}{' '}
          {net.pool.problem}
        </p>
      )}
    </div>
  )
}
