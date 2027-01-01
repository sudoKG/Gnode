import { Resilience } from '../ui/resilience'
import { useState } from 'react'
import {
  Server,
  Users,
  Globe,
  Check,
  Radio,
  ShieldCheck,
  HardDrive,
} from 'lucide-react'
import { api, safe, Modal, Avatar, notice, Toggle, Input } from './shared'
import './hosting.css'
import { MeshPanel, MeshPolicy } from './mesh'
export function Hosting({ net, me, ask, prefs, close }) {
  const m = net.meta,
    p = m?.sharing,
    pool = net.pool || {}
  const [mode, setMode] = useState(p?.mode || 'owner'),
    [allowed, setAllowed] = useState(p?.allowed || []),
    [busy, setBusy] = useState(false)
  const [offlineJoins, setOfflineJoins] = useState(p?.offlineJoins !== false)
  const [publicJoins, setPublicJoins] = useState(p?.publicJoins !== false)
  const [inviteJoins, setInviteJoins] = useState(p?.inviteJoins !== false)
  const [delegation, setDelegation] = useState(!!p?.mesh?.delegation)
  const [mesh, setMesh] = useState(p?.mesh?.copies || false)
  const [confirm, setConfirm] = useState(false)
  const [internet, setInternet] = useState(!!net.publicDht)
  const [bridge, setBridge] = useState(net.bridge || '')
  const owner = m.owner === me,
    connected = net.status === 'Connected',
    primary = connected && !m.standby
  const members = Object.entries(m.members).filter(([id]) => id !== m.owner)
  const eligible =
    p &&
    (p.mode === 'community' || (p.mode === 'trusted' && p.allowed.includes(me)))
  const host = m.standby,
    activeName =
      host === me
        ? 'This device'
        : host
          ? m.members[host]?.name
          : net.local
            ? 'This device'
            : p?.dedicated
              ? 'Dedicated host'
              : 'Primary computer'
  const choices = [
    [
      'owner',
      p?.dedicated ? 'Dedicated host only' : 'Owner only',
      p?.dedicated
        ? 'Only the standalone host serves this Network.'
        : 'Chat waits for the primary computer to return.',
      Server,
    ],
    [
      'trusted',
      'Trusted members',
      'Only members you select can volunteer.',
      ShieldCheck,
    ],
    [
      'community',
      'Community hosting',
      'Any member can choose to host a copy.',
      Globe,
    ],
  ]
  const run = (fn) =>
    safe(async () => {
      setBusy(true)
      try {
        await fn()
      } finally {
        setBusy(false)
      }
    })
  const volunteer = run(async () => {
    await api('volunteer', { key: net.key, on: !pool.enabled })
    setConfirm(false)
    notice(pool.enabled ? 'Sharing stopped' : 'Hosting enabled')
  })
  const save = run(async () => {
    await ask('hosting', {
      offlineJoins,
      ...(p.meshSupported && {
        mesh: mode === 'owner' ? false : mesh,
        delegation,
      }),
      publicJoins,
      inviteJoins,
      mode,
      allowed: mode === 'trusted' ? allowed.filter((u) => m.members[u]) : [],
    })
    notice('Hosting settings saved')
  })
  const dirty =
    offlineJoins !== (p?.offlineJoins !== false) ||
    publicJoins !== (p?.publicJoins !== false) ||
    inviteJoins !== (p?.inviteJoins !== false) ||
    (mode !== 'owner' && mesh && delegation !== !!p?.mesh?.delegation) ||
    (mode !== 'owner' && mesh !== (p?.mesh?.copies || false)) ||
    mode !== p?.mode ||
    (mode === 'trusted' &&
      JSON.stringify(allowed) !== JSON.stringify(p?.allowed))
  return (
    <Modal title="Network hosting" close={close} wide>
      <div className="stack hosting">
        <section className="host-summary">
          <div className="line">
            <div className="host-glyph">
              <Radio size={21} />
            </div>
            <div className="grow">
              <strong>{connected ? activeName : 'Waiting for a host'}</strong>
              <p>
                {connected
                  ? host
                    ? 'Member host · Primary unavailable'
                    : p?.dedicated
                      ? 'Dedicated primary'
                      : 'Primary host'
                  : 'Messages will queue on this device.'}
              </p>
            </div>
          </div>
        </section>
        <Resilience sharing={p} connected={connected} standby={host} />
        <MeshPanel
          pool={pool}
          sharing={p}
          owner={owner}
          online={primary}
          name={(u) => m.members[u]?.name || 'Member'}
          administer={(meshAction) =>
            api('insights', { key: net.key, args: { meshAction } })
          }
          save={(mesh) => api('insights', { key: net.key, args: { mesh } })}
        />
        {net.local && prefs.mode === 'standard' && (
          <section className="stack">
            <Toggle checked={internet} onChange={setInternet}>
              Internet invites
            </Toggle>
            <p>
              Connect across networks. Discovery peers see your IP. Send fresh
              links after changes, including to existing volunteer hosts.
            </p>
            {internet && (
              <Input
                label="Optional gnode relay"
                value={bridge}
                onChange={setBridge}
                placeholder="relay.example.org:45821"
                maxLength={260}
              />
            )}
            {net.publicDht && (
              <p>
                {net.announced
                  ? 'Internet discovery active'
                  : net.discoveryError
                    ? 'Discovery unavailable · retrying'
                    : 'Starting discovery…'}{' '}
                {net.bridge &&
                  (net.relayReady ? '· Relay ready' : '· Relay pending')}
              </p>
            )}
            {(internet !== !!net.publicDht ||
              (internet && bridge !== (net.bridge || ''))) && (
              <button
                disabled={busy}
                className="secondary"
                onClick={run(async () => {
                  await api('reach', { key: net.key, on: internet, bridge })
                  setBridge(internet ? bridge.trim() : '')
                  notice('Access saved. Generate a new invite.')
                })}
              >
                Save Internet access
              </button>
            )}
          </section>
        )}
        {!net.local && connected && (
          <p>
            Connection · {net.via}
            {pool.announced ? ' · Hosting via HyperDHT' : ''}
            {pool.relayReady ? ' · Relay ready' : ''}
          </p>
        )}
        {host && (
          <p>
            {m.provisional
              ? 'You joined through a volunteer. Membership is pending confirmation by the primary host.'
              : 'Chat and calls are available. Administration resumes when the primary returns.'}
          </p>
        )}
        {!p ? (
          <p>The primary needs an update to support member hosting.</p>
        ) : p.paired ? (
          <p>
            This dedicated Network uses a separately configured secondary host.
          </p>
        ) : (
          <>
            {owner && primary ? (
              <section className="stack">
                <div className="eyebrow">Who can keep this Network online?</div>
                <div className="choices">
                  {choices.map(([key, label, description, Icon]) => (
                    <button
                      key={key}
                      aria-pressed={mode === key}
                      className="line"
                      onClick={() => setMode(key)}
                    >
                      <Icon size={18} />
                      <div className="grow">
                        <strong>{label}</strong>
                        <p>{description}</p>
                      </div>
                      {mode === key && <Check size={18} />}
                    </button>
                  ))}
                </div>
                {mode === 'trusted' && (
                  <div className="host-people">
                    {members.length ? (
                      members.map(([id, p]) => (
                        <label className="line" key={id}>
                          <Avatar user={p} size={30} />
                          <div className="grow">
                            {p.name}
                            <p>{id.slice(0, 14)}…</p>
                          </div>
                          <input
                            type="checkbox"
                            aria-label={'Trust ' + p.name}
                            checked={allowed.includes(id)}
                            onChange={() =>
                              setAllowed((a) =>
                                a.includes(id)
                                  ? a.filter((u) => u !== id)
                                  : [...a, id],
                              )
                            }
                          />
                        </label>
                      ))
                    ) : (
                      <p>Invite members to choose who can host.</p>
                    )}
                  </div>
                )}
                {mode !== 'owner' && (
                  <>
                    {p.meshSupported && (
                      <MeshPolicy
                        copies={mesh}
                        delegation={delegation}
                        delegate={setDelegation}
                        change={setMesh}
                        disabled={busy}
                      />
                    )}
                    {p.admissionSupported && (
                      <>
                        <h3>When the primary is offline</h3>
                        <Toggle
                          checked={offlineJoins}
                          onChange={setOfflineJoins}
                        >
                          Allow member hosts to accept new members
                        </Toggle>
                        {offlineJoins && (
                          <>
                            <Toggle
                              checked={publicJoins}
                              onChange={setPublicJoins}
                            >
                              Allow directory joins when listed publicly
                            </Toggle>
                            <Toggle
                              checked={inviteJoins}
                              onChange={setInviteJoins}
                            >
                              Accept reusable invites
                            </Toggle>
                            <p>
                              New memberships are provisional. Limited-use
                              invites always need the primary.
                            </p>
                          </>
                        )}
                      </>
                    )}
                    <p>
                      Members must opt in on their own devices. Hosts see
                      routing metadata and store encrypted traffic. Their roles
                      stay the same. Offline copies may retain their last access
                      rules for up to seven days. Changes to bans and invites
                      take effect on each host when it syncs.
                    </p>
                  </>
                )}
                <button
                  className="primary"
                  disabled={!dirty || busy}
                  onClick={save}
                >
                  Save hosting settings
                </button>
              </section>
            ) : (
              !owner && (
                <>
                  <div className="eyebrow">
                    <Users size={15} />
                    {choices.find((x) => x[0] === p.mode)?.[1]}
                  </div>
                  {pool.enabled ? (
                    <div className="stack">
                      <div className="line">
                        <HardDrive />
                        <div className="grow">
                          <strong>
                            {pool.syncing
                              ? 'Synchronizing…'
                              : pool.ready
                                ? host === me
                                  ? 'Hosting now'
                                  : 'Ready to host'
                                : 'Sharing paused'}
                          </strong>
                          <p>
                            {pool.port ? 'TCP ' + pool.port + ' · ' : ''}
                            {pool.expires
                              ? 'Authorization expires ' +
                                new Date(pool.expires).toLocaleString()
                              : 'Waiting for synchronization'}
                          </p>
                        </div>
                      </div>
                      {host === me && (
                        <p>
                          Stopping may disconnect members if no other host is
                          reachable.
                        </p>
                      )}
                      <button
                        className="danger"
                        onClick={volunteer}
                        disabled={busy}
                      >
                        Stop sharing
                      </button>
                    </div>
                  ) : net.local ? (
                    <p>This computer already runs the primary.</p>
                  ) : !eligible ? (
                    <p>The owner has not enabled hosting for your identity.</p>
                  ) : prefs.mode !== 'standard' ? (
                    <p>
                      Hosting requires Standard mode. Direct connections are
                      disabled in your current privacy mode.
                    </p>
                  ) : !primary ? (
                    <p>Connect to the primary to start hosting.</p>
                  ) : (
                    <>
                      <p>
                        Keep chat available when the primary goes offline. Your
                        computer will store an encrypted copy, use disk space
                        and bandwidth, and share its network address with
                        members. Keep gnode running in the tray.
                      </p>
                      {confirm ? (
                        <>
                          <p>
                            Other members can connect directly to this device.
                            This applies whenever you run gnode in Standard mode
                            until you stop sharing.
                          </p>
                          {net.publicDht && (
                            <p>
                              Returning web members can connect during outages
                              if both hosts allow web access. Adjust this under
                              Settings → Connections. Active web hosts share
                              their IP and host ID with gnode.chat.
                            </p>
                          )}
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={volunteer}
                          >
                            {busy ? 'Synchronizing…' : 'Enable hosting'}
                          </button>
                        </>
                      ) : (
                        <button
                          className="primary"
                          onClick={() => setConfirm(true)}
                        >
                          <Server />
                          Host on this device
                        </button>
                      )}
                    </>
                  )}
                </>
              )
            )}
            {pool.problem && <p role="alert">{pool.problem}</p>}
            {p.hosts.length > 0 && (
              <section>
                <div className="eyebrow">
                  Member hosts · in connection order
                </div>
                {p.hosts.map(({ user, key }, i) => (
                  <div key={key} className="line host-row">
                    <span>{i + 1}</span>
                    <Avatar user={m.members[user]} size={30} />
                    <strong className="grow">
                      {m.members[user]?.name}
                      {user === me ? ' (you)' : ''}
                    </strong>
                    <p>
                      {!connected
                        ? 'Unknown'
                        : host === user
                          ? 'Active'
                          : host
                            ? 'Registered'
                            : p.ready?.includes(user)
                              ? 'Ready'
                              : 'Offline'}
                    </p>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
