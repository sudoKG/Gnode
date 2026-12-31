import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  AtSign,
  Clapperboard,
  Radio,
  Lock,
  MessageSquare,
  Mic,
  Palette,
  Pencil,
  Plus,
  Shield,
  Trash2,
  Users,
} from 'lucide-react'
import { builtIn, roleIds, mentionPermissions } from '../core/roles.cjs'
import './role-settings.css'

const descriptions = {
  member: 'Send messages, join calls and control Watch Together',
  admin: 'Manage channels, invitations and moderation',
  reader: 'Read messages without posting or joining calls',
}
const palette = [
  '#52DBFF',
  '#648DFF',
  '#AA91FF',
  '#E98AFF',
  '#FF7DA7',
  '#FF7979',
  '#FFA556',
  '#FAD566',
  '#8BDC70',
  '#43D9AA',
]
const defaults = {
  name: '',
  color: palette[0],
  post: true,
  voice: true,
  watchPlayback: true,
}
// Keep any user-selected name color readable in the preview, including
// near-white and near-black colors on the opposite application theme.
function needsDarkBackground(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((pair) => {
    const c = parseInt(pair, 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179
}
const countText = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's')
const assigned = (members, id) =>
  Object.values(members).filter((p) => roleIds(p).includes(id))
const sameRole = (a, b) =>
  a &&
  b &&
  a.name === b.name &&
  a.color.toLowerCase() === b.color.toLowerCase() &&
  a.post === b.post &&
  a.voice === b.voice &&
  (a.watchPlayback ?? a.voice) === (b.watchPlayback ?? b.voice) &&
  Object.values(mentionPermissions).every((k) => !!a[k] === !!b[k])

export function RoleSettings({
  m,
  me,
  ready,
  request,
  ownerSelect,
  viewMembers,
  backRef,
}) {
  const owner = me === m.owner
  const [editing, edit] = useState(null)
  const [notice, setNotice] = useState('')
  const entries = Object.entries(m.roles || {})
  const full = entries.length >= 24
  const start = (role) => {
    setNotice('')
    edit(role)
  }
  if (owner && editing)
    return (
      <RoleEditor
        roles={m.roles}
        groupMentions={m.groupMentions}
        watchRoles={m.watchRoles}
        initial={editing}
        me={m.members[me]}
        members={m.members}
        channels={m.channels}
        disabled={!ready}
        save={request}
        viewMembers={viewMembers}
        backRef={backRef}
        close={(text) => {
          edit(null)
          setNotice(text || '')
        }}
      />
    )
  return (
    <div className="nsStack rolePanel">
      <div className="nsLine">
        <h3>Roles</h3>
        {owner && (
          <button
            className="primary"
            disabled={!ready || full}
            onClick={() => start(defaults)}
          >
            <Plus />
            Create role
          </button>
        )}
      </div>
      {notice && (
        <div className="roleNotice" role="status">
          <Check />
          {notice}
        </div>
      )}
      {!owner && (
        <small>Only the Network owner can create or edit roles.</small>
      )}
      <div>
        <h4>Custom roles · {entries.length} / 24</h4>
        {full && owner && (
          <small>Role limit reached. You can still edit existing roles.</small>
        )}
        {entries.length === 0 ? (
          <div className="roleEmpty">
            <span className="roleBadge">
              <Shield />
            </span>
            <div>
              <b>No custom roles yet</b>
              <small>
                Choose a name color and decide who can send messages and join
                calls.
              </small>
            </div>
          </div>
        ) : (
          <div className="nsList">
            {entries.map(([id, r]) => {
              const Row = owner ? 'button' : 'div'
              return (
                <Row
                  key={id}
                  className="roleRow"
                  style={{ '--role': r.color }}
                  {...(owner
                    ? {
                        'aria-label': 'Edit ' + r.name,
                        onClick: () => start({ ...r, id }),
                      }
                    : {})}
                >
                  <span className="roleBadge">
                    <Shield />
                  </span>
                  <span className="roleText">
                    <b>{r.name}</b>
                    <small>
                      {countText(assigned(m.members, id).length, 'member')} ·{' '}
                      {r.post ? 'Can post' : 'Read only'} ·{' '}
                      {r.voice ? 'Calls on' : 'Calls off'}
                    </small>
                  </span>
                  {owner && (
                    <span className="roleEditAction">
                      <Pencil />
                      Edit
                    </span>
                  )}
                </Row>
              )
            })}
          </div>
        )}
      </div>
      {owner && <div className="roleSelf">{ownerSelect}</div>}
      <div>
        <h4>Built-in roles</h4>
        <div className="nsList">
          {Object.entries(builtIn).map(([id, name]) => (
            <div key={id} className="roleRow">
              <Lock aria-label="Fixed permissions" />
              <span className="roleText">
                <b>{name}</b>
                <small>{descriptions[id]}</small>
              </span>
              <span
                className="roleCount"
                aria-label={countText(assigned(m.members, id).length, 'member')}
              >
                <Users />
                {assigned(m.members, id).length}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function RoleEditor({
  roles = {},
  initial = defaults,
  groupMentions,
  watchRoles,
  me,
  members,
  channels,
  disabled,
  save,
  close,
  viewMembers,
  standalone = false,
  backRef,
}) {
  const { id } = initial
  const [draft, setDraft] = useState({
    ...initial,
    watchPlayback: initial.watchPlayback ?? initial.voice,
  })
  const [confirming, confirm] = useState(false)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const panel = useRef(null)
  const nameField = useRef(null)
  const cancel = () => {
    if (busy) return
    if (confirming) {
      confirm(false)
      fail('')
    } else close()
  }
  useImperativeHandle(backRef, () => cancel)
  useLayoutEffect(() => {
    // A role at the bottom of a long list should open at the top of the editor.
    const scroller =
      panel.current.closest('.settingsScreen, aside') ||
      panel.current.closest('.nsContent')
    if (scroller) scroller.scrollTop = 0
    if (!confirming && !window.matchMedia('(pointer: coarse)').matches)
      nameField.current?.focus({ preventScroll: true })
  }, [confirming])
  const change = (patch) => {
    fail('')
    setDraft((prev) => ({ ...prev, ...patch }))
  }
  const name = draft.name.trim()
  const hex = draft.color.trim().replace(/^#/, '')
  const valid = /^[a-f0-9]{6}$/i.test(hex)
  const color = valid ? '#' + hex.toUpperCase() : initial.color
  const values = { name, color, post: draft.post, voice: draft.voice }
  if (watchRoles) values.watchPlayback = draft.watchPlayback
  for (const key of Object.values(mentionPermissions))
    values[key] = !!draft[key]
  const occupied = [
    ...Object.entries(roles)
      .filter(([key]) => key !== id)
      .map(([, r]) => r.name),
    ...Object.values(builtIn),
    'here',
    'everyone',
    '@everyone',
    '@here',
  ]
  const duplicate =
    name !== initial.name &&
    occupied.some((n) => n.toLowerCase() === name.toLowerCase())
  const stale = id && !sameRole(roles[id], initial)
  const blocked = disabled || busy || stale
  const changed = !sameRole(initial, values)
  const canSave = !blocked && valid && name && !duplicate && changed
  const people = id ? assigned(members, id) : []
  const restricted = id ? channels.filter((c) => c.allow === id) : []
  const submit = async (remove = false) => {
    if (blocked || (!remove && !canSave)) return
    setBusy(true)
    fail('')
    try {
      if (remove) await save('dropRole', { id })
      else if (id) await save('updateRole', { id, ...values })
      else await save('customRole', values)
      close(
        remove
          ? 'Role deleted'
          : id
            ? 'Changes saved'
            : 'Role created. Assign it in Members.',
      )
    } catch (e) {
      fail(e.message)
      setBusy(false)
    }
  }
  const permission = (key, Icon, title, description) => (
    <label className="rolePermission">
      <Icon />
      <span className="roleText">
        <b>{title}</b>
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        aria-label={title}
        checked={!!draft[key]}
        disabled={busy}
        onChange={(e) => change({ [key]: e.target.checked })}
      />
    </label>
  )
  return (
    <div
      ref={panel}
      className="roleEditor"
      style={{ '--role': color }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          cancel()
        }
      }}
    >
      {!standalone && (
        <div className="nsLine">
          <h3>{confirming ? 'Delete role?' : id ? 'Edit role' : 'New role'}</h3>
          {id && !confirming && (
            <button
              className="roleMembers"
              disabled={busy || changed || !valid}
              onClick={() => viewMembers(people.length ? id : '')}
            >
              <Users />
              {people.length
                ? countText(people.length, 'member')
                : 'Assign role'}
            </button>
          )}
        </div>
      )}
      {confirming ? (
        <div className="nsBlock">
          <b>{initial.name}</b>
          <p>
            {countText(people.length, 'member')} assigned. Members keep their
            other roles. Anyone left without a role becomes read-only, except
            the owner.
          </p>
          {restricted.length > 0 && (
            <p>
              Only administrators and the owner will have access to{' '}
              {restricted.map((c) => '#' + c.name).join(', ')}.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="roleFields">
            <label>
              Role name
              <input
                ref={nameField}
                maxLength={32}
                value={draft.name}
                placeholder="e.g. Designer"
                disabled={busy}
                aria-invalid={duplicate}
                onChange={(e) => change({ name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit()
                }}
              />
            </label>
            <div className="rolePreview" data-dark={needsDarkBackground(color)}>
              <span className="roleBadge">
                {me?.avatar ? (
                  <img alt="" src={me.avatar} />
                ) : (
                  me?.name?.slice(0, 1).toUpperCase() || 'G'
                )}
              </span>
              <span className="roleText">
                <b>{me?.name || 'You'}</b>
                <small>{name || 'Role preview'}</small>
              </span>
            </div>
          </div>
          {duplicate && (
            <small role="alert">
              That role name is reserved or already in use.
            </small>
          )}
          <div className="roleColors">
            <div className="roleColorHeading">
              <b>Role color</b>
              <label className="rolePicker" title="Choose a custom color">
                <Palette />
                <input
                  type="color"
                  aria-label="Color"
                  value={color}
                  disabled={busy}
                  onChange={(e) =>
                    change({ color: e.target.value.toUpperCase() })
                  }
                />
              </label>
              <input
                className="roleHex"
                aria-label="Hex color"
                maxLength={7}
                value={draft.color}
                disabled={busy}
                spellCheck={false}
                aria-invalid={!valid}
                onChange={(e) => change({ color: e.target.value })}
                onBlur={() => valid && change({ color })}
              />
            </div>
            <div
              className="rolePalette"
              role="group"
              aria-label="Preset colors"
            >
              {palette.map((c) => (
                <button
                  key={c}
                  className="roleChip"
                  aria-label={'Use ' + c}
                  style={{ '--swatch': c }}
                  aria-pressed={valid && c === color}
                  disabled={busy}
                  onClick={() => change({ color: c })}
                >
                  {valid && c === color && <Check />}
                </button>
              ))}
            </div>
            {!valid && (
              <small role="alert">
                Enter six hex digits, for example #52DBFF.
              </small>
            )}
          </div>
          <div className="rolePermissions">
            <h4>Permissions</h4>
            <div className="nsList">
              {permission(
                'post',
                MessageSquare,
                'Send messages and files',
                'Includes reactions and poll votes.',
              )}
              {permission(
                'voice',
                Mic,
                'Join calls',
                'Allows voice and video calls.',
              )}
              {watchRoles ? (
                permission(
                  'watchPlayback',
                  Clapperboard,
                  'Control Watch Together',
                  'Share a video, play, pause and seek for the call. Any assigned role can grant control. Everyone can watch.',
                )
              ) : (
                <small>
                  Update the Network host to set Watch Together permissions.
                </small>
              )}
            </div>
            {restricted.length > 0 && (
              <small>
                Channel access stays the same for{' '}
                {restricted.map((c) => '#' + c.name).join(', ')}.
              </small>
            )}
          </div>
          <div className="rolePermissions">
            <h4>Group mentions</h4>
            {groupMentions ? (
              <>
                <div className="nsList">
                  {permission(
                    'mentionRoles',
                    AtSign,
                    'Mention roles',
                    'Tag everyone who has a specific role.',
                  )}
                  {permission(
                    'mentionHere',
                    Radio,
                    'Mention @here',
                    'Tag online members who can read the channel.',
                  )}
                  {permission(
                    'mentionEveryone',
                    Users,
                    'Mention @everyone',
                    'Include everyone with channel access, even offline members.',
                  )}
                </div>
                <small>
                  Owners and administrators can always use these mentions.
                  Members need permission to post.
                </small>
              </>
            ) : (
              <small>Update the primary host to enable group mentions.</small>
            )}
          </div>
        </>
      )}
      {stale && !busy && (
        <small role="alert">
          This role changed on another device. Cancel and reopen it to get the
          latest settings.
        </small>
      )}
      {error && <small role="alert">{error}</small>}
      <div className="roleFooter">
        {id && !confirming && (
          <button
            className="roleDelete"
            aria-label="Delete role"
            disabled={blocked}
            onClick={() => {
              fail('')
              confirm(true)
            }}
          >
            <Trash2 />
            <span>Delete role</span>
          </button>
        )}
        <button disabled={busy} onClick={cancel}>
          Cancel
        </button>
        {confirming ? (
          <button
            className="roleConfirm"
            disabled={blocked}
            onClick={() => submit(true)}
          >
            Delete role
          </button>
        ) : (
          <button
            className="primary"
            disabled={!canSave}
            onClick={() => submit()}
          >
            {busy ? 'Saving…' : id ? 'Save role' : 'Create role'}
          </button>
        )}
      </div>
    </div>
  )
}
