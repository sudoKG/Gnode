import { Globe2, MonitorDown, ArrowUpRight, Fingerprint } from 'lucide-react'
import communityPhoto from '../assets/community.webp'
import pageTools from '../core/public-page.cjs'
// This component also renders into a standalone HTML file. All page text
// goes through React's escaping and every URL is constructed locally.
const style = `
.gnLanding,.gnLanding *{box-sizing:border-box;min-width:0}
.gnLanding{position:fixed;inset:0;display:flex;overflow:auto;padding:clamp(12px,5vw,72px);background:radial-gradient(ellipse at 20% 5%,#102e42,transparent 68%),radial-gradient(ellipse at 95% 95%,#161932,transparent 65%),#080d16;color:#f3f7ff;font:15px/1.55 Inter,system-ui,sans-serif;text-align:left;white-space:normal;overflow-wrap:anywhere}
.gnLanding.glInline{position:relative;inset:auto;display:block;padding:0;background:none;overflow:visible;width:100%}
.gnLanding .glCard{container-type:inline-size;display:block;margin:auto;width:min(100%,660px);flex:none;isolation:isolate;border:1px solid #99c4f530;box-shadow:0 25px 90px #0005;border-radius:24px;overflow:hidden;background:#111925}
.gnLanding.glInline .glCard{box-shadow:none}
.gnLanding .glHero{height:clamp(122px,26cqi,174px);position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(110deg,#092335,#112b49 55%,#27295a)}
.gnLanding .glHero:before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 55% 115%,var(--glAccent),transparent 75%);opacity:.56}
.gnLanding .glHero>img,.gnLanding .glMesh{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.gnLanding .glNav{position:relative;display:flex;align-items:center;justify-content:space-between;padding:20px clamp(15px,5cqi,32px) 34px;background:linear-gradient(#030a18a8,transparent);gap:8px;white-space:nowrap}
.gnLanding .glBrand,.gnLanding .glTag,.gnLanding .glKeyTitle{display:flex;align-items:center;gap:7px;color:#f4f9ff}
.gnLanding .glBrand{font:800 21px/1 Manrope,system-ui;letter-spacing:-.04em}
.gnLanding .glTag{font:600 12px/1.4 Inter,system-ui;background:#06121fcc;border:1px solid #fff3;border-radius:24px;padding:6px 11px}
.gnLanding .glBody{position:relative;display:block;padding:0 clamp(16px,5cqi,34px) clamp(19px,5cqi,32px)}
.gnLanding .glMark{display:grid;place-items:center;width:84px;height:84px;position:relative;margin:-42px 0 14px;border:5px solid #111925;border-radius:26px;overflow:hidden;background:linear-gradient(145deg,#244057,#142335);color:#f5fbff;font:800 26px Manrope,system-ui}
.gnLanding .glMark img{display:block;width:100%;height:100%;object-fit:cover}
.gnLanding .glBody h1{font:800 clamp(27px,6.1cqi,40px)/1.18 Manrope,system-ui,sans-serif;margin:0;letter-spacing:-.04em;color:#f6f9ff;overflow-wrap:anywhere;white-space:normal;text-wrap:balance}
.gnLanding .glBody p{margin:10px 0 0;color:#c1cfe1;white-space:pre-wrap;line-height:1.6;font-size:15px;opacity:1}
.gnLanding .glBody h2{font:700 13px/1.5 Inter,system-ui;text-transform:uppercase;letter-spacing:.1em;border-top:1px solid #8298b331;padding-top:20px;margin:24px 0 10px;color:#d7e5fa}
.gnLanding .glActions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:10px;margin:24px 0 12px}
.gnLanding .glActions>*{display:flex;align-items:center;justify-content:center;gap:9px;min-height:50px;font:700 15px/1.4 Inter,system-ui;text-decoration:none;color:#eff5ff;background:#243247;border:1px solid #b6d2ff1a;padding:11px 8px;border-radius:13px}
.gnLanding .glActions>:first-child{background:linear-gradient(112deg,#69ebff,#52caff);color:#041927}
.gnLanding .glActions a:hover{filter:brightness(1.11)}
.gnLanding .glActions a:focus-visible{outline:3px solid white;outline-offset:3px}
.gnLanding .glBody small,.gnLanding .glBody time{display:block;font:400 13px/1.55 Inter,system-ui;color:#a8bad1;white-space:normal;overflow:visible;text-overflow:clip}
.gnLanding .glEvent{display:grid;gap:3px;border-left:3px solid var(--glAccent);padding:7px 12px;margin:10px 0}
.gnLanding .glKey{border-top:1px solid #8298b331;padding-top:19px;margin-top:22px;user-select:text}
.gnLanding .glKeyTitle{font:650 13px/1.5 Inter,system-ui}
.gnLanding .glKey code{display:block;user-select:all;white-space:normal;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,monospace;color:#c6d8ef;margin:6px 0;opacity:1}
@container (max-width:300px){.gnLanding .glNav{padding-inline:12px}.gnLanding .glBrand{font-size:17px;gap:4px}.gnLanding .glTag{font-size:11px;padding:5px 7px}.gnLanding .glTag svg{display:none}}
`
function NetworkArt() {
  const points = [
    [0, 104],
    [68, 142],
    [126, 74],
    [206, 125],
    [278, 57],
    [329, 109],
    [439, 31],
    [503, 95],
    [590, 52],
    [673, 116],
    [554, 142],
    [366, 181],
    [185, 188],
    [412, 114],
  ]
  return (
    <svg
      className="glMesh"
      aria-hidden="true"
      viewBox="0 0 660 170"
      preserveAspectRatio="xMidYMid slice"
    >
      <g stroke="#a2ebff" strokeWidth="0.9" fill="none" opacity=".4">
        <path d="M0 104L68 142 126 74 206 125 278 57 329 109 439 31 503 95 590 52 673 116 554 142 503 95 412 114 366 181 329 109 206 125 185 188 68 142M0 104L126 74 278 57 439 31 412 114 329 109M278 57L366 181 503 95 673 116M439 31L590 52 554 142 412 114M206 125L366 181M0 156L206 125M126 74L185 188M503 95L554 -8M278 57L239 -8" />
        <path
          d="M-20 162Q286 -65 690 127M74 180Q352 -21 688 69"
          strokeWidth="1.6"
        />
      </g>
      {points.map(([cx, cy], i) => (
        <g key={i}>
          <circle
            cx={cx}
            cy={cy}
            r={i % 3 === 1 ? 10 : 6}
            fill="#b8faff"
            opacity=".14"
          />
          <circle cx={cx} cy={cy} r={i % 3 === 1 ? 3.8 : 2.2} fill="#ddffff" />
        </g>
      ))}
    </svg>
  )
}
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
  const builtIn = key === pageTools.communityKey
  const icon = photo || (builtIn ? communityPhoto : null)
  const action = (href, text, Icon, onClick) =>
    preview ? (
      <span>
        <Icon size={18} aria-hidden="true" />
        {text}
      </span>
    ) : (
      <a rel="noreferrer" href={href} onClick={onClick}>
        <Icon size={18} aria-hidden="true" />
        {text}
      </a>
    )
  return (
    <div
      className={'gnLanding' + (preview ? ' glInline' : '')}
      style={{ '--glAccent': accent }}
    >
      <style>{style}</style>
      <div
        className="glCard"
        role={preview ? 'group' : 'main'}
        aria-label="Network page"
      >
        <div className="glHero">
          {banner ? <img src={banner} alt="" /> : <NetworkArt />}
          <div className="glNav">
            <div className="glBrand">
              <svg
                width="26"
                height="26"
                viewBox="0 0 100 100"
                aria-hidden="true"
              >
                <path
                  stroke="#56e2ff"
                  fill="none"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M78 28 50 12 19 30v36l31 18 30-17V46L50 63 35 54"
                />
              </svg>
              gnode
            </div>
            <span className="glTag">
              <Globe2 size={14} aria-hidden="true" /> Public Network
            </span>
          </div>
        </div>
        <div className="glBody">
          <div className="glMark">
            {icon ? (
              <img src={icon} alt="" />
            ) : (
              Array.from(name).slice(0, 2).join('').toUpperCase()
            )}
          </div>
          <h1 dir="auto">{name}</h1>
          <p dir="auto">
            {description ||
              (builtIn
                ? 'Meet other Gnode users, ask questions and discover public Networks.'
                : 'Join this community for encrypted chat, voice and video on Gnode.')}
          </p>
          <div className="glActions">
            {action(url, 'Join in Gnode', MonitorDown)}
            {action(
              web + '#join/' + url.slice(13),
              'Join in browser',
              ArrowUpRight,
              join
                ? (e) => {
                    e.preventDefault()
                    join()
                  }
                : undefined,
            )}
          </div>
          <small>Browser access requires a host with web access enabled.</small>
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
            <div className="glKeyTitle">
              <Fingerprint size={17} aria-hidden="true" />
              Network key
            </div>
            <code dir="ltr">{key}</code>
            <small>
              This page is a snapshot. Confirm the key with someone you trust
              before joining.
            </small>
          </div>
        </div>
      </div>
    </div>
  )
}
