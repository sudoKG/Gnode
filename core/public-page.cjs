// A public page is a portable snapshot, never an invitation credential.
// Build from a narrow field list even when callers provide full host metadata.
function encode(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
function clean(value, limit) {
  return typeof value === 'string'
    ? value
        .replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, limit)
    : ''
}
function snapshot(p) {
  if (
    !p ||
    p.v !== 1 ||
    typeof p.key !== 'string' ||
    !/^[-\w]{43}$/.test(p.key) ||
    !clean(p.name, 48)
  )
    throw Error('Invalid public page')
  return {
    v: 1,
    key: p.key,
    name: clean(p.name, 48),
    description: clean(p.description, 400),
    rules: clean(p.rules, 2200),
    accent:
      typeof p.accent === 'string' && /^#[0-9a-f]{6}$/i.test(p.accent)
        ? p.accent
        : '#59dbff',
    events: Array.isArray(p.events)
      ? p.events
          .filter(
            (e) =>
              clean(e?.title, 100) &&
              Number.isSafeInteger(e.at) &&
              e.at > 0 &&
              e.at < 8640000000000000,
          )
          .slice(0, 8)
          .map((e) => ({ title: clean(e.title, 100), at: e.at }))
      : [],
  }
}
function read(hash) {
  if (
    typeof hash !== 'string' ||
    hash.length > 7900 ||
    !/^#network\/[\w-]+$/.test(hash)
  )
    return
  try {
    const decoded = atob(
      hash.slice(9).replaceAll('-', '+').replaceAll('_', '/'),
    )
    return snapshot(
      JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          Uint8Array.from(decoded, (c) => c.charCodeAt(0)),
        ),
      ),
    )
  } catch {}
}
function link(p) {
  const data = snapshot(p)
  return (
    'gnode://join/' +
    encode({
      key: data.key,
      publicJoin: 'join',
      publicDht: true,
      hosts: [],
      preview: {
        name: data.name,
        description: data.description.slice(0, 260),
        accent: data.accent,
      },
    })
  )
}
function publicRoute(data, isKey) {
  if (data?.publicJoin !== 'join') return
  if (
    !isKey(data.key) ||
    data.publicDht !== true ||
    !Array.isArray(data.hosts) ||
    data.hosts.length ||
    'code' in data ||
    'bridge' in data ||
    'fallback' in data
  )
    throw Error('Invalid public Network link')
  return { key: data.key, hosts: [], publicDht: true, publicJoin: 'join' }
}
function slug(value) {
  return (
    typeof value === 'string' &&
    value.length >= 3 &&
    value.length <= 36 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  )
}
function suggest(name) {
  return clean(name, 48)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 36)
    .replace(/^-|-$/g, '')
}
module.exports = {
  slug,
  suggest,
  communityKey: 'V7Gx7-e8XrBgKONBRz4mtgLsluvQCEzUS166SQIXKBo',
  snapshot,
  read,
  link,
  publicRoute,
  fragment: (p) => '#network/' + encode(snapshot(p)),
}
