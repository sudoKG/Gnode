import { useState } from 'react'
import { PublicLanding } from './public-landing'
import pageTools from '../core/public-page.cjs'
import { api } from './shared'

function localImage(url) {
  return typeof url === 'string' &&
    url.length < 80000 &&
    /^data:image\/(webp|gif|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(url)
    ? url
    : null
}
function bytesToText(bytes) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}
async function exportHTML(props) {
  const { renderToStaticMarkup } = await import('react-dom/server.browser')
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">' +
    renderToStaticMarkup(<title>{props.page.name + ' · Gnode'}</title>) +
    renderToStaticMarkup(
      <meta name="description" content={props.page.description} />,
    ) +
    '</head><body style="margin:0">' +
    renderToStaticMarkup(<PublicLanding {...props} />) +
    '</body></html>'
  const data = bytesToText(new TextEncoder().encode(html))
  const name = 'index.html'
  if (window.Phone) {
    if (!Phone.savePart(name, 0, 1, data))
      throw Error('Unable to save this page.')
  } else
    await api('download', {
      name,
      url: 'data:application/octet-stream;base64,' + data,
    })
}
export function PageEditor({ net, m, ready, access }) {
  const x = m.studio || {}
  const [description, edit] = useState(x.description || '')
  const [rules, include] = useState(false),
    [art, images] = useState(false)
  const [selected, select] = useState([]),
    [status, set] = useState('')
  const [address, change] = useState(
    window.gnode?.web && location.protocol === 'https:'
      ? location.origin + location.pathname
      : 'https://gnode.chat/app/',
  )
  const events = (x.events || []).filter((e) => e.at > Date.now())
  const page = pageTools.snapshot({
    v: 1,
    key: net.key,
    name: m.name,
    description,
    accent: x.accent,
    rules: rules ? m.community?.rules : '',
    events: events.filter((e) => selected.includes(e.id)),
  })
  const photo = art && localImage(m.photo),
    banner = art && localImage(x.banner)
  let web = ''
  try {
    const url = new URL(address)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      address.length <= 512
    )
      web = url.href
  } catch {}
  const fragment = pageTools.fragment(page)
  const tooLong = fragment.length > 7900 || web.length + fragment.length > 8000
  const allowed = ready && m.listed && m.internet
  async function perform(download) {
    set('')
    try {
      if (!allowed || !web) return
      if (download) {
        await exportHTML({ page, web, photo, banner })
        set('Save requested. Host index.html on any static website.')
      } else {
        const text = web + fragment
        if (window.Phone) {
          if (!Phone.copyMessage(text)) throw Error('Clipboard unavailable')
        } else await api('copy', { text })
        set('Public page link copied.')
      }
    } catch (e) {
      set(e.message)
    }
  }
  return (
    <div className="gnTools">
      <h3>Public landing page</h3>
      <p>
        Share a snapshot by link or save a standalone page for your own website.
        Nothing is uploaded here. Anyone with a copy can read these details,
        even if you unlist later.
      </p>
      {!allowed && (
        <p>
          Connect to the primary host and enable public listing under{' '}
          <button onClick={access}>Access</button> to share this page.
        </p>
      )}
      <details open onChange={() => set('')}>
        <summary>Choose public details</summary>
        <label>
          Introduction
          <textarea
            style={{ width: '100%', minHeight: 86 }}
            value={description}
            maxLength={400}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        {m.community?.rules && (
          <label>
            <input
              type="checkbox"
              checked={rules}
              onChange={(e) => include(e.target.checked)}
            />
            Include community rules
          </label>
        )}
        {events.map((e) => (
          <label key={e.id}>
            <input
              type="checkbox"
              checked={selected.includes(e.id)}
              disabled={!selected.includes(e.id) && selected.length >= 8}
              onChange={(ev) =>
                select(
                  ev.target.checked
                    ? [...selected, e.id]
                    : selected.filter((id) => id !== e.id),
                )
              }
            />
            {e.title} · {new Date(e.at).toLocaleString()}
          </label>
        ))}
        {(m.photo || x.banner) && (
          <label>
            <input
              type="checkbox"
              checked={art}
              onChange={(e) => images(e.target.checked)}
            />
            Include icon and banner in the HTML file only
          </label>
        )}
        <label>
          Web app URL
          <input
            type="url"
            maxLength={512}
            value={address}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <p>
          Use a trusted HTTPS copy of Gnode Web. Share a fresh snapshot after
          edits. Switching to invite-only blocks new public joins once hosts
          synchronize.
        </p>
      </details>
      <div className="nsActions">
        <button
          className="primary"
          disabled={!allowed || !web || tooLong}
          onClick={() => perform(false)}
        >
          Copy page link
        </button>
        <button disabled={!allowed || !web} onClick={() => perform(true)}>
          Save HTML
        </button>
      </div>
      {!web && <p>Use an HTTPS app URL without a query or fragment.</p>}
      {tooLong && (
        <p>Shorten the page for a shareable link or save the full HTML.</p>
      )}
      {status && <p role="status">{status}</p>}
      <PublicLanding {...{ page, web, photo, banner }} preview />
    </div>
  )
}
