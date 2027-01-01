// The device secret never leaves this local store. Only selected preferences
// and drafts from this Network travel in a device-addressed sealed envelope.
const { check, id, seal, open, bytes } = require('./crypto.cjs')
function clean(key, x) {
  const prefs = {}
  for (const k of [
    'theme',
    'accent',
    'size',
    'compact',
    'reduced',
    'voiceSounds',
    'mentionTone',
    'messageTone',
    'discreet',
  ]) {
    const v = x?.[k]
    if (
      typeof v === 'boolean' ||
      (typeof v === 'string' && /^[a-zA-Z0-9_-]{1,30}$/.test(v))
    )
      prefs[k] = v
  }
  const drafts = {}
  for (const [k, v] of Object.entries(x?.drafts || {})) {
    if (!k.startsWith(key) || k.startsWith(key + 'dm:') || k.length > 900)
      continue
    const text = typeof v === 'string' ? v : v?.text
    if (typeof text === 'string' && text.length <= 8000) drafts[k] = { text }
  }
  return { ...prefs, drafts }
}
async function run(c, r) {
  check(
    c.deviceSeed && !c.route.independent && !c.delegate,
    'Use a desktop or Android primary connection',
  )
  const { allowed, current } = await c.request('devices', { action: 'list' })
  if (r.action === 'workspace')
    return require('./workspace-sync.cjs').configure(c, r.enable)
  if (r.action === 'status') return !!c.db.get('autoSync:' + c.key)
  if (r.action === 'details') return details(c)
  if (r.action === 'now') {
    check(c.db.get('autoSync:' + c.key), 'Enable automatic sync first')
    queue(c, r.data, true)
    await receive(c)
    await flush(c)
    return details(c)
  }
  if (r.action === 'auto') {
    check(!r.enable || allowed.includes(current), 'Approve both devices first')
    c.db.set('autoSync:' + c.key, !!r.enable)
    if (!r.enable) {
      clearTimeout(c.syncTimer)
      c.db.del('pendingSync:' + c.key)
      c.db.del('syncBase:' + c.key)
    } else queue(c, r.data)
    return !!r.enable
  }
  check(
    current === id(c.deviceSeed) && allowed.includes(current),
    'Enable approved devices first',
  )
  if (r.action === 'send') {
    const data = clean(c.key, r.data)
    check(bytes(data).length < 300000, 'Too many drafts to sync at once')
    check(
      allowed.includes(r.target) && r.target !== current,
      'Choose an approved destination',
    )
    const packet = seal(c.deviceSeed, c.key, c.me, 'devices', '', [r.target], {
      time: Date.now(),
      data,
    })
    return c.request('devices', { action: 'send', packet, target: r.target })
  }
  const { packet } = await c.request('devices', { action: 'get' })
  check(
    packet &&
      allowed.includes(packet.data.author) &&
      packet.data.room === c.me &&
      packet.data.kind === 'devices',
    'No sync from an approved device',
  )
  const value = open(c.deviceSeed, c.key, packet)
  return {
    from: packet.data.author,
    time: value.time,
    data: clean(c.key, value.data),
  }
}
function details(c) {
  return {
    workspace: require('./workspace-sync.cjs').enabled(c),
    pending: !!c.db.get('pendingSync:' + c.key),
    sent: c.db.get('sentSync:' + c.key),
    received: c.db.get('lastSync:' + c.key),
  }
}
function enabled(c) {
  return (
    c?.deviceSeed &&
    !c.closed &&
    !c.route.independent &&
    c.db.get('autoSync:' + c.key)
  )
}
function schedule(c, delay = 1400) {
  clearTimeout(c.syncTimer)
  if (
    !enabled(c) ||
    c.delegate ||
    c.status !== 'Connected' ||
    !c.db.get('pendingSync:' + c.key)
  )
    return
  c.syncTimer = setTimeout(
    () =>
      flush(c).catch((e) => {
        if (enabled(c)) {
          c.emit('warning', 'Device sync paused · ' + e.message)
          schedule(c, 30000)
        }
      }),
    delay,
  )
  c.syncTimer.unref?.()
}
function queue(c, prefs, force = false) {
  if (!enabled(c)) return
  const data = clean(c.key, prefs)
  if (bytes(data).length >= 300000) {
    c.db.del('pendingSync:' + c.key)
    c.emit('warning', 'Too many drafts to sync at once')
    return
  }
  const key = 'pendingSync:' + c.key
  const prior = c.db.get(key) || c.db.get('syncBase:' + c.key)
  if (!force && JSON.stringify(prior) === JSON.stringify(data)) return
  c.db.set(key, data)
  schedule(c)
}
async function flush(c) {
  if (c.syncWork) return c.syncWork
  clearTimeout(c.syncTimer)
  const slot = 'pendingSync:' + c.key
  c.syncWork = (async () => {
    while (enabled(c) && !c.delegate && c.status === 'Connected') {
      const data = c.db.get(slot)
      if (!data) return
      const { allowed, current } = await c.request('devices', {
        action: 'list',
      })
      check(
        allowed.includes(current) && allowed.length > 1,
        'Approve both devices first',
      )
      for (const target of allowed) {
        if (!enabled(c) || c.delegate) return
        if (target !== current) await run(c, { action: 'send', target, data })
      }
      if (!enabled(c)) return
      c.db.set('syncBase:' + c.key, data)
      c.db.set('sentSync:' + c.key, Date.now())
      if (JSON.stringify(c.db.get(slot)) === JSON.stringify(data))
        c.db.del(slot)
    }
  })()
  try {
    await c.syncWork
  } finally {
    c.syncWork = null
  }
}
// Protect fields edited locally since the last acknowledged snapshot.
// Drafts merge independently so editing one room doesn't freeze the rest.
function merge(base, local, remote) {
  const result = { ...local, drafts: { ...local.drafts } }
  for (const [k, v] of Object.entries(remote)) {
    if (k !== 'drafts' && local[k] === base?.[k]) result[k] = v
  }
  for (const [k, v] of Object.entries(remote.drafts)) {
    if (local.drafts[k]?.text === base?.drafts?.[k]?.text) result.drafts[k] = v
  }
  return result
}
async function receive(c) {
  if (!enabled(c) || c.delegate || c.status !== 'Connected') return
  try {
    const msg = await run(c, { action: 'get' })
    const slot = 'lastSync:' + c.key
    if (
      !enabled(c) ||
      c.delegate ||
      !Number.isSafeInteger(msg.time) ||
      msg.time <= (c.db.get(slot) || 0) ||
      msg.time > Date.now() + 60000
    )
      return
    const pending = c.db.get('pendingSync:' + c.key)
    const base = c.db.get('syncBase:' + c.key)
    const data = pending ? merge(base, pending, msg.data) : msg.data
    if (bytes(data).length >= 300000) return
    c.db.set(slot, msg.time)
    if (pending) c.db.set('pendingSync:' + c.key, data)
    c.db.set('syncBase:' + c.key, {
      ...base,
      ...msg.data,
      drafts: { ...base?.drafts, ...msg.data.drafts },
    })
    c.emit('syncPrefs', data)
  } catch {
  } finally {
    schedule(c)
  }
}
module.exports = { run, clean, receive, queue }
