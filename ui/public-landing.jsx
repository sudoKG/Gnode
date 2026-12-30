import pageTools from '../core/public-page.cjs'
// This component also renders into a standalone HTML file. All page text
// goes through React's escaping and every URL is constructed locally.
const style = `
.gnLanding{box-sizing:border-box;position:fixed;inset:0;overflow:auto;display:grid;justify-items:center;align-items:safe center;padding:clamp(14px,5vw,68px);background:radial-gradient(ellipse at top left,#133344,transparent 64%),#090e17;color:#eff7ff;font:15px/1.55 Inter,system-ui,sans-serif;text-align:left;overflow-wrap:anywhere}
.gnLanding.inline{position:relative;inset:auto;padding:0;display:block;border-radius:18px;overflow:hidden}
.gnLanding *{box-sizing:border-box}
.gnLanding article{width:min(100%,640px);min-width:0;border:1px solid #a3bfe62b;box-shadow:0 24px 86px #0004;border-radius:22px;overflow:hidden;background:#121a27}
.gnLanding .glHero{height:148px;position:relative;isolation:isolate;background:radial-gradient(ellipse at 90% 30%,var(--tint),transparent 65%),linear-gradient(135deg,#0e2135,#095269)}
.gnLanding .glHero:after{content:"";position:absolute;inset:0;background:repeating-radial-gradient(ellipse at right bottom,transparent 0 23px,#ffffff26 24px,transparent 25px 37px);z-index:-1}
.gnLanding .glHero>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.gnLanding .glTag{display:inline-block;color:#fff;font-size:11px;font-weight:700;letter-spacing:.13em;padding:6px 12px;border-radius:30px;margin:17px;background:#0a1425d9}
.gnLanding .glBody{padding:0 clamp(18px,5vw,36px) 26px}
.gnLanding .glMark{display:grid;place-items:center;position:relative;width:76px;height:76px;margin:-39px 0 14px;border-radius:23px;background:#192d40;border:5px solid #121a27;font-size:24px;font-weight:800;color:var(--tint);overflow:hidden}
.gnLanding .glMark img{width:100%;height:100%;object-fit:cover}
.gnLanding .glBody h1{font:750 clamp(26px,4vw,38px)/1.18 Manrope,system-ui,sans-serif;margin:0;letter-spacing:-.04em;color:#f1f7ff}
.gnLanding .glBody p{margin:12px 0 18px;color:#c3d1e6;white-space:pre-wrap;line-height:1.6;font-size:15px}
.gnLanding .glBody h2{font:700 13px/1.5 system-ui;text-transform:uppercase;letter-spacing:.1em;border-top:1px solid #8298b328;padding-top:19px;margin:22px 0 8px;color:#cedcf1}
.gnLanding .glActions{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0 10px}
.gnLanding .glActions a,.gnLanding .glActions span{display:block;flex:1 1 140px;text-align:center;font-weight:700;text-decoration:none;color:#f1f6ff;background:#263449;padding:13px;border-radius:12px}
.gnLanding .glActions :first-child{background:#62ddff;color:#0a1b2b}
.gnLanding a:hover{filter:brightness(1.13)}
.gnLanding .glBody small,.gnLanding .glBody time{display:block;font-size:12px;line-height:1.5;color:#a7b9d1}
.gnLanding .glEvent{display:grid;gap:3px;border-left:3px solid var(--tint);padding:5px 12px;margin:12px 0}
.gnLanding .glKey{border-top:1px solid #8298b328;padding-top:16px;margin-top:20px}
.gnLanding .glKey code{display:block;font:12px/1.6 monospace;color:#a7b9d1}
`
export function PublicLanding({
  page,
  web,
  join,
  preview = false,
  photo,
  banner,
}) {
  const { key, name, description, rules, events, accent } =
    pageTools.snapshot(page)
  const url = pageTools.link(page)
  const action = (href, text, onClick) =>
    preview ? (
      <span>{text}</span>
    ) : (
      <a rel="noreferrer" href={href} onClick={onClick}>
        {text}
      </a>
    )
  return (
    <main
      className={'gnLanding' + (preview ? ' inline' : '')}
      style={{ '--tint': accent }}
    >
      <style>{style}</style>
      <article>
        <div className="glHero">
          {banner && <img src={banner} alt="" />}
          <span className="glTag">GNODE　/　PUBLIC NETWORK</span>
        </div>
        <div className="glBody">
          <div className="glMark">
            {photo ? (
              <img src={photo} alt="" />
            ) : (
              Array.from(name).slice(0, 2).join('').toUpperCase()
            )}
          </div>
          <h1 dir="auto">{name}</h1>
          {description && <p dir="auto">{description}</p>}
          <div className="glActions">
            {action(url, 'Join in Gnode')}
            {action(
              web + '#join/' + url.slice(13),
              'Join in browser',
              join
                ? (e) => {
                    e.preventDefault()
                    join()
                  }
                : undefined,
            )}
          </div>
          <small>
            Review the Network before joining. Browser access requires a
            reachable web-enabled host.
          </small>
          {events.length > 0 && (
            <>
              <h2>Events</h2>
              {events.map(({ title, at }, i) => (
                <div className="glEvent" key={i}>
                  <strong dir="auto">{title}</strong>
                  <time dateTime={new Date(at).toISOString()}>
                    {new Date(at).toLocaleString('en', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'UTC',
                    })}{' '}
                    UTC
                  </time>
                </div>
              ))}
            </>
          )}
          {rules && (
            <>
              <h2>Community rules</h2>
              <p dir="auto">{rules}</p>
            </>
          )}
          <div className="glKey">
            <small>
              Shared snapshot · Details are supplied by the sender. Verify the
              Network key with someone you trust.
            </small>
            <code>{key}</code>
          </div>
        </div>
      </article>
    </main>
  )
}
