// Lazy-loaded by the call UI. The build embeds every model and runtime.
import segmenter from 'gnode-segmenter'
import wasm from '@dannadori/googlemeet-segmentation-tflite-worker-js/resources/tflite.wasm'
import weights from '@mediapipe/selfie_segmentation/selfie_segmentation_landscape.tflite'
import rnnoise from '@sapphi-red/web-noise-suppressor/rnnoise.wasm'

export async function voiceFilter(input, failed) {
  const ctx = new AudioContext({ sampleRate: 48000 })
  let node, dest
  function close() {
    if (node) {
      node.onprocessorerror = null
      node.port.postMessage('destroy')
      node.disconnect()
    }
    dest?.stream.getTracks().forEach((t) => t.stop())
    ctx.close().catch(() => {})
  }
  try {
    await ctx.resume()
    const src = document.querySelector('script[src]').src
    await ctx.audioWorklet.addModule(src)
    node = new AudioWorkletNode(
      ctx,
      '@sapphi-red/web-noise-suppressor/rnnoise',
      {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
        processorOptions: { maxChannels: 1, wasmBinary: rnnoise.buffer },
      },
    )
    dest = ctx.createMediaStreamDestination()
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error('Filter did not start')),
        6000,
      )
      node.onprocessorerror = () => {
        clearTimeout(timeout)
        reject(Error('Voice filter failed'))
      }
      node.port.onmessage = ({ data }) => {
        if (data === 'ready') {
          clearTimeout(timeout)
          node.onprocessorerror = failed
          resolve()
        }
      }
      ctx.createMediaStreamSource(input).connect(node).connect(dest)
    })
    return { stream: dest.stream, close }
  } catch (e) {
    close()
    throw e
  }
}

function surface(w, h, read = false) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el.getContext('2d', { willReadFrequently: read })
}
function cover(ctx, img, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  ctx.drawImage(
    img,
    (w - img.width * scale) / 2,
    (h - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  )
}

export function cameraEffect(raw, mode, image, failed) {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = raw
  let worker,
    output,
    timer,
    timeout,
    closed = false,
    live = false,
    reject
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    clearTimeout(timeout)
    worker?.terminate()
    video.srcObject = null
    output?.getTracks().forEach((t) => t.stop())
    reject?.(Error('Camera effect stopped'))
  }
  function fail() {
    if (closed) return
    close()
    if (live) failed()
  }
  async function start() {
    await video.play()
    if (closed) return
    const scale = Math.min(
      1,
      1280 / Math.max(video.videoWidth, video.videoHeight),
    )
    const w = Math.round(video.videoWidth * scale),
      h = Math.round(video.videoHeight * scale)
    const frame = surface(w, h),
      small = surface(256, 144, true),
      mask = surface(256, 144),
      canvas = surface(w, h)
    if (!('filter' in canvas) && mode === 'blur')
      throw Error('Blur unavailable')
    const url = URL.createObjectURL(
      new Blob([segmenter], { type: 'text/javascript' }),
    )
    try {
      worker = new Worker(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    return new Promise((resolve, no) => {
      reject = no
      function next() {
        if (closed) return
        try {
          frame.drawImage(video, 0, 0, w, h)
          small.drawImage(frame.canvas, 0, 0, 256, 144)
          const pixels = small.getImageData(0, 0, 256, 144).data
          worker.postMessage(pixels, [pixels.buffer])
        } catch {
          fail()
        }
      }
      worker.onerror = fail
      worker.onmessage = ({ data }) => {
        if (closed) return
        if (data === 'failed') return fail()
        if (data === 'ready') return next()
        try {
          mask.putImageData(new ImageData(data, 256, 144), 0, 0)
          canvas.clearRect(0, 0, w, h)
          canvas.filter = 'blur(2px)'
          canvas.drawImage(mask.canvas, 0, 0, w, h)
          canvas.filter = 'none'
          canvas.globalCompositeOperation = 'source-in'
          canvas.drawImage(frame.canvas, 0, 0)
          canvas.globalCompositeOperation = 'destination-over'
          if (mode === 'blur') {
            canvas.filter = 'blur(18px)'
            canvas.drawImage(frame.canvas, -32, -32, w + 64, h + 64)
            canvas.filter = 'none'
          } else if (mode === 'photo') cover(canvas, image, w, h)
          else {
            const wash = canvas.createLinearGradient(0, 0, w, h)
            wash.addColorStop(0, '#13768a')
            wash.addColorStop(0.55, '#14273d')
            wash.addColorStop(1, '#614593')
            canvas.fillStyle = wash
            canvas.fillRect(0, 0, w, h)
          }
          canvas.globalCompositeOperation = 'source-over'
          if (!live) {
            output = canvas.canvas.captureStream(24)
            live = true
            clearTimeout(timeout)
            reject = null
            resolve(output)
          }
          timer = setTimeout(next, 33)
        } catch {
          fail()
        }
      }
      worker.postMessage({ wasm, weights })
    })
  }
  timeout = setTimeout(fail, 12000)
  return {
    close,
    ready: start().catch((e) => {
      close()
      throw e
    }),
  }
}
