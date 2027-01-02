const { check, sign, verify, token } = require('./crypto.cjs')
const pages = require('./public-page.cjs')
const type = 'gnode.chat/public-page/v1'
const endpoint = 'https://gnode.chat/n/index.php'

const ownerType = 'gnode/directory-edit/v1'
function directoryURL(value) {
  check(
    typeof value === 'string' && value.length <= 256,
    'Invalid directory address',
  )
  let url
  try {
    url = new URL(value)
  } catch {
    throw Error('Enter the HTTPS directory address.')
  }
  check(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/[a-zA-Z0-9._~/-]*$/.test(url.pathname),
    'Use the directory HTTPS address without a query or fragment.',
  )
  return url.href.replace(/\/+$/, '') + '/'
}

// The primary signs a narrow snapshot, never an arbitrary redirect or HTML.
// Unpublishing remains possible after switching a Network back to invite-only.
function authorize(h, s, r) {
  check(
    !h.delegated && s.user === h.m.owner,
    'Only the Network owner can publish pages',
  )
  const { action, slug } = r
  if (action === 'directoryCode') {
    check(
      h.m.listed && h.opts.internet,
      'Enable public access and Internet joins first',
    )
    const data = [
      ownerType,
      h.key,
      directoryURL(r.directory),
      Date.now(),
      token(),
    ]
    return { data, sig: sign(h.opts.seed, data) }
  }
  check(
    pages.slug(slug) && ['publish', 'unpublish'].includes(action),
    'Invalid page request',
  )
  let fragment = ''
  if (action === 'publish') {
    check(
      h.m.listed && h.opts.internet,
      'Enable public access and Internet joins first',
    )
    const page = pages.read(r.fragment)
    check(
      page &&
        page.key === h.key &&
        page.name === h.m.name &&
        pages.fragment(page) === r.fragment,
      'Refresh this Network page before publishing',
    )
    fragment = r.fragment
  }
  const data = [type, h.key, slug, action, Date.now(), fragment]
  return { data, sig: sign(h.opts.seed, data) }
}

async function manage(c, { action, slug, fragment, directory }, post = fetch) {
  check(
    !c.delegate && c.status === 'Connected' && c.meta?.owner === c.me,
    'Connect as the owner to the primary host',
  )
  if (action === 'directoryCode') {
    const audience = directoryURL(directory)
    const { data, sig } = await c.request('pageProof', {
      action,
      directory: audience,
    })
    check(
      Array.isArray(data) &&
        data.length === 5 &&
        data[0] === ownerType &&
        data[1] === c.key &&
        data[2] === audience &&
        Number.isSafeInteger(data[3]) &&
        /^[a-zA-Z0-9_-]{24}$/.test(data[4]) &&
        verify(c.key, data, sig),
      'Invalid owner code',
    )
    return { code: [data[3], data[4], sig].join('.') }
  }
  check(
    !c.prefs.mode || c.prefs.mode === 'standard',
    'Use Standard mode to contact gnode.chat',
  )
  check(
    pages.slug(slug),
    'Choose a name using 3–36 lowercase letters, numbers and single hyphens',
  )
  const inspect = action === 'check'
  let body = { check: slug, key: c.key }
  if (!inspect) {
    check(action === 'publish' || action === 'unpublish', 'Invalid page action')
    const { data, sig } = await c.request('pageProof', {
      action,
      slug,
      fragment,
    })
    check(
      Array.isArray(data) &&
        data.length === 6 &&
        data[0] === type &&
        data[1] === c.key &&
        data[2] === slug &&
        data[3] === action &&
        data[5] === (action === 'publish' ? fragment : '') &&
        verify(c.key, data, sig),
      'Invalid Network authorization',
    )
    body = { data, sig }
  }
  let response
  try {
    response = await post(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    throw Error('Could not reach gnode.chat. Your portable link still works.')
  }
  check(
    response.status !== 409,
    'This address is already reserved. Check the name again.',
  )
  check(response.status !== 429, 'Too many reservations. Try again later.')
  check(
    response.status !== 403,
    'Authorization failed. Check the primary host clock and try again.',
  )
  check(
    response.ok,
    'Custom links are unavailable. Use a portable link for now.',
  )
  const result = await response.json()
  check(
    pages.slug(result.slug) &&
      ['available', 'taken', 'reserved', 'published'].includes(result.state),
    'Invalid directory response',
  )
  return { slug: result.slug, state: result.state }
}
module.exports = { authorize, manage }
