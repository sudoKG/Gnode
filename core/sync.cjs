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
    if (!k.startsWith(key) || k.length > 900) continue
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
  if (r.action === 'status') return !!c.db.get('autoSync:' + c.key)
  if (r.action === 'auto') {
    check(!r.enable || allowed.includes(current), 'Approve both devices first')
    c.db.set('autoSync:' + c.key, !!r.enable)
    if (!r.enable) clearTimeout(c.syncTimer)
    else queue(c, r.data)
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
function queue(c, prefs) {
  if (!c?.deviceSeed || c.closed || !c.db.get('autoSync:' + c.key)) return
  const data = clean(c.key, prefs),
    text = JSON.stringify(data)
  if (text === c.sentSync) return
  clearTimeout(c.syncTimer)
  c.syncTimer = setTimeout(async () => {
    if (c.closed || c.delegate || c.status !== 'Connected') return
    try {
      const { allowed, current } = await c.request('devices', {
        action: 'list',
      })
      for (const target of allowed)
        if (target !== current) await run(c, { action: 'send', target, data })
      c.sentSync = text
    } catch (e) {
      c.emit('warning', 'Device sync paused · ' + e.message)
    }
  }, 1400)
  c.syncTimer.unref?.()
}
async function receive(c) {
  if (!c.deviceSeed || !c.db.get('autoSync:' + c.key) || c.delegate || c.closed)
    return
  try {
    const msg = await run(c, { action: 'get' })
    const slot = 'lastSync:' + c.key
    if (
      c.closed ||
      !msg.time ||
      msg.time <= (c.db.get(slot) || 0) ||
      msg.time > Date.now() + 60000 ||
      !c.db.get('autoSync:' + c.key)
    )
      return
    clearTimeout(c.syncTimer)
    c.db.set(slot, msg.time)
    c.sentSync = JSON.stringify(msg.data)
    c.emit('syncPrefs', msg.data)
  } catch {}
}
module.exports = { run, clean, receive, queue }
