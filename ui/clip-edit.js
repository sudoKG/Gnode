// Decode locally at 24 kHz. Only the selected, size-bounded clip is shared.
export async function decodeClip(file) {
  const context = new OfflineAudioContext(1, 1, 24000)
  const sound = await context.decodeAudioData(await file.arrayBuffer())
  if (!sound.duration || sound.duration > 60)
    throw Error('Choose up to 60 seconds of audio.')
  const data = new Float32Array(sound.length)
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const channel = sound.getChannelData(c)
    for (let i = 0; i < data.length; i++)
      data[i] += channel[i] / sound.numberOfChannels
  }
  const peaks = Array.from({ length: 80 }, (_, i) => {
    let peak = 0
    for (
      let j = Math.floor((i * data.length) / 80);
      j < ((i + 1) * data.length) / 80;
      j++
    )
      peak = Math.max(peak, Math.abs(data[j]))
    return peak
  })
  const max = Math.max(0.001, ...peaks)
  return { data, seconds: sound.duration, peaks: peaks.map((x) => x / max) }
}

export function encodeClip(data, start, end, gain) {
  const first = Math.round(start * 24000)
  const count = Math.min(data.length, Math.round(end * 24000)) - first
  if (count <= 0) return ''
  // One to four seconds fit in a 64 KiB mono PCM WAV at 24, 12 or 8 kHz.
  const step = Math.ceil(count / 32746)
  const samples = Math.floor(count / step)
  const bytes = new Uint8Array(44 + 2 * samples)
  const view = new DataView(bytes.buffer)
  const put = (at, n) => view.setUint32(at, n, true)
  const str = (at, text) => bytes.set(new TextEncoder().encode(text), at)
  str(0, 'RIFF')
  put(4, bytes.length - 8)
  str(8, 'WAVEfmt ')
  put(16, 16)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  put(24, 24000 / step)
  put(28, 48000 / step)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  str(36, 'data')
  put(40, samples * 2)
  for (let i = 0; i < samples; i++) {
    let value = 0
    for (let j = 0; j < step; j++) value += data[first + i * step + j] / step
    const fade = Math.min(1, (i * step) / 60, ((samples - 1 - i) * step) / 60)
    view.setInt16(
      44 + 2 * i,
      Math.round(
        Math.max(-1, Math.min(1, (value * fade * gain) / 100)) * 32767,
      ),
      true,
    )
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return 'data:audio/wav;base64,' + btoa(binary)
}
