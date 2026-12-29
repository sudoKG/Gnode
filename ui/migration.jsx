import { useState } from 'react'
export function Transfer({ m, me, run, disabled, close }) {
  const [target, T] = useState(me),
    [password, P] = useState(''),
    [copy, C] = useState(''),
    [agree, A] = useState(false),
    [error, E] = useState(''),
    [busy, B] = useState(false)
  return (
    <div className="nsStack">
      <h3>Move this Network</h3>
      <p>
        Export the hosting key, membership, channels, permissions, invitations
        and encrypted history. Your personal account key stays here. The Network
        keeps its ID.
      </p>
      <label>
        Destination owner
        <select
          value={target}
          onChange={(e) => {
            T(e.target.value)
            A(false)
          }}
        >
          {Object.entries(m.members).map(([id, p]) => (
            <option value={id} key={id}>
              {id === me
                ? 'Keep ownership · another computer or dedicated server'
                : p.name + ' · ' + id.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
      {target !== me && (
        <div className="ctCard">
          <strong>Verify this account ID in person</strong>
          <code>{target}</code>
          <p>
            The selected member becomes owner. You return as a regular member.
            Only their account can open this handoff. They must already have
            this Network on desktop.
          </p>
        </div>
      )}
      <p>
        Save to a new file. Import from Add a Network → Import Network. Share
        the password separately. Old backups may still hold the hosting key. A
        previous copy could impersonate this Network. Transfer only between
        trusted operators.
      </p>
      <label>
        Archive password
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => P(e.target.value)}
        />
      </label>
      <label>
        Repeat password
        <input
          type="password"
          autoComplete="new-password"
          value={copy}
          onChange={(e) => C(e.target.value)}
        />
      </label>
      <label className="ctCheck">
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => A(e.target.checked)}
        />
        I understand saving retires this primary and removes its host records
        here. If I lose the file or password, I may lose the Network.
      </label>
      <button
        className="primary"
        disabled={
          busy ||
          disabled ||
          !agree ||
          copy !== password ||
          password.length < 10
        }
        onClick={async () => {
          B(true)
          try {
            if (await run('movePrimary', { target, password })) close()
          } catch (e) {
            E(e.message)
          } finally {
            B(false)
          }
        }}
      >
        Save transfer and stop hosting
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
