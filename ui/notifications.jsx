import { useRef, useEffect, useState } from 'react'
import { BellOff, Bell, Check } from 'lucide-react'
import { Tones } from './tones'
import './notifications.css'
const modes = { mentions: 'Mentions only', all: 'All messages', off: 'Muted' }
const title = (n) => n.meta?.name || n.name || n.label || n.key
function replace(prefs, key, value) {
  const map = { ...prefs.networkAlerts }
  if (!value) delete map[key]
  else map[key] = value
  return map
}
export function NotificationSettings({ value, change, networks, desktop }) {
  const toggle = (key, text, defaultOn = true) => (
    <label className="ntToggle">
      <input
        type="checkbox"
        checked={value[key] ?? defaultOn}
        onChange={(e) => change(key, e.target.checked)}
      />
      {text}
    </label>
  )
  return (
    <div className="ntSettings">
      {toggle('alerts', 'Enable message notifications')}
      <p>
        Turning this off silences messages and mentions everywhere. Unread
        indicators stay visible.
      </p>
      {toggle('dmAlerts', 'Notify me about direct messages')}
      <label>
        Default for Networks
        <select
          value={value.channelAlerts || 'mentions'}
          onChange={(e) => change('channelAlerts', e.target.value)}
        >
          {Object.entries(modes).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {toggle(
        'streamer',
        'Streamer mode · hide invite links and silence alerts',
        false,
      )}
      {desktop &&
        toggle('discreet', 'Hide Network and sender in alerts', false)}
      {networks.length > 0 && (
        <>
          <strong>Individual Networks</strong>
          <p>
            These preferences apply to channels. Direct messages have their own
            setting.
          </p>
          {networks.map((n) => (
            <label className="ntNetwork" key={n.key}>
              <span>{title(n)}</span>
              <select
                value={value.networkAlerts?.[n.key] || ''}
                onChange={(e) =>
                  change('networkAlerts', replace(value, n.key, e.target.value))
                }
              >
                <option value="">Use default</option>
                {Object.entries(modes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </>
      )}
      <Tones value={value} change={change} />
    </div>
  )
}
export function useNetworkAlerts(prefs, save, scope) {
  const [menu, set] = useState(null),
    ref = useRef()
  useEffect(() => set(null), [scope])
  useEffect(() => {
    const node = ref.current
    if (!menu || !node) return
    node.showModal()
    const box = node.getBoundingClientRect()
    node.style.left =
      Math.max(8, Math.min(menu.x, window.innerWidth - box.width - 8)) + 'px'
    node.style.top =
      Math.max(8, Math.min(menu.y, window.innerHeight - box.height - 8)) + 'px'
    return () => node.close()
  }, [menu])
  const open = (n, x, y) => set({ n, x, y })
  const trigger = (n) => ({
    onContextMenu: (e) => {
      e.preventDefault()
      if (e.currentTarget.dataset.moving) return
      open(n, e.clientX, e.clientY)
    },
  })
  if (!menu) return { trigger, open }
  const key = menu.n.key,
    current = prefs.networkAlerts?.[key] || ''
  const choose = (v) => {
    save(replace(prefs, key, v), { ...prefs.mutedUntil, [key]: 0 })
    set(null)
  }
  const muted = current === 'off' || prefs.mutedUntil?.[key] > Date.now()
  const popup = (
    <dialog
      ref={ref}
      className="ntMenu"
      aria-label="Network notifications"
      onCancel={() => set(null)}
      onPointerDown={(e) => {
        // Android synthesizes a click after releasing a long press. Only a
        // new press outside the menu should close it.
        if (e.target === ref.current) set(null)
      }}
    >
      <div>
        <strong>{title(menu.n)}</strong>
        <button onClick={() => choose(muted ? '' : 'off')}>
          {muted ? <Bell /> : <BellOff />}
          {muted ? 'Unmute notifications' : 'Mute notifications'}
        </button>
        {!muted &&
          [
            [15, '15 minutes'],
            [60, '1 hour'],
            [480, '8 hours'],
          ].map(([n, label]) => (
            <button
              key={n}
              onClick={() => {
                save(prefs.networkAlerts || {}, {
                  ...prefs.mutedUntil,
                  [key]: Date.now() + n * 60000,
                })
                set(null)
              }}
            >
              Pause for {label}
            </button>
          ))}
        <hr />
        {['', 'mentions', 'all'].map((k) => (
          <button key={k} onClick={() => choose(k)}>
            {modes[k] ||
              'Use default · ' + modes[prefs.channelAlerts || 'mentions']}
            {k === current && <Check />}
          </button>
        ))}
        {prefs.alerts === false && <small>Global notifications are off.</small>}
        <button onClick={() => set(null)}>Cancel</button>
      </div>
    </dialog>
  )
  return { trigger, open, popup }
}
