import { useState } from 'react'
import { Check, Pencil, Plus } from 'lucide-react'
import { roleIds, roleColor, grants } from '../core/roles.cjs'
import './roles.css'

export { roleIds, roleColor, grants }

export const builtIn = {
  member: 'Member',
  admin: 'Administrator',
  reader: 'Read only',
}

export function MemberRoles({ roles = {}, member, self, disabled, onChange }) {
  const ids = roleIds(member)
  const [editing, edit] = useState(false)
  return (
    <div className="memberRoles">
      <div className="mrHeader">
        <span>{self ? 'Your roles' : 'Roles'}</span>
        {onChange && !editing && (
          <button type="button" disabled={disabled} onClick={() => edit(true)}>
            <Pencil /> Edit roles
          </button>
        )}
      </div>
      {editing && onChange ? (
        <Assignment
          roles={roles}
          ids={ids}
          self={self}
          disabled={disabled}
          onChange={onChange}
          close={() => edit(false)}
        />
      ) : (
        <div className="mrBadges">
          {ids.map((id) => (
            <span key={id} className="mrBadge" data-role-id={id}>
              <i style={{ backgroundColor: roles[id]?.color }} />
              {roles[id]?.name || builtIn[id]}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function Assignment({ roles, ids, self, disabled, onChange, close }) {
  const [original] = useState(ids)
  const [chosen, choose] = useState(() => original.filter((id) => roles[id]))
  const [access, setAccess] = useState(() =>
    builtIn[original[0]] ? original[0] : self ? 'member' : 'reader',
  )
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const next = chosen.length
    ? access === 'admin'
      ? ['admin', ...chosen]
      : chosen
    : [access]
  const stale =
    ids.join() !== original.join() || chosen.some((id) => !roles[id])
  const save = async () => {
    setBusy(true)
    fail('')
    try {
      // Single-role changes also work on older primary hosts.
      const change =
        original.length === 1 && next.length === 1
          ? { role: next[0] }
          : { roles: next }
      await onChange({ ...change, previousRoles: original })
      close()
    } catch (e) {
      fail(e.message || 'Could not save roles.')
      setBusy(false)
    }
  }
  return (
    <div className="mrEditor">
      {!!Object.keys(roles).length && (
        <div className="mrChoices" role="group" aria-label="Custom roles">
          {Object.entries(roles).map(([id, role]) => {
            const active = chosen.includes(id)
            return (
              <button
                type="button"
                key={id}
                aria-pressed={active}
                disabled={busy}
                onClick={() =>
                  choose(
                    active ? chosen.filter((x) => x !== id) : [...chosen, id],
                  )
                }
              >
                <i style={{ backgroundColor: role.color }} />
                <span>{role.name}</span>
                {active ? <Check /> : <Plus />}
              </button>
            )
          })}
        </div>
      )}
      <div className="mrFields">
        {chosen.length > 1 && (
          <label>
            Name color
            <select
              disabled={busy}
              value={chosen[0]}
              onChange={(e) =>
                choose([
                  e.target.value,
                  ...chosen.filter((id) => id !== e.target.value),
                ])
              }
            >
              {chosen.map((id) => (
                <option value={id} key={id}>
                  {roles[id]?.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Access
          <select
            disabled={busy}
            value={chosen.length && access !== 'admin' ? 'custom' : access}
            onChange={(e) =>
              setAccess(
                e.target.value === 'custom'
                  ? self
                    ? 'member'
                    : 'reader'
                  : e.target.value,
              )
            }
          >
            {chosen.length ? (
              <option value="custom">Role permissions</option>
            ) : (
              <>
                <option value="member">Member</option>
                <option value="reader">Read only</option>
              </>
            )}
            <option value="admin">Administrator</option>
          </select>
        </label>
      </div>
      <small>
        {self
          ? 'You keep all owner permissions.'
          : access === 'admin'
            ? 'Administrators can manage channels and members and access all channels.'
            : chosen.length
              ? 'Members get the combined permissions of all selected roles.'
              : access === 'reader'
                ? 'Can read messages but cannot post or join calls.'
                : 'Can send messages and join calls.'}
      </small>
      {(error || stale) && (
        <div role="alert">
          {stale
            ? 'Roles changed. Cancel and reopen to see the latest roles.'
            : error}
        </div>
      )}
      <div className="mrActions">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            disabled || busy || stale || next.join() === original.join()
          }
          onClick={save}
        >
          {busy ? 'Saving...' : 'Save roles'}
        </button>
      </div>
    </div>
  )
}
