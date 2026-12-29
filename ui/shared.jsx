import { useEffect, useRef, useState } from 'react'
import {
  X,
  Camera,
  ArrowRight,
  KeyRound,
  Fingerprint,
  Compass,
  Plus,
  Link2,
  ShieldCheck,
  Network,
  Copy,
} from 'lucide-react'
import { profileImage } from './photo'
export const api = async (op, data) => {
  try {
    return await window.gnode.call(op, data)
  } catch (e) {
    throw Error(e.message.split('Error: ').at(-1))
  }
}
export const on = window.gnode?.on
export function notice(message) {
  window.dispatchEvent(new CustomEvent('notice', { detail: message }))
}
export const safe =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args)
    } catch (e) {
      notice(e.message)
    }
  }
export function Icon({ icon: Icon, label, active, ...props }) {
  return (
    <button
      type="button"
      className={'icon ' + (active ? 'active' : '')}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon size={19} />
    </button>
  )
}
export function CopyButton({ text, label = 'Copy', showLabel, onCopied }) {
  const copy = safe(async () => {
    await api('copy', { text })
    onCopied?.()
    notice('Copied to clipboard')
  })
  return showLabel ? (
    <button className="link" onClick={copy}>
      <Copy size={16} />
      {label}
    </button>
  ) : (
    <Icon icon={Copy} label={label} onClick={copy} />
  )
}
export function Avatar({ user = {}, size = 36 }) {
  const name = user?.name || '?'
  const photo = profileImage(user)
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.37,
        '--h': (name.charCodeAt(0) * 57 + 34) % 360,
      }}
    >
      {photo ? <img src={photo} alt="" /> : name[0].toUpperCase()}
      {user.presence && <i className={'presence ' + user.presence} />}
    </span>
  )
}
export function Modal({ title, close, children, wide = false }) {
  const ref = useRef()
  const [note, setNote] = useState('')
  useEffect(() => {
    let timer
    const display = (e) => {
      setNote(e.detail)
      clearTimeout(timer)
      timer = setTimeout(() => setNote(''), 4000)
    }
    window.addEventListener('notice', display)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('notice', display)
    }
  }, [])
  useEffect(() => {
    ref.current.showModal()
    return () => ref.current?.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      className={wide === 'network' ? 'networkModal' : wide ? 'wide' : ''}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <div className="line between">
          <h2>{title}</h2>
          <Icon label="Close" icon={X} onClick={close} />
        </div>
        {children}
        {note && (
          <div className="toast" role="status">
            {note}
          </div>
        )}
      </div>
    </dialog>
  )
}
export function Toggle({ checked, onChange, children }) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  )
}
export function Input({ label, value, onChange, ...props }) {
  return (
    <label>
      {label}
      <input
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </label>
  )
}
export function Select({ label, value, onChange, choices }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([k, v]) => (
          <option value={k} key={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
import { gifAvatar } from './photo'
export function AvatarInput({ value, change }) {
  const input = useRef()
  return (
    <div className="line">
      <button
        className="upload"
        type="button"
        title="Choose profile picture"
        onClick={() => input.current.click()}
      >
        <Avatar size={66} user={value} />
        <Camera size={23} />
      </button>
      <div>
        <strong>Profile picture</strong>
        <p>PNG, JPG, WebP or animated GIF up to 17 KiB</p>
      </div>
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={safe(async (e) => {
          const f = e.target.files[0]
          if (!f) return
          if (f.type === 'image/gif')
            return change({ ...value, avatar: await gifAvatar(f) })
          const bitmap = await createImageBitmap(f)
          const c = document.createElement('canvas')
          c.width = c.height = 144
          const w = Math.min(bitmap.width, bitmap.height)
          c.getContext('2d').drawImage(
            bitmap,
            (bitmap.width - w) / 2,
            (bitmap.height - w) / 2,
            w,
            w,
            0,
            0,
            144,
            144,
          )
          bitmap.close()
          change({ ...value, avatar: c.toDataURL('image/jpeg', 0.77) })
        })}
      />
    </div>
  )
}
function Orbit() {
  const ref = useRef()
  useEffect(() => {
    const c = ref.current,
      g = c.getContext('2d')
    let seed = 271
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    g.scale(2, 2)
    g.translate(360, 275)
    function dot(x, y, r, color) {
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fillStyle = color
      g.fill()
    }
    function halo(x, y, r, color) {
      const fill = g.createRadialGradient(x, y, 0, x, y, r)
      fill.addColorStop(0, color)
      fill.addColorStop(1, '#008cff00')
      dot(x, y, r, fill)
    }
    halo(0, 0, 285, '#007aff50')
    for (let i = 0; i < 620; i++)
      dot(rand() * 720 - 360, rand() * 550 - 275, rand() * 1.25, '#93dbff55')
    for (const [r, angle, opacity] of [
      [255, -0.47, 0.6],
      [300, -0.47, 0.23],
      [212, 0.72, 0.25],
      [233, -1.03, 0.27],
    ]) {
      g.beginPath()
      g.ellipse(0, 0, r, r * 0.37, angle, 0, Math.PI * 2)
      g.lineWidth = 0.8
      g.strokeStyle = 'rgba(81,199,255,' + opacity + ')'
      g.stroke()
      for (let a = 0; a < 6; a++) {
        const t = rand() * 6.28,
          x = r * Math.cos(t),
          y = r * 0.37 * Math.sin(t)
        const px = x * Math.cos(angle) - y * Math.sin(angle),
          py = x * Math.sin(angle) + y * Math.cos(angle)
        halo(px, py, 15, '#26aaffaa')
        dot(px, py, 2.3, '#9deaff')
      }
    }
    const pts = []
    for (let j = 0; j < 82; j++) {
      const lat = (j / 82 - 0.5) * Math.PI,
        n = Math.floor(Math.cos(lat) * 154)
      for (let k = 0; k < n; k++) {
        const a = (k * 2 * Math.PI) / n,
          x = Math.cos(lat) * Math.sin(a),
          y = Math.sin(lat),
          z = Math.cos(lat) * Math.cos(a)
        const X = 166 * x,
          Y = 166 * (y * 0.91 - z * 0.415),
          Z = z * 0.91 + y * 0.415
        const px = X * 0.93 + Y * 0.367,
          py = Y * 0.93 - X * 0.367
        const light =
          (Math.sin(x * 7 + y * 4) +
            Math.cos(z * 8 + x * 3) +
            Math.sin(y * 8 + z * 5)) *
            0.14 +
          0.56
        dot(
          px,
          py,
          Z < 0 ? 0.72 : 0.85 + light * 0.85,
          'rgba(68,' +
            (150 + Math.floor(light * 88)) +
            ',255,' +
            (Z < 0 ? 0.16 : light * 0.91) +
            ')',
        )
        if (Z > 0 && rand() < 0.013) pts.push([px, py])
      }
    }
    for (const [i, [x, y]] of pts.entries()) {
      for (const [a, b] of pts.slice(i + 1))
        if (Math.hypot(x - a, y - b) < 92) {
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(a, b)
          g.strokeStyle = '#50caff70'
          g.stroke()
        }
      halo(x, y, 21, '#21beff')
      dot(x, y, rand() * 3 + 1, '#e1ffff')
    }
  }, [])
  return <canvas ref={ref} width="1440" height="1100" aria-hidden="true" />
}
export function Welcome({ profile, create, open, add, settings }) {
  const [p, set] = useState({ name: '' })
  const [community, setCommunity] = useState(true)
  return (
    <main className="intro">
      <div className="art">
        <div className="brand">
          <img src="mark.svg" alt="" />
          gnode
        </div>
        <Orbit />
        <div className="slogan">
          <h1>
            Your people.
            <br />
            <em>Your network.</em>
          </h1>
          <p>Private chat, voice and video. Hosted by you.</p>
        </div>
      </div>
      <section className="formArea">
        {profile ? (
          <div className="stack">
            <Avatar user={profile} size={64} />
            <h1>Welcome, {profile.name}.</h1>
            <p>
              Save an encrypted backup for recovery or link another device to
              use this account there.
            </p>
            {!window.gnode.member && (
              <button className="primary" onClick={() => add('create')}>
                <Plus />
                Create Network
                <ArrowRight />
              </button>
            )}
            <button
              className={window.gnode.member ? 'primary' : 'secondary'}
              onClick={() => add('join')}
            >
              <Link2 />
              Join with an invite
            </button>
            {!window.gnode.web && (
              <button className="secondary" onClick={() => open('friendCode')}>
                Add friend
              </button>
            )}
            <button className="secondary" onClick={() => open('directory')}>
              <Compass />
              Discover public Networks
            </button>
            <button className="link" onClick={() => open('recovery')}>
              <KeyRound />
              Account & recovery
            </button>
            {!window.gnode.member && (
              <>
                <button className="link" onClick={() => open('devices')}>
                  <Link2 />
                  Linked devices
                </button>
                <button className="link" onClick={settings}>
                  <Network />
                  Connection settings
                </button>
              </>
            )}
          </div>
        ) : (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              create({ ...p, community })
            }}
          >
            <div className="eyebrow">
              <Fingerprint size={16} />
              Local identity
            </div>
            <div>
              <h1>Create your identity</h1>
              <p>Choose how you’ll appear to members of your Networks.</p>
            </div>
            <AvatarInput value={{ ...p, name: p.name || 'G' }} change={set} />
            <Input
              label="Display name"
              required
              maxLength={32}
              autoFocus
              placeholder="What should we call you?"
              value={p.name}
              onChange={(name) => set({ ...p, name })}
            />
            <Toggle checked={community} onChange={setCommunity}>
              Join Gnode Community over the Internet. Members see your profile.
              You can leave anytime.
            </Toggle>
            <button className="primary" disabled={!p.name.trim()}>
              Create identity <ArrowRight />
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => open('devices')}
            >
              Use an existing account
            </button>
            {!window.gnode.web && (
              <button
                type="button"
                className="secondary"
                onClick={() => open('recovery')}
              >
                <KeyRound /> Recover account
              </button>
            )}
            <div className="privacy">
              <ShieldCheck size={20} />
              <p>
                Your keys are stored on this device. No email or central account
                needed.
              </p>
            </div>
            <div className="divider" />
            <button
              className="link"
              type="button"
              onClick={() => open('restore')}
            >
              <KeyRound />
              Restore from a backup
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
