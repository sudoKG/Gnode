import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { X, ScanLine } from 'lucide-react'
export function Scan({ back, accept, device, friend, verify }) {
  const video = useRef()
  const [error, failed] = useState('')
  useEffect(() => {
    let stream,
      done = false,
      timer
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    function check() {
      const v = video.current
      if (done || !v) return
      if (v.videoWidth && v.readyState >= 2) {
        const n = Math.min(v.videoWidth, v.videoHeight)
        const size = Math.min(760, n)
        canvas.width = canvas.height = size
        ctx.drawImage(
          v,
          (v.videoWidth - n) / 2,
          (v.videoHeight - n) / 2,
          n,
          n,
          0,
          0,
          size,
          size,
        )
        const code = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, {
          inversionAttempts: 'dontInvert',
        })
        if (
          code?.data.startsWith(
            verify
              ? 'gnode://verify/'
              : friend
                ? 'gnode://friend/'
                : device
                  ? 'gnode://device/'
                  : 'gnode://join/',
          ) &&
          code.data.length < 4096
        ) {
          accept(code.data)
          return
        }
      }
      timer = setTimeout(check, 220)
    }
    const stop = () => {
      done = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
    window.stopScan = () => {
      if (stream) {
        stop()
        back()
      }
    }
    async function run() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
          },
          audio: false,
        })
        if (done) return stop()
        video.current.srcObject = stream
        await video.current.play()
        check()
      } catch {
        stop()
        failed(
          verify
            ? 'Camera unavailable. Go back and paste the verification code.'
            : 'Camera unavailable. Go back and paste the link.',
        )
      }
    }
    run()
    return () => {
      stop()
      delete window.stopScan
    }
  }, [])
  return (
    <main className="scan">
      <div className="bar">
        <ScanLine />
        {verify
          ? 'Verify identity'
          : friend
            ? 'Scan friend QR'
            : device
              ? 'Scan device QR'
              : 'Scan invitation'}
        <span className="grow" />
        <button aria-label="Close scanner" onClick={back}>
          <X />
        </button>
      </div>
      {!error && <video ref={video} playsInline muted />}
      <p>
        {error ||
          (verify
            ? 'Scan the verification code from your profile on their device.'
            : friend
              ? 'Scan a friend code, then confirm before sending your request.'
              : device
                ? 'Center the QR code on your signed-in device.'
                : 'Center the QR code on your desktop. You’ll confirm before joining.')}
      </p>
    </main>
  )
}
