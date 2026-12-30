// Device-local preferences. Native Android projection supplies at most 960px / 8fps.
function quality(value = {}, mobile = false) {
  const pick = (v, values, defaultValue) =>
    values.includes(+v) ? +v : defaultValue
  return {
    width: mobile
      ? pick(value.width, [480, 720, 960], 960)
      : pick(value.width, [854, 1280, 1920, 2560, 3840], 1920),
    fps: mobile
      ? pick(value.fps, [4, 6, 8], 8)
      : pick(value.fps, [10, 15, 30, 60], 30),
    kbps: pick(
      value.kbps,
      mobile
        ? [350, 750, 1500, 3000]
        : [350, 750, 1500, 3000, 6000, 10000, 16000],
      mobile ? 1500 : 3000,
    ),
  }
}
function movieVolume(percent) {
  return Number.isInteger(percent) && percent >= 0 && percent <= 100
    ? percent
    : 100
}
function volumes(input) {
  return Object.fromEntries(
    Object.entries(input || {})
      .filter(
        ([key, n]) =>
          /^[\w-]{43}$/.test(key) && Number.isFinite(n) && n >= 0 && n < 1,
      )
      .slice(-512),
  )
}
async function limitScreen(sender, track, quality) {
  if (!track || sender.track !== track) return
  const params = sender.getParameters()
  if (!params.encodings?.length) return
  const { width, height } = track.getSettings()
  const scale = Math.max(1, Math.max(width || 0, height || 0) / quality.width)
  for (const e of params.encodings) {
    e.maxBitrate = quality.kbps * 1000
    e.maxFramerate = quality.fps
    e.scaleResolutionDownBy = scale
  }
  await sender.setParameters(params)
}
module.exports = { quality, volumes, movieVolume, limitScreen }
