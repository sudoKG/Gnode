import Client from '../core/client.cjs'
import { id, check } from '../core/crypto.cjs'
import { parse } from './transport.cjs'
import directory from '../core/directory.cjs'
import unread from '../core/unread.cjs'
import direct from '../core/direct.cjs'
import accounts from '../core/accounts.cjs'
import { shouldAlert } from '../core/notifications.cjs'
import { mentioned } from '../core/roles.cjs'
import { reorder } from '../core/order.cjs'
import QRCode from 'qrcode'
export function member(info, emit) {
  const { identity, routes } = info
  const me = id(identity.seed)
  const clients = new Map(),
    store = new Map(),
    seen = new Set()
  const db = {
    get: (key) => store.get(key),
    set: (key, val) => store.set(key, val),
    del: (key) => store.delete(key),
    rows: () => [],
    remove(scope, uid) {
      if (scope.startsWith('return:'))
        clients.get(scope.slice(7))?.pool.pending.delete(uid)
    },
    append(k, uid) {
      if (seen.has(k + uid)) return false
      seen.add(k + uid)
      return true
    },
  }
  const prefs = {
    mode: 'standard',
    internet: true,
    alerts: true,
    theme: 'dark',
    ...info.prefs,
  }
  let version = 0,
    timer,
    lastDM
  const state = () => ({
    me,
    version,
    profile: identity.profile,
    prefs,
    lastDM,
    accounts: [],
    linking: {},
    unread: unread.counts(clients, prefs.blocked),
    activity: require('../core/activity.cjs').collect(clients, prefs),
    inbox: direct.inbox(clients, prefs.blocked),
    networks: routes.map((r) => {
      const c = clients.get(r.key)
      return {
        key: r.key,
        community: r.key === directory.COMMUNITY,
        label:
          r.key === directory.COMMUNITY
            ? directory.NAME
            : r.publicName || 'Invited Network',
        lastChannel: r.lastChannel,
        publicDht: true,
        local: false,
        pool: {
          mesh: c?.pool.mesh.report(),
          webHosts:
            r.webHosts?.expires > Date.now() ? r.webHosts.hosts.length : 0,
        },
        meta: c?.meta,
        status: c?.status || 'Offline',
        connectedAt: c?.connectedAt,
        pending: c?.pending.length || 0,
        via: c?.via,
        error:
          c?.error ||
          (c?.delegate && c.status !== 'Connected'
            ? 'Connecting through a member host…'
            : !c?.meta
              ? 'Waiting for a primary or authorized member host with web access.'
              : ''),
      }
    }),
  })
  function update() {
    version++
    if (!timer)
      timer = setTimeout(() => {
        timer = null
        emit('state', state())
      }, 45)
  }
  function save() {
    info.save()
    update()
  }
  function remove(key) {
    const i = routes.findIndex((r) => r.key === key)
    if (i < 0) return
    clients.get(key)?.stop()
    clients.delete(key)
    for (const id of seen) if (id.startsWith('client:' + key)) seen.delete(id)
    for (const k of store.keys()) if (k.endsWith(key)) store.delete(k)
    routes.splice(i, 1)
    if (key === directory.COMMUNITY) info.communityLeft = true
    save()
  }
  function connect(r) {
    const c = new Client(db, identity.seed, identity.profile, r, prefs)
    clients.set(r.key, c)
    c.on('readSaved', () => {
      r.readMarks = c.reads.snapshot()
      info.save()
    })
    c.revision = identity.revision
    directory.attach(c, clients)
    c.on('change', () => {
      if (c.status === 'Connected' && !c.delegate && r.code) {
        delete r.code
        info.save()
      }
      update()
    })
    c.on('joinedPublic', save)
    c.on('webHosts', save)
    c.on('profile', (p, revision) => {
      accounts.update(db, identity, clients, p, revision)
      save()
    })
    c.on('left', () => remove(r.key))
    for (const type of ['signal', 'activity', 'typing', 'warning'])
      c.on(type, (data) => emit(type, { key: r.key, data }))
    c.on('message', (m) => {
      if (
        m.author === me ||
        prefs.blocked?.includes(m.author) ||
        c.status !== 'Connected'
      )
        return
      const ping = mentioned(m, me)
      const tone =
        shouldAlert(prefs, r.key, m.room, ping) &&
        identity.profile.presence !== 'busy'
          ? ping
            ? (prefs.mentionTone ?? 'prism')
            : (prefs.messageTone ?? 'bubble')
          : null
      emit('incoming', { room: m.room, key: r.key, ping, tone })
    })
    c.start()
  }
  for (const route of routes) connect(route)
  return async (op, a = {}) => {
    const c = clients.get(a.key)
    switch (op) {
      case 'webMesh':
        return c.pool.mesh.configure(a.enabled)
      case 'state':
        return state()
      case 'ownMessages': {
        const result = []
        for (const c of clients.values()) {
          for (const m of c.messages.values()) {
            if (m.author !== me || m.deleted) continue
            result.push({
              network: c.key,
              room: m.room,
              id: m.id,
              time: m.time,
              text: m.text,
              attachment: m.file?.name,
            })
          }
        }
        return result.sort((a, b) => a.time - b.time)
      }
      case 'markRead':
        return unread.mark(clients, a.account, a.key, a.room, a.last)
      case 'rememberChannel':
        if (c && a.room.startsWith('dm:')) lastDM = { key: a.key, room: a.room }
        else if (c) c.route.lastChannel = a.room
        return
      case 'qr':
        return QRCode.toDataURL(a.text)
      case 'directory':
        return directory.browse(clients)
      case 'join':
      case 'joinPublic': {
        if (op === 'join' && a.link.trim().startsWith('gnode://join/s1_'))
          throw Error(
            'Use the full invite on Web or open the short link in the app.',
          )
        const r =
          op === 'join'
            ? parse(a.link.trim())
            : { ...directory.route(a.key, false, a.card), publicName: a.name }
        const existing = clients.get(r.key)
        if (existing) {
          if (existing.status === 'Connected') return r.key
          remove(r.key)
        }
        check(routes.length < 32, 'Network limit reached')
        if (r.key === directory.COMMUNITY) info.communityLeft = false
        routes.push(r)
        connect(r)
        save()
        emit('state', state())
        return r.key
      }
      case 'leaveNetwork':
        await c.request('leave')
        remove(a.key)
        return
      case 'forget':
        remove(a.key)
        return
      case 'prefs': {
        for (const k of [
          'theme',
          'size',
          'accent',
          'compact',
          'reduced',
          'alerts',
          'folders',
          'missed',
          'mutedUntil',
          'streamer',
          'networkAlerts',
          'channelAlerts',
          'dmAlerts',
          'muted',
          'blocked',
          'saved',
          'friends',
          'favorites',
          'messageTone',
          'mentionTone',
          'voiceSounds',
          'width',
          'fps',
          'callMedia',
          'ice',
          'turnUser',
          'turnPass',
        ])
          if (Object.hasOwn(a, k)) prefs[k] = a[k]
        info.prefs = prefs
        save()
        return
      }
      case 'profile':
        accounts.update(db, identity, clients, a)
        save()
        return
      case 'orderNetworks':
        routes.splice(
          0,
          routes.length,
          ...reorder(routes, a.id, a.target, a.after, (r) => r.key),
        )
        save()
        return
      case 'earlier':
        c?.history(a.room, true)
        update()
        return
      case 'searchNetwork':
        return require('../core/chat-tools.cjs').results(c, a.q, prefs)
      case 'messages': {
        if (!c) return { items: [], total: 0 }
        const rows = a.room.startsWith('dm:')
          ? direct.history(clients, a.room)
          : [...c.timeline(a.room), ...c.outbox()]
        const items = rows.filter(
          (x) =>
            x.room === a.room &&
            (!a.thread || x.id === a.thread || x.reply === a.thread) &&
            !prefs.blocked?.includes(x.author) &&
            (!a.pins || x.pin) &&
            (!a.saved || prefs.saved?.includes(x.id)) &&
            (!a.q || require('../core/chat-tools.cjs').search(x, a.q, c.meta)),
        )
        const earlier =
          !a.q && !a.thread && !a.pins && !a.saved && items.length <= a.limit
            ? c.history(a.room)
            : undefined
        return {
          readEdge: unread.edge(clients, c.key, a.room),
          items: items.slice(-a.limit),
          total: items.length,
          earlier,
        }
      }
      case 'request':
        return c.request(a.op, a.args)
      case 'send':
        return c.post(a.room, a.body, a.kind, a.ref)
      case 'signal':
        return c.signal(a.room, a.to, a.value)
      case 'pending':
        if (a.discard)
          c.pending = c.pending.filter((p) => p.event.data.uid !== a.uid)
        else
          for (const p of c.pending)
            if (p.event.data.uid === a.uid) delete p.failed
        c.savePending()
        c.flush()
        return
      default:
        throw Error('This action requires the desktop app.')
    }
  }
}
