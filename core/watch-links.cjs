// Only a YouTube video ID crosses signaling. Stream URLs stay with the sender.
function youtubeId(value) {
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return
    const name = u.hostname.replace(/^(www|m|music)\./, '')
    const video =
      name === 'youtu.be'
        ? u.pathname.slice(1)
        : name === 'youtube.com' || name === 'youtube-nocookie.com'
          ? u.pathname === '/watch'
            ? u.searchParams.get('v')
            : u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1]
          : null
    if (typeof video === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(video))
      return video
  } catch {}
}
function streamURL(value, manifest = false) {
  let url
  try {
    url = new URL(value)
  } catch {}
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    !url.hostname.includes('.') ||
    /(?:^|\.)localhost\.?$|\.local\.?$|^\d+\.\d+\.\d+\.\d+$|:/i.test(
      url.hostname,
    ) ||
    (manifest && !/\.m3u8$/i.test(url.pathname))
  )
    throw Error('Use a direct HTTPS .m3u8 link on a public streaming domain.')
  return url.href
}
module.exports = { youtubeId, streamURL }
