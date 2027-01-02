import { useState } from 'react'
import { PublicLanding } from './public-landing'
import pageTools from '../core/public-page.cjs'
import { api } from './shared'
import { Globe2, Link2, Download } from 'lucide-react'
import './page-editor.css'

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
async function copyLink(text) {
  if (window.Phone) {
    if (!Phone.copyMessage(text)) throw Error('Clipboard unavailable')
  } else await api('copy', { text })
}
function CustomAddress({ page, fragment, allowed, ready, request }) {
  const [name, change] = useState(() => pageTools.suggest(page.name))
  const [state, update] = useState('')
  const [busy, wait] = useState(false)
  const [message, tell] = useState('')
  const valid = pageTools.slug(name)
  const active = state === 'published'
  const owned = active || state === 'reserved'
  const url = 'https://gnode.chat/n/' + name
  async function run(action) {
    wait(true)
    tell('')
    try {
      if (action === 'copy') {
        await copyLink(url)
        tell('Custom link copied.')
        return
      }
      const result = await request('pageAlias', {
        action,
        slug: name,
        ...(action === 'publish' && { fragment }),
      })
      change(result.slug)
      update(result.state)
      tell(
        action === 'publish'
          ? 'Page published.'
          : action === 'unpublish'
            ? 'Page offline. Your name stays reserved.'
            : {
                available:
                  'Available. Publish to reserve this name for this Network.',
                reserved:
                  'Reserved for this Network. The page is currently offline.',
                published: 'This Network already has a published address.',
                taken: 'This name is taken. Try another.',
              }[result.state],
      )
    } catch (e) {
      tell(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="gpAddress">
      <h4>
        <Globe2 size={17} />
        Custom URL
      </h4>
      <label className="gpSlug">
        <span>gnode.chat/n/</span>
        <input
          aria-label="Custom URL name"
          value={name}
          autoCapitalize="none"
          spellCheck={false}
          placeholder="my-club"
          disabled={busy || owned}
          maxLength={36}
          onChange={(e) => {
            change(e.target.value.toLowerCase())
            update('')
            tell('')
          }}
        />
      </label>
      {!valid && (
        <p>
          Use 3–36 lowercase letters or numbers, separated by single hyphens.
        </p>
      )}
      <p>
        Checking sends your Network key and chosen name to gnode.chat.
        Publishing saves a public copy of the selected details. Each Network can
        reserve one name.
      </p>
      <div className="nsActions">
        {!owned && (
          <button
            type="button"
            disabled={!ready || busy || !valid}
            onClick={() => run('check')}
          >
            Check name
          </button>
        )}
        {(owned || state === 'available') && (
          <button
            type="button"
            className="primary"
            disabled={!allowed || busy || fragment.length > 7900}
            onClick={() => run('publish')}
          >
            {active ? 'Update page' : 'Publish page'}
          </button>
        )}
        {active && (
          <>
            <button type="button" disabled={busy} onClick={() => run('copy')}>
              Copy custom link
            </button>
            <button
              type="button"
              disabled={busy || !ready}
              onClick={() => run('unpublish')}
            >
              Unpublish
            </button>
          </>
        )}
      </div>
      <div role="status">{busy ? 'Contacting gnode.chat…' : message}</div>
      {active && (
        <p>
          Update after editing. Unpublish to hide this page, even if the Network
          becomes invite-only. The address stays reserved.
        </p>
      )}
    </div>
  )
}
function DirectoryCode({ allowed, request }) {
  const [directory, change] = useState('https://gnode.chat/servers/')
  const [message, tell] = useState('')
  const [busy, wait] = useState(false)
  async function copy() {
    wait(true)
    tell('')
    try {
      const { code } = await request('pageAlias', {
        action: 'directoryCode',
        directory: directory.trim(),
      })
      await copyLink(code)
      tell(
        'Owner code copied. Paste it under Edit my listing within five minutes. Keep it private.',
      )
    } catch (error) {
      tell(error.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="gpAddress">
      <h4>
        <Globe2 size={17} /> Directory listing
      </h4>
      <p>
        Open your published listing and choose Edit my listing. Use a one-time
        owner code to submit changes for moderator approval.
      </p>
      <label>
        Directory address
        <input
          aria-label="Directory address"
          type="url"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={256}
          value={directory}
          disabled={busy}
          onChange={(e) => {
            change(e.target.value)
            tell('')
          }}
        />
      </label>
      <div className="nsActions">
        <button
          type="button"
          disabled={!allowed || busy || !directory.trim()}
          onClick={copy}
        >
          <Link2 size={16} />
          Copy owner code
        </button>
      </div>
      <div role="status">{message}</div>
    </div>
  )
}
export function PageEditor({ net, m, ready, access, request }) {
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
        await copyLink(web + fragment)
        set('Public page link copied.')
      }
    } catch (e) {
      set(e.message)
    }
  }
  return (
    <div className="gnTools gpEditor">
      <div>
        <h3>Public landing page</h3>
        <p>
          Choose what people see before joining. Share a portable link, save the
          page to your own site or reserve a custom address.
        </p>
      </div>
      {!allowed && (
        <p>
          Connect to the primary host and enable public listing under{' '}
          <button onClick={access}>Access</button> to share this page.
        </p>
      )}
      <div className="gpFields" onChange={() => set('')}>
        <label>
          Introduction
          <textarea
            placeholder="Tell people about your community…"
            rows={3}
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
      </div>
      <DirectoryCode {...{ allowed, request }} />
      <CustomAddress {...{ page, fragment, allowed, ready, request }} />
      <details className="gpPortable" onChange={() => set('')}>
        <summary>Portable link & HTML options</summary>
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
          <Link2 size={16} /> Copy page link
        </button>
        <button disabled={!allowed || !web} onClick={() => perform(true)}>
          <Download size={16} /> Save HTML
        </button>
      </div>
      {!web && <p>Use an HTTPS app URL without a query or fragment.</p>}
      {tooLong && (
        <p>Shorten the page for a shareable link or save the full HTML.</p>
      )}
      {status && <p role="status">{status}</p>}
      <div className="gpPreview">
        <div className="gpCaption">
          <h4>Live preview</h4>
          {art && <span>HTML export</span>}
        </div>
        <PublicLanding {...{ page, web, photo, banner }} preview />
      </div>
    </div>
  )
}
