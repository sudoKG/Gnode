import { PageEditor } from './page-editor'
import { Studio, pages, Banner } from './studio'
import { useState } from 'react'
import { activeInvite } from '../core/invites.cjs'
import {
  SlidersHorizontal,
  LibraryBig,
  Users,
  Shield,
  Hash,
  Globe,
  Link2,
  ScrollText,
  Ban,
  Server,
  Copy,
  Lock,
  ChevronRight,
  Volume2,
  Crown,
  ChevronDown,
  Plus,
  Check,
  Search,
  LogOut,
  Settings2,
} from 'lucide-react'
import { NetworkIcon, PhotoPicker } from './photo'
import { MemberRoles, roleColor, roleIds, builtIn } from './roles'
import { RoleSettings } from './role-settings'
import { channelGroups } from './reorder'
import './network-settings.css'
import { Health, Setup, NetworkProfile } from './community'
import { Library } from './media-library'

const actions = {
  community: 'Updated onboarding and spam protection',
  expression: 'Updated media library',
  joined: 'Joined the Network',
  invite: 'Created an invite',
  revoke: 'Revoked an invite',
  networkPhoto: 'Changed the Network profile',
  welcomeRoom: 'Changed join notifications',
  rename: 'Renamed the Network',
  role: 'Updated member roles',
  customRole: 'Created a role',
  updateRole: 'Edited a role',
  dropRole: 'Deleted a role',
  channel: 'Saved a channel',
  remove: 'Deleted a channel',
  move: 'Moved a channel',
  moveChannel: 'Moved a channel',
  kick: 'Removed a member',
  ban: 'Banned a member',
  unban: 'Lifted a ban',
  timeout: 'Changed timeout',
  transfer: 'Transferred ownership',
  leave: 'Left the Network',
  'listed publicly': 'Listed the Network publicly',
  'made invite-only': 'Made the Network invite-only',
}
const stamp = (time) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
function Face({ p }) {
  return (
    <span className="nsFace" aria-hidden="true">
      {p.avatar ? (
        <img src={p.avatar} alt="" />
      ) : (
        p.name?.slice(0, 1).toUpperCase()
      )}
      <i data-online={p.presence !== 'offline'} />
    </span>
  )
}
import { Transfer } from './migration'
import { Insights } from './insights'
import { Moderation } from './community-tools'
export function NetworkSettings({
  prefs,
  savePrefs,
  tools,
  phone,
  net,
  m,
  me,
  request,
  copy,
  hosting,
  invite,
  leave,
  forget,
  close,
  calling,
  roleBack,
}) {
  const [tab, show] = useState('Overview'),
    [q, search] = useState(''),
    [after, since] = useState(''),
    [before, until] = useState(''),
    [filter, setFilter] = useState(''),
    [draft, edit] = useState(null),
    [expanded, expand] = useState(''),
    [confirm, ask] = useState(null),
    [error, fail] = useState(''),
    [result, saved] = useState(''),
    [busy, setBusy] = useState(false),
    [preparing, prepare] = useState(false),
    [title, setTitle] = useState(m.name),
    [photo, setPhoto] = useState(m.photo || ''),
    [welcomeRoom, setWelcomeRoom] = useState(m.welcomeRoom),
    [copied, setCopied] = useState(false)
  const members = Object.entries(m.members),
    online = members.filter(([, p]) => p.presence !== 'offline').length
  const roles = Object.entries(m.roles || {}),
    bans = Object.entries(m.bans || {}),
    audit = m.audit || []
  const invites = Object.entries(m.invites || {}).filter(([, i]) =>
    activeInvite(i),
  )
  const welcomeChannels = m.channels.filter(
    (c) => c.type === 'text' && !c.private && !c.allow,
  )
  const owner = m.owner === me,
    staff = owner || m.members[me]?.role === 'admin',
    ready = net.status === 'Connected' && !m.standby
  const sections = [
    ['Overview', SlidersHorizontal],
    ['Access', m.listed ? Globe : Lock],
    ...(owner ? [['Public page', Globe]] : []),
    ['Channels', Hash, m.channels.length],
    ['Members', Users, members.length],
    ['Roles', Shield, roles.length + 3],
    ['Live map', Server],
    ...pages.map((p, i) => [p, i === 1 ? Shield : Users]),
    ...(owner && net.local && tools && !phone
      ? [['Move primary', Server]]
      : []),
    ...(tools ? [['Storage & limits', Server]] : []),
    ...(m.community ? [['My profile', Users]] : []),
    ...(staff && !m.standby
      ? [
          ...(m.community
            ? [
                ['Onboarding', SlidersHorizontal],
                ['Media library', LibraryBig],
              ]
            : []),
          ['Invites', Link2, invites.length],
          ['Moderation', Shield, m.reports || 0],
          ['Bans', Ban, bans.length],
          ['Audit log', ScrollText],
        ]
      : []),
  ]
  const page = sections.some(([t]) => t === tab) ? tab : 'Overview'
  const change = (t) => {
    show(t)
    saved('')
    search('')
    setFilter('')
    edit(null)
    expand('')
    fail('')
    ask(null)
  }
  const run = async (fn, done) => {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await fn()
      ask(null)
      done?.()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  const send = (op, args = {}, done) =>
    run(async () => {
      saved('')
      await request(op, args)
      if (['community', 'expression', 'flair', 'automod'].includes(op))
        saved(op === 'expression' ? 'Library updated' : 'Changes saved')
    }, done)
  const confirmAction = (label, body, fn) => ask({ label, body, fn })
  const match = (text) => text.toLowerCase().includes(q.trim().toLowerCase())
  const roleName = (p) => {
    const name = m.roles?.[p.role]?.name || builtIn[p.role] || 'Member'
    return p.extraRoles?.length ? name + ' +' + p.extraRoles.length : name
  }
  const find = (label, options = []) => (
    <div className="nsTools">
      <label>
        <Search size={16} />
        <input
          aria-label={label}
          placeholder={label}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {options.length > 0 && (
        <select
          aria-label={'Filter ' + page}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">
            All {page === 'Members' ? 'roles' : 'actions'}
          </option>
          {options.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
    </div>
  )
  const list = members
    .filter(
      ([id, p]) =>
        match(p.name + ' ' + id) && (!filter || roleIds(p).includes(filter)),
    )
    .sort(
      ([a, x], [b, y]) =>
        Number(b === m.owner) - Number(a === m.owner) ||
        Number(x.presence === 'offline') - Number(y.presence === 'offline') ||
        x.name.localeCompare(y.name),
    )
  const entries = audit.filter(
    (a) =>
      (!after || a.time >= new Date(after + 'T00:00').getTime()) &&
      (!before || a.time <= new Date(before + 'T23:59:59.999').getTime()) &&
      (!filter || a.op === filter) &&
      match(
        [
          actions[a.op] || a.op,
          a.actor,
          m.members[a.user]?.name,
          a.subject,
          a.before,
          a.after,
          a.target,
          a.user,
        ].join(' '),
      ),
  )
  const editRow = (label, field, maxLength, props = {}) => (
    <label>
      {label}
      <input
        value={draft[field] ?? ''}
        maxLength={maxLength}
        onChange={(e) => edit({ ...draft, [field]: e.target.value })}
        {...props}
      />
    </label>
  )
  const roleSelect = (id, p) => (
    <MemberRoles
      key={id}
      roles={m.roles}
      self={id === me}
      member={p}
      disabled={!ready || busy}
      onChange={
        owner ? (args) => request('role', { user: id, ...args }) : undefined
      }
    />
  )
  const titleBar = (name, action) => (
    <div className="nsLine">
      <h3>{name}</h3>
      {action}
    </div>
  )
  const destructive = (label, body, op, args) => (
    <button
      className="nsRed"
      disabled={!ready || busy}
      onClick={() =>
        confirmAction(label, body, () => send(op, args, () => edit(null)))
      }
    >
      {label}
    </button>
  )
  const keyRow = (
    <div className="nsKey">
      <code>{net.key}</code>
      <button
        aria-label="Copy Network key"
        onClick={() => run(copy, () => setCopied(true))}
      >
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  )
  const memberControls = (id, p) => {
    const args = { user: id }
    const timed = p.until > Date.now()
    return (
      <div className="nsStack nsInset">
        <small>{id}</small>
        {roleSelect(id, p)}
        {staff && id !== m.owner && (owner || p.role !== 'admin') && (
          <div className="nsActions">
            <button
              disabled={!ready || busy}
              onClick={() => send('timeout', { ...args, clear: timed })}
            >
              {timed ? 'Clear timeout' : 'Timeout 10 min'}
            </button>
            {destructive(
              'Kick',
              'Remove ' + p.name + '? They can join again with access.',
              'kick',
              args,
            )}
            {destructive(
              'Ban',
              'Remove ' + p.name + ' and prevent this account from rejoining?',
              'ban',
              args,
            )}
            {owner &&
              destructive(
                'Transfer ownership',
                'Give ' +
                  p.name +
                  ' all owner permissions? This device will still host the Network.',
                'transfer',
                args,
              )}
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="networkSettings">
      <div className="nsSide">
        <div className="nsIdentity">
          <NetworkIcon name={m.name} photo={m.photo} size={39} />
          <div>
            <b>{m.name}</b>
            <small>{owner ? 'Owner' : roleName(m.members[me] || {})}</small>
          </div>
        </div>
        <div
          className="nsTabs"
          role="group"
          aria-label="Network settings sections"
        >
          {sections.map(([name, Icon, count]) => (
            <button
              key={name}
              aria-label={name}
              aria-pressed={page === name}
              onClick={() => change(name)}
            >
              <Icon size={17} />
              {name}
              {count !== undefined && <small>{count}</small>}
            </button>
          ))}
          <button onClick={hosting}>
            <Server size={17} />
            Network hosting
          </button>
        </div>
      </div>
      <section className="nsContent" key={page}>
        {error && <div role="alert">{error}</div>}
        {result && (
          <div role="status" className="nsSuccess">
            {result}
          </div>
        )}
        {confirm ? (
          <div className="nsStack nsConfirm">
            <h3>{confirm.label}</h3>
            <p>{confirm.body}</p>
            <div className="nsActions">
              <button disabled={busy} onClick={() => ask(null)}>
                Cancel
              </button>
              <button className="primary" disabled={busy} onClick={confirm.fn}>
                Confirm
              </button>
            </div>
          </div>
        ) : (
          <>
            {!ready && <p>Connect to the primary host to make changes.</p>}
            {pages.includes(page) && (
              <Studio
                {...{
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
                }}
              />
            )}
            {page === 'Overview' && <Banner m={m} />}
            {page === 'Live map' && (
              <>
                <Health net={net} m={m} me={me} />
                {tools && <Insights run={tools} net={net} phone={phone} />}
              </>
            )}
            {page === 'Move primary' && (
              <Transfer
                m={m}
                me={me}
                disabled={!ready || busy}
                run={tools}
                close={close}
              />
            )}
            {page === 'Storage & limits' && (
              <Insights run={tools} net={net} phone={phone} />
            )}
            {page === 'Moderation' && (
              <Moderation
                m={m}
                request={request}
                send={send}
                disabled={!ready || busy}
              />
            )}
            {page === 'Onboarding' && (
              <Setup me={me} m={m} save={send} disabled={!ready || busy} />
            )}
            {page === 'Media library' && (
              <Library m={m} save={send} disabled={!ready || busy} />
            )}
            {page === 'My profile' && (
              <NetworkProfile
                m={m}
                me={me}
                save={send}
                disabled={!ready || busy}
              />
            )}
            {page === 'Overview' && (
              <>
                <div className="nsBanner">
                  <NetworkIcon name={title} photo={photo} size={60} />
                  <div>
                    <h3>{title || m.name}</h3>
                    <small>
                      {online} online · {members.length}{' '}
                      {members.length === 1 ? 'member' : 'members'} ·{' '}
                      {m.listed ? 'Public' : 'Invite only'}
                    </small>
                  </div>
                </div>
                {staff ? (
                  <>
                    <PhotoPicker
                      name={title}
                      photo={photo}
                      change={setPhoto}
                      busy={preparing}
                      onBusy={prepare}
                      disabled={busy || !ready || calling}
                    />
                    <label>
                      Network name
                      <input
                        value={title}
                        maxLength={48}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </label>
                    {m.welcomeRoom !== undefined && (
                      <div className="nsBlock nsWelcome">
                        <label className="nsWelcomeRow">
                          <span>
                            <b>Join notifications</b>
                            <small>
                              Welcome new members when they join this Network.
                            </small>
                          </span>
                          <input
                            type="checkbox"
                            role="switch"
                            aria-label="Join notifications"
                            checked={!!welcomeRoom}
                            disabled={!ready || busy || !welcomeChannels.length}
                            onChange={(e) =>
                              setWelcomeRoom(
                                e.target.checked
                                  ? (
                                      welcomeChannels.find(
                                        (c) => c.id === m.welcomeRoom,
                                      ) ||
                                      welcomeChannels.find(
                                        (c) =>
                                          c.name.toLowerCase() === 'general',
                                      ) ||
                                      welcomeChannels[0]
                                    ).id
                                  : '',
                              )
                            }
                          />
                        </label>
                        {welcomeRoom ? (
                          <label>
                            Welcome channel
                            <select
                              value={welcomeRoom}
                              disabled={!ready || busy}
                              onChange={(e) => setWelcomeRoom(e.target.value)}
                            >
                              {welcomeChannels.map((c) => (
                                <option key={c.id} value={c.id}>
                                  #{c.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          !welcomeChannels.length && (
                            <small>
                              Create an open text channel to enable welcomes.
                            </small>
                          )
                        )}
                      </div>
                    )}
                    <button
                      className="primary nsSave"
                      disabled={busy || preparing || !ready || !title.trim()}
                      onClick={() =>
                        send(
                          'networkPhoto',
                          { name: title, photo, welcomeRoom },
                          close,
                        )
                      }
                    >
                      Save changes
                    </button>
                  </>
                ) : null}
                <div className="nsBlock">
                  <div className="nsLine">
                    <Server />
                    <div>
                      <b>{net.local ? 'Hosted here' : 'Remote host'}</b>
                      <small>
                        {net.status}
                        {net.port ? ' · TCP ' + net.port : ''}
                      </small>
                    </div>
                    <button onClick={hosting}>
                      Hosting <ChevronRight />
                    </button>
                  </div>
                  {keyRow}
                </div>
                {!net.local && !owner && (
                  <button
                    className="nsRed"
                    disabled={!ready || busy}
                    onClick={() =>
                      confirmAction(
                        'Leave Network',
                        'Leave ' +
                          m.name +
                          '? ' +
                          (net.community
                            ? 'You can rejoin from Public Networks.'
                            : 'You may need another invite to return.'),
                        () => run(leave, close),
                      )
                    }
                  >
                    <LogOut />
                    Leave Network
                  </button>
                )}
                {forget && (
                  <details>
                    <summary>Local data</summary>
                    <p>
                      {net.local
                        ? 'Permanently remove this host and its local history.'
                        : 'Remove local history and disconnect on this device.'}
                    </p>
                    <button
                      className="nsRed"
                      onClick={() =>
                        confirmAction(
                          net.local
                            ? 'Delete hosted Network'
                            : 'Forget this Network',
                          net.local
                            ? 'Stop hosting and permanently delete local Network data?'
                            : 'Remove local history and disconnect?',
                          () => run(forget, close),
                        )
                      }
                    >
                      {net.local
                        ? 'Delete hosted Network'
                        : 'Forget this Network'}
                    </button>
                  </details>
                )}
              </>
            )}
            {page === 'Public page' && owner && (
              <PageEditor
                {...{ net, m, ready, request }}
                access={() => change('Access')}
              />
            )}
            {page === 'Access' && (
              <>
                <h3>Discovery &amp; access</h3>
                <div className="nsBlock">
                  <div className="nsLine">
                    {m.listed ? <Globe /> : <Lock />}
                    <div>
                      <b>{m.listed ? 'Public Network' : 'Invite only'}</b>
                      <small>
                        {m.internet
                          ? 'Internet invites enabled'
                          : 'Internet invites disabled'}
                      </small>
                    </div>
                  </div>
                  <p>
                    People in other Networks can discover a public Network
                    through its online members. Anyone with the Network key can
                    join as a member. Search results omit member names. A shared
                    host can see which devices contribute listings.
                  </p>
                  {owner && !m.internet && (
                    <p>
                      Enable Internet invites on the primary host first. On
                      desktop, open Invite people and generate an Internet
                      invite. On Android, open Network hosting.
                    </p>
                  )}
                  {owner && (
                    <button
                      className="secondary"
                      disabled={!ready || busy || (!m.internet && !m.listed)}
                      onClick={() =>
                        confirmAction(
                          m.listed ? 'Make invite-only' : 'List publicly',
                          m.listed
                            ? 'Stop new public joins? Existing members and invites will stay.'
                            : 'Allow anyone to join without an invite and publish the Network name, key and member count?',
                          () => send('listing', { on: !m.listed }),
                        )
                      }
                    >
                      {m.listed ? 'Make invite-only' : 'List publicly'}
                    </button>
                  )}
                </div>
                <p>
                  Only the owner can change listing status. Disabling Internet
                  invites also removes a public listing.
                </p>
                <button className="secondary" onClick={hosting}>
                  <Server />
                  Network hosting
                </button>
              </>
            )}
            {page === 'Members' && (
              <>
                {titleBar(
                  'Members',
                  staff && (
                    <button disabled={!ready} onClick={invite}>
                      <Plus />
                      Invite
                    </button>
                  ),
                )}
                {find('Search members', [
                  ...Object.entries(builtIn),
                  ...roles.map(([id, r]) => [id, r.name]),
                ])}
                <div className="nsList">
                  {list.map(([id, p]) => (
                    <div key={id}>
                      <button
                        className="nsLine nsPerson"
                        aria-expanded={expanded === id}
                        onClick={() => expand(expanded === id ? '' : id)}
                      >
                        <Face p={p} />
                        <div>
                          <b style={{ color: roleColor(m.roles, p) }}>
                            {p.name}
                            {id === me ? ' (you)' : ''}
                          </b>
                          <small>
                            {p.until > Date.now()
                              ? 'Timed out'
                              : p.presence || 'offline'}
                          </small>
                        </div>
                        {id === m.owner && <Crown className="nsCrown" />}
                        <span className="nsPill">{roleName(p)}</span>
                        {expanded === id ? <ChevronDown /> : <ChevronRight />}
                      </button>
                      {expanded === id && memberControls(id, p)}
                    </div>
                  ))}
                </div>
                {!list.length && <p>No matching members.</p>}
              </>
            )}
            {page === 'Roles' && (
              <RoleSettings
                backRef={roleBack}
                m={m}
                me={me}
                ready={ready && !busy}
                request={request}
                ownerSelect={owner && roleSelect(me, m.members[me])}
                viewMembers={(id) => {
                  change('Members')
                  setFilter(id)
                }}
              />
            )}

            {page === 'Channels' && (
              <>
                {titleBar(
                  'Channels',
                  staff && !draft && (
                    <button
                      disabled={!ready}
                      onClick={() => edit({ name: '', type: 'text' })}
                    >
                      <Plus />
                      Add channel
                    </button>
                  ),
                )}
                {draft && staff ? (
                  <div className="nsStack nsBlock">
                    {editRow('Channel name', 'name', 40)}
                    {!draft.id && (
                      <label>
                        Type
                        <select
                          value={draft.type}
                          onChange={(e) =>
                            edit({ ...draft, type: e.target.value })
                          }
                        >
                          {['text', 'voice', 'forum', 'announcement'].map(
                            (t) => (
                              <option key={t}>{t}</option>
                            ),
                          )}
                        </select>
                      </label>
                    )}
                    {editRow('Category', 'category', 32)}
                    {editRow('Topic', 'topic', 150)}
                    {draft.type !== 'voice' && (
                      <label>
                        Welcome message
                        <textarea
                          rows={5}
                          maxLength={1500}
                          value={draft.welcome || ''}
                          onChange={(e) =>
                            edit({ ...draft, welcome: e.target.value })
                          }
                        />
                        <small>
                          Shown at the start of this channel, including for
                          people who join later.
                        </small>
                      </label>
                    )}
                    {draft.type === 'voice'
                      ? editRow('Participant limit', 'limit', 1, {
                          type: 'number',
                          min: 1,
                          max: m?.sharing?.mesh ? 16 : 8,
                        })
                      : editRow('Slow mode in seconds', 'slow', 4, {
                          type: 'number',
                          min: 0,
                          max: 3600,
                        })}
                    <label>
                      Who can access
                      <select
                        value={draft.allow || (draft.private ? 'private' : '')}
                        onChange={(e) =>
                          edit({
                            ...draft,
                            private: !!e.target.value,
                            allow:
                              e.target.value === 'private'
                                ? ''
                                : e.target.value,
                          })
                        }
                      >
                        <option value="">Everyone</option>
                        <option value="private">Administrators only</option>
                        {roles.map(([id, r]) => (
                          <option key={id} value={id}>
                            {r.name} and administrators
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="nsActions">
                      <button onClick={() => edit(null)}>Cancel</button>
                      <button
                        className="primary"
                        disabled={!ready || busy || !draft.name.trim()}
                        onClick={() =>
                          send(
                            'channel',
                            { id: draft.id, channel: draft },
                            () => edit(null),
                          )
                        }
                      >
                        Save channel
                      </button>
                      {draft.id &&
                        destructive(
                          'Delete channel',
                          'Delete ' + draft.name + '?',
                          'remove',
                          { id: draft.id },
                        )}
                    </div>
                  </div>
                ) : (
                  <>
                    {staff && (
                      <p>
                        Drag channels in the sidebar to reorder them or move
                        them between categories.
                      </p>
                    )}
                    {channelGroups(m.channels).map(([name, group]) => (
                      <div key={name}>
                        <h4>{name}</h4>
                        <div className="nsList">
                          {group.map((c) => (
                            <div key={c.id} className="nsLine">
                              {c.type === 'voice' ? <Volume2 /> : <Hash />}
                              <div>
                                <b>{c.name}</b>
                                <small>
                                  {c.type}
                                  {c.private ? ' · Restricted' : ''}
                                </small>
                              </div>
                              {staff && (
                                <button
                                  aria-label={'Edit ' + c.name}
                                  onClick={() => edit(c)}
                                >
                                  <Settings2 />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
            {page === 'Invites' && (
              <>
                {titleBar(
                  'Active invites',
                  <button onClick={invite} disabled={!ready}>
                    <Plus />
                    New invite
                  </button>,
                )}
                {invites.length ? (
                  <div className="nsList">
                    {invites.map(([code, i]) => (
                      <div className="nsLine" key={code}>
                        <Link2 />
                        <div>
                          <b>
                            {code.slice(0, 7)}… ·{' '}
                            {i.reusable ? 'Unlimited uses' : i.uses + ' left'}
                          </b>
                          <small>
                            {builtIn[i.role]} ·{' '}
                            {i.expires === null
                              ? 'Never expires'
                              : 'Expires ' + stamp(i.expires)}
                          </small>
                        </div>
                        {destructive(
                          'Revoke',
                          'Disable this link immediately?',
                          'revoke',
                          { code },
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>No active invites. Used and expired links are hidden.</p>
                )}
              </>
            )}
            {page === 'Bans' && (
              <>
                <h3>Banned accounts</h3>
                {find('Search bans')}
                <div className="nsList">
                  {bans
                    .filter(([id, name]) => match(name + ' ' + id))
                    .map(([id, name]) => (
                      <div className="nsLine" key={id}>
                        <Ban />
                        <div>
                          <b>{name}</b>
                          <small>{id}</small>
                        </div>
                        {destructive(
                          'Unban',
                          'Allow ' + name + ' to join again?',
                          'unban',
                          { user: id },
                        )}
                      </div>
                    ))}
                </div>
                {!bans.length ? (
                  <p>
                    No accounts are banned. Manage members from the Members
                    section.
                  </p>
                ) : (
                  !bans.some(([id, name]) => match(name + ' ' + id)) && (
                    <p>No matching bans.</p>
                  )
                )}
              </>
            )}
            {page === 'Audit log' && (
              <>
                <h3>Audit log</h3>
                <p>The most recent 150 events, in your local time.</p>
                <div className="nsActions">
                  <label>
                    From
                    <input
                      type="date"
                      value={after}
                      onChange={(e) => since(e.target.value)}
                    />
                  </label>
                  <label>
                    Through
                    <input
                      type="date"
                      value={before}
                      onChange={(e) => until(e.target.value)}
                    />
                  </label>
                </div>
                {find(
                  'Search activity',
                  [...new Set(audit.map((a) => a.op))].map((k) => [
                    k,
                    actions[k] || k,
                  ]),
                )}
                <div className="nsList">
                  {entries.map((a, i) => {
                    const p = m.members[a.user],
                      name =
                        a.actor ||
                        p?.name ||
                        m.bans?.[a.user] ||
                        a.user.slice(0, 8)
                    const target =
                      a.subject ||
                      m.members[a.target]?.name ||
                      m.bans?.[a.target] ||
                      m.channels.find((c) => c.id === a.target)?.name ||
                      a.target?.slice(0, 8)
                    return (
                      <details key={a.time + '-' + i}>
                        <summary className="nsLine">
                          <Face p={p || { name, presence: 'offline' }} />
                          <div>
                            <b>
                              {actions[a.op] || a.op}
                              {target ? ' · ' + target : ''}
                            </b>
                            <small>
                              {name} · {stamp(a.time)}
                            </small>
                          </div>
                          <ChevronDown />
                        </summary>
                        <div className="nsInset">
                          <small>Account · {a.user}</small>
                          {(a.before || a.after) && (
                            <>
                              <small>Before · {a.before || 'None'}</small>
                              <small>After · {a.after || 'None'}</small>
                            </>
                          )}
                          {a.target && <small>Target · {a.target}</small>}
                        </div>
                      </details>
                    )
                  })}
                </div>
                {!entries.length && <p>No matching events.</p>}
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
