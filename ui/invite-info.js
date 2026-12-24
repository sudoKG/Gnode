// Labels only. The core validates every field again before connecting.
export function inviteInfo(value) {
  try {
    const text = value.trim()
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
