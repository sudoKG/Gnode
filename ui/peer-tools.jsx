import { useEffect, useState } from 'react'
import {
  UserPlus,
  ScanLine,
  QrCode,
  Copy,
  Users,
  ShieldCheck,
  Check,
} from 'lucide-react'
import QRCode from 'qrcode'
import { Scan } from '../android/scan'
import './peer-tools.css'

export function FriendTools({ s, run, copy, open, calling }) {
  const [input, type] = useState('')
  const [trusted, trust] = useState(false)
  const [approved, approve] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [scan, scanning] = useState(false)
  const [qr, image] = useState('')
  const [copied, copiedCode] = useState(false)
  const {
    code,
    status,
    request,
    name,
    user,
    ready,
    error: issue,
  } = s.friendCode || {}
  useEffect(() => {
    let live = true
    image('')
    copiedCode(false)
    if (code)
      QRCode.toDataURL(code, { width: 256, margin: 3 })
        .then((url) => {
          if (live) image(url)
        })
        .catch(() => fail('Copy the code to share it.'))
    return () => {
      live = false
    }
  }, [code])
  const perform = async (fn) => {
    setBusy(true)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  const action = (action) =>
    perform(() =>
      run('friendCode', { action, code: input.trim(), request, trusted }),
    )
  if (scan)
    return (
      <div className="friendScan">
        <Scan
          friend
          back={() => scanning(false)}
          accept={(value) => {
            type(value)
            scanning(false)
          }}
        />
      </div>
    )
  return (
    <div className="peerTools">
      {s.groupInvites?.map((f) => (
        <div className="peerCard" key={f.tag}>
          <strong>
            <Users /> Group invitation from {f.names[f.network]}
          </strong>
          <p>
            {f.group
              .filter((u) => u !== s.me)
              .map((u) => f.names[u])
              .join(' · ')}
          </p>
          <details>
            <summary>Check account IDs</summary>
            {f.group.map((u) => (
              <p key={u}>
                {f.names[u]}
                <code>{u}</code>
              </p>
            ))}
          </details>
          <small>
            Joining shares your profile and can reveal your IP address to every
            participant. Only join if you trust them.
          </small>
          <label className="trustCheck">
            <input
              type="checkbox"
              checked={approved === f.tag}
              onChange={(e) => approve(e.target.checked ? f.tag : '')}
            />
            I trust everyone in this group with my IP address.
          </label>
          <button
            className="primary"
            disabled={busy || approved !== f.tag}
            onClick={() =>
              perform(async () => {
                const result = await run('directGroup', {
                  action: 'accept',
                  tag: f.tag,
                  trusted: approved === f.tag,
                })
                open(result.room, result.key)
              })
            }
          >
            Join group DM
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              perform(() =>
                run('directGroup', { action: 'decline', tag: f.tag }),
              )
            }
          >
            Decline invitation
          </button>
        </div>
      ))}
      <div className="peerCard">
        {!ready && (
          <label className="trustCheck">
            <input
              type="checkbox"
              checked={trusted}
              onChange={(e) => trust(e.target.checked)}
              disabled={!!code || !!status}
            />
            I trust this friend with my IP address.
          </label>
        )}
        {ready ? (
          <>
            <strong>
              <ShieldCheck /> Connected with {ready.name}
            </strong>
            <p>You can message and call each other without a shared Network.</p>
            <button
              className="primary"
              onClick={() =>
                perform(async () => {
                  await run('friendCode', { action: 'cancel' })
                  open(ready.room, ready.key)
                })
              }
            >
              Open direct messages
            </button>
          </>
        ) : request ? (
          <>
            <strong>
              <UserPlus /> {name} wants to connect
            </strong>
            <p>
              Check their account ID. Accepting allows direct connections and IP
              sharing on this device.
            </p>
            <code>{user}</code>
            <button
              className="primary"
              disabled={busy || !trusted}
              onClick={() => action('accept')}
            >
              Accept friend request
            </button>
          </>
        ) : code ? (
          <>
            <strong>
              <QrCode /> Your one-time friend code
            </strong>
            <p>
              Share privately and keep Gnode open. This code expires in 10
              minutes. You’ll approve the request here.
            </p>
            {qr && <img alt="Friend QR code" src={qr} />}
            <input
              readOnly
              aria-label="Your friend code"
              value={code}
              onFocus={(e) => e.target.select()}
            />
            <button
              className="primary"
              onClick={() =>
                perform(async () => {
                  await copy(code)
                  copiedCode(true)
                })
              }
            >
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy friend code'}
            </button>
          </>
        ) : status ? (
          <strong role="status">{status}</strong>
        ) : (
          <>
            <strong>
              <UserPlus /> Connect without a Network
            </strong>
            <p>
              Use a shared Network to keep your IP private from ordinary
              members. Friend codes connect directly and can expose your IP
              before approval. Only share or scan codes with people you trust.
            </p>
            <button
              className="primary"
              disabled={busy || !trusted}
              onClick={() => action('generate')}
            >
              <QrCode /> Create friend code
            </button>
            <label>
              Friend code
              <input
                value={input}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="gnode://friend/…"
                onChange={(e) => type(e.target.value)}
                maxLength={180}
              />
            </label>
            <button
              className="secondary"
              disabled={busy || calling}
              onClick={() => scanning(true)}
            >
              <ScanLine /> Scan friend QR
            </button>
            {input.trim() && (
              <button
                className="primary"
                disabled={busy || !trusted}
                onClick={() => action('redeem')}
              >
                Send friend request
              </button>
            )}
          </>
        )}
        {(request || status || code || ready) && (
          <button className="secondary" onClick={() => action('cancel')}>
            {request
              ? 'Decline request'
              : ready
                ? 'Add another friend'
                : 'Cancel'}
          </button>
        )}
        <small>
          Direct connections can reveal your IP address to friends and discovery
          peers. A friend code never gives access to your account.
        </small>
      </div>
      {(error || issue) && <p role="alert">{error || issue}</p>}
    </div>
  )
}

