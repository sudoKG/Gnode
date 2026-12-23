import { useState, useEffect } from 'react'
import {
  ScanLine,
  MonitorSmartphone,
  ArrowRight,
  Copy,
  Check,
  KeyRound,
} from 'lucide-react'
import QRCode from 'qrcode'
import './devices.css'

export function Devices({ s, run, copy, Scanner, close, calling }) {
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState(s.me ? 'home' : 'receive')
  const [internet, setInternet] = useState(false)
  const [allow, setAllow] = useState(false)
  const [text, setText] = useState('')
  const [code, setCode] = useState('')
  const [qr, setQr] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [target, setTarget] = useState()
  const { stage, link, message, ...details } = s.linking
  useEffect(
    () => () => {
      run({ action: 'cancel' }).catch(() => {})
    },
    [],
  )
  useEffect(() => {
    let alive = true
    setQr('')
    if (link)
      QRCode.toDataURL(link, { width: 420, margin: 3 })
        .then((x) => {
          if (alive) setQr(x)
        })
        .catch(() => {})
    return () => {
      alive = false
    }
  }, [link])
  async function act(action, params = {}) {
    if (busy && action !== 'cancel') return
    setError('')
    setBusy(true)
    try {
      await run({ action, ...params })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  function reset() {
    setCode('')
    setText('')
    setCopied(false)
    setAllow(false)
    setMode(s.me ? 'home' : 'receive')
    act('cancel')
  }
  const toggle = (
    <label className="linkToggle">
      <input
        type="checkbox"
        checked={internet}
        onChange={(e) => setInternet(e.target.checked)}
      />
      {mode === 'webFile'
        ? 'Reconnect over the Internet via HyperDHT'
        : 'Allow Internet pairing via HyperDHT'}
    </label>
  )
  const warning = (
    <p className="deviceCaution">
      Only link devices you control. A linked device gets your private identity
      key and full account access. You can’t sign it out remotely.
    </p>
  )
  const switching = (
    <p className="deviceCaution">
      Switching pauses this device’s current hosting. Your previous account and
      its local history stay here. Switch back in Settings → Linked devices.
    </p>
  )
  const home = stage === 'idle' && mode === 'home'
  const receive = (link) => {
    setMode('receive')
    setText(link)
    setAllow(internet)
    act('receive', { link, internet })
  }
  if (calling)
    return <p>Disconnect your call before linking or switching accounts.</p>
  if (mode === 'scan' && Scanner)
    return <Scanner device back={() => setMode('receive')} accept={receive} />
  return (
    <div className="deviceFlow">
      {mode === 'webFile' && (
        <>
          <h3>Import web account</h3>
          {switching}
          <p>
            Use the file from Link desktop in Gnode Web. Enter the password you
            chose in the browser.
          </p>
          <label>
            Web account password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {toggle}
          <button
            disabled={busy || password.length < 10}
            className="primary"
            onClick={() => act('importWeb', { password, internet })}
          >
            Choose file and switch
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setPassword('')
              reset()
            }}
          >
            Cancel
          </button>
        </>
      )}
      {home && (
        <>
          <div className="deviceIdentity">
            <MonitorSmartphone />
            <div>
              <strong>{s.profile.name}</strong>
              <small>Active on this device · {s.me.slice(0, 8)}</small>
            </div>
          </div>
          <p>
            Use one account on your phone and computer at the same time. Other
            members see you once.
          </p>
          <button className="primary" onClick={() => setMode('offer')}>
            Link another device <ArrowRight />
          </button>
          <button className="secondary" onClick={() => setMode('receive')}>
            Use an existing account
          </button>
          {!Scanner && !window.gnode?.web && (
            <button
              className="secondary"
              onClick={() => {
                setInternet(true)
                setMode('webFile')
              }}
            >
              Import web account
            </button>
          )}
          {s.accounts.length > 1 && (
            <>
              <h3>Switch accounts</h3>
              {s.accounts
                .filter((x) => x.key !== s.me)
                .map((x) => (
                  <button
                    className="deviceIdentity"
                    key={x.key}
                    onClick={() => {
                      setTarget(x)
                      setMode('switch')
                    }}
                  >
                    <KeyRound />
                    <div>
                      <strong>{x.name}</strong>
                      <small>{x.key.slice(0, 12)}</small>
                    </div>
                    <ArrowRight />
                  </button>
                ))}
            </>
          )}
        </>
      )}
      {stage === 'idle' && mode === 'switch' && (
        <>
          <h3>Switch to {target.name}?</h3>
          {switching}
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('switch', { key: target.key })}
          >
            Switch account
          </button>
        </>
      )}
      {stage === 'idle' && mode === 'offer' && (
        <>
          <h3>Link a device to {s.profile.name}</h3>
          <p>
            On your other device choose <b>Use an existing account</b>. Scan the
            QR code or paste the link. Keep both apps open.
          </p>
          {warning}
          {toggle}
          <small>
            Use the same Wi-Fi for local pairing. For separate networks, enable
            Internet pairing on both devices. Peers may see your IP address.
          </small>
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('offer', { internet })}
          >
            Create device link
          </button>
        </>
      )}
      {stage === 'idle' && mode === 'receive' && (
        <>
          <h3>Use an existing account</h3>
          <p>
            On the signed-in device, open{' '}
            <b>Settings → Linked devices → Link another device</b> and create a
            device link.
          </p>
          {toggle}
          {Scanner && (
            <button className="primary" onClick={() => setMode('scan')}>
              <ScanLine /> Scan device QR
            </button>
          )}
          <textarea
            aria-label="Device link"
            rows={3}
            placeholder="Paste a device link"
            value={text}
            maxLength={2048}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            className={Scanner ? 'secondary' : 'primary'}
            disabled={busy || !text.trim()}
            onClick={() => receive(text)}
          >
            Connect devices
          </button>
        </>
      )}
      {stage === 'connecting' && (
        <p role="status">Setting up a private connection…</p>
      )}
      {stage === 'offer' && (
        <>
          <h3>Scan on your other device</h3>
          {qr && (
            <img className="deviceQr" src={qr} alt="Device linking QR code" />
          )}
          <p>Keep this link private. It expires in three minutes.</p>
          <input
            readOnly
            aria-label="Device link"
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="secondary"
            onClick={async () => {
              try {
                await copy(link)
                setCopied(true)
              } catch {
                setError('Could not copy link')
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? 'Link copied' : 'Copy device link'}
          </button>
        </>
      )}
      {stage === 'verify' && (
        <>
          <h3>Confirm your other device</h3>
          <p>
            Enter the eight digits shown on your other device. Never enter a
            code someone sent you.
          </p>
          <input
            className="deviceDigits"
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            aria-label="Confirmation code"
            placeholder="00000000"
            maxLength={8}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          {warning}
          <button
            className="primary"
            disabled={busy || code.length !== 8}
            onClick={() => act('approve', { code })}
          >
            Approve device
          </button>
        </>
      )}
      {stage === 'code' && (
        <>
          <h3>Confirm on your signed-in device</h3>
          <output className="deviceDigits">{details.code}</output>
          <p>
            Enter this code on your other device to approve the link. Don’t
            share it with anyone.
          </p>
        </>
      )}
      {stage === 'review' && (
        <>
          <h3>Sign in as {details.name}?</h3>
          <small>{details.key}</small>
          <p>
            {details.count} {details.count === 1 ? 'Network' : 'Networks'} ·
            History loads from reachable hosts. Primary hosting stays on the
            original device.
          </p>
          {details.online && (
            <label className="linkToggle">
              <input
                type="checkbox"
                checked={allow}
                onChange={(e) => setAllow(e.target.checked)}
              />
              Allow Internet discovery for these Networks
            </label>
          )}
          {s.me &&
            (details.key === s.me ? (
              <p>Refresh your Network list on this device.</p>
            ) : (
              switching
            ))}
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('accept', { internet: allow })}
          >
            Sign in
          </button>
        </>
      )}
      {stage === 'sending' && <p role="status">Sending account details…</p>}
      {stage === 'done' && (
        <>
          <h3>Account sent</h3>
          <p>
            Finish signing in on your other device. You can keep using Gnode
            here. Link again to add Networks you join later.
          </p>
          <button className="primary" onClick={close}>
            Done
          </button>
        </>
      )}
      {stage === 'error' && <p role="alert">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!home && stage !== 'done' && (
        <button
          className="link"
          onClick={stage === 'idle' && !s.me ? close : reset}
        >
          {stage === 'error' ? 'Try again' : 'Cancel'}
        </button>
      )}
    </div>
  )
}
