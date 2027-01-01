// Account-wide sync is a separate, explicit permission on a pair of devices.
// The Network only stores the latest sealed snapshot per sender. Membership
// hints use authenticated DHT keys, never local addresses or bearer invites.
const { check, id, isKey, bytes, seal, open } = require('./crypto.cjs')
const { contacts } = require('./accounts.cjs')
const slot = (c) => 'workspace:' + c.key
const enabled = (c) =>
  !!(c.deviceSeed && !c.closed && c.workspace && c.db.get(slot(c))?.length)
function left(c) {
  c.db.set('declined:' + c.key, true)
}
function build(c) {
  const { clients, prefs, hosts } = c.workspace
  const routes = []
  for (const p of clients.values()) {
    if (
      !p.meta?.members?.[c.me] ||
      p.status === 'Denied' ||
      p.route.independent
    )
      continue
    if (!(
      hosts.get(p.key)?.opts.internet ||
      (p.route.publicDht && p.prefs.internet)
    ))
      continue
    routes.push({ key: p.key, after: p.after || 0 })
  }
  const settings = prefs()
  const drafts = {},
    prior = c.db.get('draftTimes') || {}
  let remaining = 120000,
    changed = false
  for (const [key, value] of Object.entries(settings.drafts || {})) {
    const text = typeof value === 'string' ? value : value?.text
    if (!validDraft(key, text, c.me)) continue
    if (prior[key]?.text !== text) {
      prior[key] = { text, time: Date.now() }
      changed = true
    }
  }
  if (changed) c.db.set('draftTimes', prior)
  for (const [k, v] of Object.entries(prior).sort(
    (a, b) => b[1].time - a[1].time,
  )) {
    if (!Object.hasOwn(settings.drafts || {}, k)) continue
    remaining -= bytes(v).length + bytes(k).length
    if (remaining < 0) break
    drafts[k] = v
  }
  const { drafts: unused, ...prefsOnly } = require('./sync.cjs').clean(
    c.key,
    settings,
  )
  const stamps = c.db.get('spacePrefs') || {}
  let dirty = false
  for (const [key, v] of Object.entries(prefsOnly)) {
    if (stamps[key]?.value === v) continue
    stamps[key] = { value: v, time: Date.now(), device: id(c.deviceSeed) }
    dirty = true
  }
  if (dirty) c.db.set('spacePrefs', stamps)
  return {
    routes,
    ...contacts(c.db.get('friendLinks'), c.me),
    drafts,
    prefs: prefsOnly,
    stamps,
  }
}
function validDraft(k, text, me) {
  return (
    k.length <= 900 &&
    typeof text === 'string' &&
    text.length <= 8000 &&
    (k.startsWith('dm:')
      ? k.slice(3).split(',').includes(me)
      : isKey(k.slice(0, 43)) && k.length > 43)
  )
}
async function apply(c, data) {
  const w = c.workspace
  const { friends = [] } = contacts(data.friends, c.me)
  for (const f of friends) {
    if (c.friends.blocked(f) || (!f.group && c.friends.friend(f.user))) continue
    if (c.friends.add(f)) c.friends.save()
  }
  for (const r of data.routes.slice(0, 32)) {
    if (!enabled(c)) return
    if (
      !isKey(r.key) ||
      w.clients.has(r.key) ||
      c.db.get('declined:' + r.key) ||
      (r.key === require('./directory.cjs').COMMUNITY &&
        c.db.get('communityLeft'))
    )
      continue
    await w.join({
      key: r.key,
      hosts: [],
      publicDht: true,
      internet: true,
      historyThrough:
        Number.isSafeInteger(r.after) && r.after > 0 ? r.after : 0,
    })
  }
  if (!enabled(c)) return
  const clean = require('./sync.cjs').clean(c.key, data.prefs)
  const prior = c.db.get('draftTimes') || {}
  const localSettings = w.prefs()
  const local = localSettings.drafts || {}
  const stamps = c.db.get('spacePrefs') || {}
  for (const [k, value] of Object.entries(clean)) {
    if (k === 'drafts') continue
    const remote = data.stamps?.[k],
      old = stamps[k]
    if (
      !Number.isSafeInteger(remote?.time) ||
      !isKey(remote.device) ||
      remote.time > Date.now() + 60000 ||
      localSettings[k] !== old?.value ||
      remote.time < (old?.time || 0) ||
      (remote.time === old?.time && remote.device <= old.device)
    )
      delete clean[k]
    else stamps[k] = { time: remote.time, device: remote.device, value }
  }
  c.db.set('spacePrefs', stamps)
  for (const [k, v] of Object.entries(data.drafts || {})) {
    if (
      !validDraft(k, v?.text, c.me) ||
      !Number.isSafeInteger(v.time) ||
      v.time > Date.now() + 60000 ||
      v.time <= (prior[k]?.time || 0)
    )
      continue
    const actual = typeof local[k] === 'string' ? local[k] : local[k]?.text
    if (actual !== undefined && actual !== prior[k]?.text) continue
    prior[k] = { text: v.text, time: v.time }
    clean.drafts[k] = { text: v.text }
  }
  c.db.set('draftTimes', prior)
  c.emit('syncPrefs', clean)
}
function schedule(c, delay = 1000) {
  clearTimeout(c.workspaceTimer)
  if (!enabled(c)) return
  c.workspaceTimer = setTimeout(
    () =>
      tick(c).catch((e) => {
        if (enabled(c)) c.emit('warning', 'Account sync paused · ' + e.message)
      }),
    delay,
  )
  c.workspaceTimer.unref?.()
}
async function tick(c) {
  if (!enabled(c) || c.spaceBusy) return
  c.spaceBusy = true
  const stream = c.s
  const live = () =>
    enabled(c) && c.s === stream && c.status === 'Connected' && !c.delegate
  try {
    if (!live()) return
    const serialize = (data) =>
      JSON.stringify({ ...data, routes: data.routes.map((r) => r.key).sort() })
    const snapshot = build(c),
      json = serialize(snapshot)
    if (json === c.lastWorkspace && !c.spaceRead) return
    c.spaceRead = false
    const { allowed, current } = await c.request('devices', { action: 'list' })
    if (!live()) return
    check(
      current === id(c.deviceSeed) && allowed.includes(current),
      'Reapprove this device',
    )
    const targets = allowed.filter(
      (k) => k !== current && c.db.get(slot(c)).includes(k),
    )
    for (const source of targets) {
      if (!live()) return
      const seen = 'workspaceSeen:' + c.key + ':' + source
      const { packet } = await c.request('devices', {
        action: 'workspaceGet',
        source,
        after: c.db.get(seen) || 0,
      })
      if (!live() || !packet) continue
      const d = packet.data
      check(
        d.author === source &&
          d.kind === 'workspace' &&
          d.room === c.me &&
          d.boxes?.[current],
      )
      const value = open(c.deviceSeed, c.key, packet)
      check(
        Number.isSafeInteger(value.time) && value.time <= Date.now() + 60000,
      )
      if (value.time <= (c.db.get(seen) || 0)) continue
      await apply(c, value.data)
      c.db.set(seen, value.time)
    }
    if (!live() || !targets.length) return
    const data = build(c),
      next = serialize(data)
    if (c.lastWorkspace === next) return
    check(bytes(data).length < 260000, 'Sync snapshot too large')
    const time = Math.max(
      Date.now(),
      (c.db.get('workspaceSent:' + c.key) || 0) + 1,
    )
    const packet = seal(c.deviceSeed, c.key, c.me, 'workspace', '', targets, {
      time,
      data,
    })
    await c.request('devices', { action: 'workspacePut', packet, time })
    if (live()) {
      c.lastWorkspace = next
      c.db.set('workspaceSent:' + c.key, time)
    }
  } catch (e) {
    c.spaceRead = true
    throw e
  } finally {
    c.spaceBusy = false
    schedule(c, c.powerMode === 'save' ? 60000 : 12000)
  }
}
function notify(c) {
  c.spaceRead = true
  schedule(c, 400)
}
async function configure(c, enable) {
  check(
    c.workspace && c.deviceSeed && !c.delegate,
    'Use an updated native primary connection',
  )
  const { allowed, current } = await c.request('devices', { action: 'list' })
  const targets = allowed.filter((k) => k !== current)
  check(
    !enable || (allowed.includes(current) && targets.length),
    'Approve both devices first',
  )
  c.db.set(slot(c), enable ? targets : [])
  c.lastWorkspace = null
  notify(c)
  if (!enable) await c.request('devices', { action: 'workspaceClear' })
  return enabled(c)
}
module.exports = { build, apply, left, enabled, configure, notify, tick }
