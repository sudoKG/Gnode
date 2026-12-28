// A self-hosted invite page can live on any HTTPS origin. Extract the
// credential locally, without ever requesting the pasted site.
export function nativeInvite(value) {
  const text = value.trim()
  if (/^https:\/\//i.test(text) && text.length <= 8192) {
    try {
      const { hash } = new URL(text)
      const match = /^#join\/([\w-]{1,4082})$/.exec(hash)
      if (match) return 'gnode://join/' + match[1]
    } catch {
      // Leave invalid input for the normal join validation.
    }
  }
  return text
}

// Labels only. The core validates every field again before connecting.
export function inviteInfo(value) {
  try {
    const text = nativeInvite(value)
    if (text.length > 4096 || !text.startsWith('gnode://join/')) return
    const raw = atob(
      text
        .slice(13)
        .replace(/\/$/, '')
        .replaceAll('-', '+')
        .replaceAll('_', '/'),
    )
    const { publicDht, bridge, fallback } = JSON.parse(raw)
    return {
      offline:
        Array.isArray(fallback?.data?.hosts) &&
        fallback.data.expires > Date.now(),
      internet: publicDht === true,
      bridge: typeof bridge === 'string' ? bridge : '',
    }
  } catch {
    return undefined
  }
}
