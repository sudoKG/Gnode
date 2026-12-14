import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import './photo.css'

export function NetworkIcon({ photo, name, size = 36 }) {
  return (
    <span
      className="netIcon"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {typeof photo === 'string' &&
      photo.startsWith('data:image/webp;base64,') ? (
        <img src={photo} alt="" />
      ) : (
        name?.trim().slice(0, 2).toUpperCase() || '…'
      )}
    </span>
  )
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
      if (value.startsWith('data:image/webp;base64,') && value.length <= 32000)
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
      change(await preparePhoto(file))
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
        accept="image/png,image/jpeg,image/webp"
        onChange={pick}
      />
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
