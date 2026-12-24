const maxFile = 4 * 1024 * 1024
const media =
  /^https:\/\/media\.gifsnap\.com\/(?:gifs|thumbnails)\/[a-z0-9._-]+\.(gif|webp|jpe?g|png)$/i
const unavailable = 'Could not reach GifSnap. Try again later.'

// Node.js Mobile can't parse Unicode property escapes in a regex literal.
// Probe at runtime so even builds without Unicode tables can start safely.
function filenameFilter() {
  try {
    return new RegExp('[^\\p{L}\\p{N} _-]+', 'gu')
  } catch {
    return /[^a-zA-Z0-9 _-]+/g
  }
}
const unsafeFilenameChars = filenameFilter()

async function download(url, limit) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error(unavailable)
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit)
      throw Error('This GIF exceeds 4 MiB. Choose a smaller one.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function imageType(data, preview) {
  const header = data.toString('latin1', 0, 12)
  if (/^GIF8[79]a/.test(header)) return 'gif'
  if (header.startsWith('RIFF') && header.endsWith('WEBP')) return 'webp'
  if (preview && header.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (preview && header.startsWith('\xff\xd8\xff')) return 'jpeg'
  throw Error('This GIF is unavailable. Choose another one.')
}

// Only the sender contacts GifSnap. Renderers request known result IDs, never URLs.
module.exports = class GifSearch {
  constructor(read = download) {
    this.read = read
    this.results = new Map()
  }

  async search(text, page) {
    if (
      typeof text !== 'string' ||
      text.length > 100 ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 100
    )
      throw Error('Invalid GIF search')
    const query = text.trim()
    const url = new URL(
      'https://gifsnap.com/api/v1/gifs/' + (query ? 'search' : 'trending'),
    )
    if (query) url.searchParams.set('q', query)
    url.searchParams.set('page', page)
    url.searchParams.set('limit', 12)
    const response = JSON.parse(
      (await this.read(url.href, 256 * 1024)).toString(),
    )
    const items = []
    for (const item of response.data.slice(0, 12)) {
      if (
        !item ||
        typeof item.id !== 'string' ||
        !/^[\w-]{1,120}$/.test(item.id) ||
        item.id.startsWith('ugc_') ||
        typeof item.url !== 'string' ||
        !media.test(item.url) ||
        !/\.(gif|webp)$/i.test(item.url)
      )
        continue
      const title = String(item.title || 'GIF').slice(0, 100)
      const preview =
        typeof item.preview_url === 'string' && media.test(item.preview_url)
          ? item.preview_url
          : item.url
      this.results.delete(item.id)
      this.results.set(item.id, { url: item.url, preview, title })
      if (this.results.size > 96)
        this.results.delete(this.results.keys().next().value)
      items.push({ id: item.id, title })
    }
    return { items, more: page < 100 && response.pagination?.has_next === true }
  }

  async run({ action, text, index, uid }) {
    try {
      if (action === 'search') return await this.search(text, index)
      const item = this.results.get(uid)
      if (!item || !['preview', 'select'].includes(action))
        throw Error('Unknown GIF')
      const preview = action === 'preview'
      const data = await this.read(preview ? item.preview : item.url, maxFile)
      const type = imageType(data, preview)
      const url = 'data:image/' + type + ';base64,' + data.toString('base64')
      if (preview) return url
      const name =
        item.title.replace(unsafeFilenameChars, '').trim().slice(0, 80) || 'GIF'
      return { name: name + '.' + type, url }
    } catch (err) {
      if (action === 'preview') return null
      if (err.message.startsWith('This GIF')) throw err
      throw Error(unavailable)
    }
  }
}