export function GroupTools({ inbox, run, open, me }) {
  const [users, select] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [approved, approve] = useState(false)
  const contacts = inbox.peers.filter((p) => p.user && p.trusted)
  const room = 'dm:' + [me, ...users].sort().join(',')
  const existing = inbox.peers.find((p) => p.room === room)
  async function create() {
    setBusy(true)
    try {
      const group =
        existing ||
        (await run('directGroup', {
          action: 'create',
          users,
          trusted: approved,
        }))
      open(group.room, group.key)
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="peerTools">
      <p>
        Choose two to seven direct friends. Each friend needs an updated app.
        Invitations arrive when you connect. Everyone chooses whether to join.
      </p>
      <div className="dmChoices">
        {contacts.map(({ user, status }) => {
          const chosen = users.includes(user)
          return (
            <button
              key={user}
              className="dmItem"
              aria-pressed={chosen}
              disabled={busy || (!chosen && users.length >= 7)}
              onClick={() => {
                approve(false)
                select(
                  chosen ? users.filter((u) => u !== user) : [...users, user],
                )
              }}
            >
              <span>
                <strong>{inbox.contacts[user]?.name}</strong>
                <small>
                  {status === 'Connected'
                    ? 'Online'
                    : 'Invite when you reconnect'}
                </small>
              </span>
              {chosen && <Check />}
            </button>
          )
        })}
      </div>
      {contacts.length < 2 && (
        <p>Add at least two direct friends to start a group.</p>
      )}
      <small>
        Everyone can see the invited members and may see each other’s IP
        addresses. Membership is fixed. To change it, start a new group.
      </small>
      {!existing && (
        <label className="trustCheck">
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => approve(e.target.checked)}
          />
          I trust everyone in this group with my IP address.
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary"
        disabled={busy || users.length < 2 || (!existing && !approved)}
        onClick={create}
      >
        <Users />
        {existing && users.length > 1 ? 'Open group DM' : 'Create group DM'}
      </button>
    </div>
  )
}
