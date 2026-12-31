const { check, sign, verify } = require('./crypto.cjs')
const pages = require('./public-page.cjs')
const type = 'gnode.chat/public-page/v1'
const endpoint = 'https://gnode.chat/n/index.php'

// The primary signs a narrow snapshot, never an arbitrary redirect or HTML.
// Unpublishing remains possible after switching a Network back to invite-only.
function authorize(h, s, r) {
  check(
    !h.delegated && s.user === h.m.owner,
    'Only the Network owner can publish pages',
  )
  const { action, slug } = r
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

async function manage(c, { action, slug, fragment }, post = fetch) {
  check(
    !c.delegate && c.status === 'Connected' && c.meta?.owner === c.me,
    'Connect as the owner to the primary host',
  )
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
