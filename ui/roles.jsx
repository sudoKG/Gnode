export function roleColor(roles, member) {
  const color = roles?.[member?.role]?.color
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
    ? color
    : undefined
}

export function RoleSelect({ roles, member, self, disabled, onChange }) {
  return (
    <div className="roleSelect">
      <label>
        {self ? 'Your role' : 'Role'}
        <select
          value={member.role}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="member">Member</option>
          <option value="admin">Administrator</option>
          <option value="reader">Read only</option>
          {Object.entries(roles || {}).map(([id, role]) => (
            <option key={id} value={id}>
              {role.name}
            </option>
          ))}
        </select>
      </label>
      {self && <small>You keep all owner permissions with any role.</small>}
    </div>
  )
}
