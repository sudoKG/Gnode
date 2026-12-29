import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import './photo.css'

export function profileImage(user) {
  const value = user?.flair?.avatar || user?.avatar
  return typeof value === 'string' &&
    value.length < 36000 &&
    /^data:image\/(webp|gif|png|jpeg);base64,/.test(value)
    ? value
    : ''
}
export function NetworkIcon({ photo, name, size = 36 }) {
  return (
    <span
      className="netIcon"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {typeof photo === 'string' &&
      /^data:image\/(webp|gif|png|jpeg);base64,/.test(photo) ? (
        <img src={photo} alt="" />
      ) : (
        name?.trim().slice(0, 2).toUpperCase() || '…'
      )}
    </span>
  )
}

export async function gifAvatar(file) {
  if (file.size > 17900) throw Error('Animated GIFs must be under 17 KiB.')
  const header = new DataView(await file.slice(0, 10).arrayBuffer())
  if (
    header.byteLength !== 10 ||
    header.getUint16(6, true) > 512 ||
    header.getUint16(8, true) > 512 ||
    header.getUint32(0) !== 0x47494638
  )
    throw Error('Use a GIF up to 512 × 512.')
  return new Promise((ok, bad) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result)
    reader.onerror = () => bad(Error('Cannot read GIF'))
    reader.readAsDataURL(file)
  })
}
async function preparePhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw Error('Choose a picture under 20 MB.')
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('Choose a PNG, JPG or WebP picture.')
  const image = await createImageBitmap(file)
  try {
    const side = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 160
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      160,
      160,
    )
    for (const quality of [0.88, 0.75, 0.57, 0.35]) {
      const value = canvas.toDataURL('image/webp', quality)
      if (value.startsWith('data:image/webp;base64,') && value.length <= 24000)
        return value
    }
    throw Error('Try a smaller or simpler picture.')
  } finally {
    image.close()
  }
}
export function PhotoPicker({
  name,
  photo,
  change,
  personal = false,
  busy,
  onBusy,
  disabled = false,
}) {
  const input = useRef()
  const [error, setError] = useState('')
  const label = personal ? 'Profile photo' : 'Network photo'
  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    onBusy(true)
    try {
      change(
        personal && file.type === 'image/gif'
          ? await gifAvatar(file)
          : await preparePhoto(file),
      )
    } catch (e) {
      setError(
        e.name === 'Error'
          ? e.message
          : 'Cannot read this picture. Try another file.',
      )
    } finally {
      onBusy(false)
    }
  }
  return (
    <div className={'photoPicker' + (personal ? ' personalPhoto' : '')}>
      <button
        type="button"
        className="photoPick"
        disabled={busy || disabled}
        onClick={() => input.current.click()}
      >
        <div className="photoFrame">
          <NetworkIcon photo={photo} name={name} size={68} />
          <Camera aria-hidden="true" />
        </div>
        <div>
          <strong>{label}</strong>
          <small>
            {busy ? 'Preparing…' : photo ? 'Change photo' : 'Choose photo'}
          </small>
        </div>
      </button>
      {photo && (
        <button
          type="button"
          className="photoRemove"
          disabled={busy || disabled}
          onClick={() => {
            setError('')
            change('')
          }}
        >
          Remove
        </button>
      )}
      <input
        type="file"
        aria-label={label}
        hidden
        ref={input}
        accept={
          personal
            ? 'image/png,image/jpeg,image/webp,image/gif'
            : 'image/png,image/jpeg,image/webp'
        }
        onChange={pick}
      />
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
