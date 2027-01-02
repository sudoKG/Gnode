const { mentioned } = require('../core/roles.cjs')
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  desktopCapturer,
  safeStorage,
  dialog,
  Notification,
  clipboard,
  session,
  protocol,
  shell,
} = require('electron')
const path = require('node:path'),
  fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const QR = require('qrcode')
const Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const {
  newSeed,
  decode,
  id,
  check,
  protect,
  restore,
} = require('../core/crypto.cjs')
const { address } = require('../core/transport.cjs')
const shortLinks = require('../core/short-links.cjs')
const { profile } = require('../core/rules.cjs')
const direct = require('../core/direct.cjs')
const directory = require('../core/directory.cjs')
const accounts = require('../core/accounts.cjs')
const Linking = require('../core/link.cjs')
// A separate standard origin lets the nested YouTube embed use its own
// storage without giving the remote player scripts access to file: or Gnode.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gnode-player',
    privileges: { standard: true, secure: true },
  },
])
const page = pathToFileURL(path.join(__dirname, '../dist/index.html')).href
const icon = path.join(__dirname, '../dist/icon.png')
const GifSearch = require('../core/gifs.cjs')
const gifs = new GifSearch()
const platform =
  process.platform === 'linux' && process.env.APPIMAGE
    ? 'appimage'
    : process.platform
const updates = require('../core/updates.cjs').updateChecker(platform)
const isolated = !app.isPackaged && process.env.GNODE_TEST_DIR
const customDir = app.commandLine.getSwitchValue('user-data-dir')
if (!customDir || isolated)
  app.setPath(
    'userData',
    isolated || path.join(app.getPath('appData'), 'gnode-desktop'),
  )
const folder = app.getPath('userData')
fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
app.setPath('sessionData', folder)
let win,
  tray,
  vault,
  recovery,
  accountChoices,
  switching,
  db,
  identity,
  prefs,
  lastDM,
  networks,
  timer,
  quitting,
  capture,
  version = 0
const clients = new Map(),
  hosts = new Map()
const gameMonitor = require('./game-activity.cjs').monitor(clients, update)
let shareGame = false
function applyGame() {
  gameMonitor.enable(
    shareGame &&
      !!identity &&
      identity.profile.presence !== 'invisible' &&
      prefs.mode === 'standard' &&
      !isolated,
  )
}
const testEndpoint =
  isolated &&
  process.env.GNODE_DISC &&
  /^http:\/\/127\.0\.0\.1:\d+\/app\/connect\.php$/.test(
    process.env.GNODE_WEB_TEST_ENDPOINT,
  )
    ? process.env.GNODE_WEB_TEST_ENDPOINT
    : undefined
const WebAccess = require('../core/web-access.cjs')
const webEnabled = () =>
  prefs.webMembers === true &&
  prefs.mode === 'standard' &&
  prefs.internet !== false
const access = new WebAccess(
  { get: (key) => hosts.get(key) || WebAccess.standby(clients.get(key)) },
  emit,
  (h) => !switching && !quitting && webEnabled() && h.opts.internet,
  testEndpoint,
)
const linking = new Linking(update, () =>
  accounts.bundle(identity, networks, hosts, clients, db),
)
let deepLink = process.argv.find((x) => x.startsWith('gnode://')) || ''
// Match the sidebar and foreground used by the renderer, including at startup.
function titleBarColors(theme) {
  if (theme === 'light') return { color: '#f3f6fa', symbolColor: '#161e2a' }
  if (theme === 'contrast') return { color: '#000000', symbolColor: '#ffffff' }
  return { color: '#12151b', symbolColor: '#f3f6fb' }
}
function applyWindowTheme() {
  if (process.platform !== 'win32' || !win || win.isDestroyed()) return
  const colors = titleBarColors(prefs.theme)
  win.setTitleBarOverlay(colors)
  win.setBackgroundColor(colors.color)
}
function emit(chan, data) {
  if (win && !win.isDestroyed()) win.webContents.send(chan, data)
}
function flushState() {
  clearTimeout(timer)
  timer = null
  if (!quitting && !switching) {
    access.prune()
    emit('state', state())
  }
}
function update() {
  if (quitting || switching) return
  if (!timer) timer = setTimeout(flushState, 45)
}
let friends
const allChats = () => friends?.all(clients) || clients
const friendPrefs = () => ({ ...prefs, isolated: !!(isolated || customDir) })
function openFriends() {
  friends =
    identity &&
    new (require('../core/friends.cjs'))(
      db,
      identity,
      watch,
      friendPrefs(),
      update,
    )
}
function state() {
  return {
    me: identity && id(identity.seed),
    accounts: accountChoices,
    linking: linking.state,
    friendCode: friends?.code.state,
    groupInvites: friends?.groups.list(),
    mail: friends?.mail.state,
    profile: identity?.profile,
    gameActivity:
      process.platform === 'win32'
        ? { enabled: shareGame, title: gameMonitor.current() }
        : undefined,
    prefs,
    deepLink,
    version,
    lastDM,
    unread: require('../core/unread.cjs').counts(allChats(), prefs.blocked),
    activity: require('../core/activity.cjs').collect(allChats(), prefs),
    inbox: direct.inbox(allChats(), prefs.blocked),
    networks: networks.map((n) => {
      const c = clients.get(n.route.key),
        h = hosts.get(n.route.key)
      return {
        key: n.route.key,
        lastChannel: n.lastChannel,
        community: n.route.key === directory.COMMUNITY,
        label:
          n.route.key === directory.COMMUNITY
            ? directory.NAME
            : n.route.publicName,
        local: !!n.options,
        listenWeb: webEnabled() && !!(h?.opts.internet || WebAccess.standby(c)),
        pool: c?.pool.report,
        port: h?.opts.port,
        publicDht: n.route.publicDht,
        bridge: n.route.bridge,
        relayReady: h?.relayReady,
        discoveryError: h?.discoveryError,
        announced: h?.announced,
        fault: h?.fault,
        meta: c?.meta,
        status: c?.status || 'Offline',
        connectedAt: c?.connectedAt,
        via: c?.via,
        error: c?.error || n.error,
        pending: c?.pending.length || 0,
      }
    }),
  }
}
function load() {
  gameMonitor.enable(false)
  db = accounts.active(vault)
  accountChoices = accounts.list(vault)
  lastDM = db.get('lastDM')
  identity = db.get('identity')
  prefs = db.get('prefs') || {
    mode: 'standard',
    tray: true,
    alerts: true,
    size: '15',
    fps: '30',
    width: '1920',
  }
  // Existing profiles without a preference inherit the default. Preserve explicit opt-outs.
  prefs.webMembers ??= true
  shareGame = process.platform === 'win32' && db.get('gameSharing') === true
  applyGame()
  access.endpoint = testEndpoint || WebAccess.gateway(prefs.gateway)
  networks = db.get('networks') || []
  applyWindowTheme()
}
function save() {
  db.set('networks', networks)
  update()
}
function connect(n) {
  const key = n.route.key
  const local = hosts.get(key)
  const route = local
    ? { key, hosts: [{ host: '127.0.0.1', port: local.opts.port }] }
    : n.route
  const c = new Client(
    db,
    identity.seed,
    identity.profile,
    route,
    local
      ? {}
      : {
          ...prefs,
          internet: prefs.mode === 'standard' && (n.internet ?? prefs.internet),
        },
  )
  c.workspace = {
    clients,
    hosts,
    prefs: () => prefs,
    join(route) {
      if (
        clients.get(key) !== c ||
        quitting ||
        prefs.mode !== 'standard' ||
        prefs.internet === false ||
        networks.length >= 32 ||
        networks.some((n) => n.route.key === route.key)
      )
        return
      const n = { route, internet: true }
      networks.push(n)
      connect(n)
      save()
      update()
    },
  }
  c.friends = friends
  clients.set(key, c)
  directory.attach(c, clients)
  c.on('joinedPublic', () => {
    if (clients.get(key) === c) save()
  })
  c.on('left', () => {
    if (!hosts.has(key) && clients.get(key) === c) removeMembership(key, c)
  })
  c.revision = identity.revision
  c.on('profile', (p, revision) => {
    if (clients.get(key) === c && revision > (identity.revision || 0)) {
      accounts.update(db, identity, clients, p, revision)
      applyGame()
      update()
    }
  })
  c.on('syncPrefs', (data) => {
    if (clients.get(key) !== c) return
    prefs = { ...prefs, ...data, drafts: { ...prefs.drafts, ...data.drafts } }
    db.set('prefs', prefs)
    applyWindowTheme()
    emit('syncedDrafts', data.drafts)
    update()
  })
  watch(c)
  c.start()
}
function watch(c) {
  const key = c.key
  c.on('change', () => {
    if (clients.get(c.key) === c) gameMonitor.refresh(c)
    version++
    update()
  })
  for (const type of ['signal', 'voiceSwitch', 'typing', 'warning', 'activity'])
    c.on(type, (data) => emit(type, { key, data }))
  c.on('message', (m) => {
    if (m.author === c.me || prefs.blocked?.includes(m.author)) return
    const ping = mentioned(m, c.me)
    const alert =
      c.status === 'Connected' &&
      identity.profile.presence !== 'busy' &&
      require('../core/notifications.cjs').shouldAlert(prefs, key, m.room, ping)
    const tone = alert
      ? ping
        ? (prefs.mentionTone ?? 'prism')
        : (prefs.messageTone ?? 'bubble')
      : null
    emit('incoming', { key, room: m.room, time: m.time, tone, ping })
    if (alert && !win.isFocused()) {
      const a = new Notification({
        silent: true,
        title: prefs.discreet ? 'gnode' : c.meta.name,
        body: prefs.discreet
          ? 'New message'
          : (c.meta.members[m.author]?.name || 'Member') +
            (mentioned(m, c.me) ? ' mentioned you' : ' sent a message'),
        icon,
      })
      a.on('click', () => {
        showWindow()
        emit('jump', { key, room: m.room })
      })
      a.show()
    }
  })
}
async function start(n) {
  if (n.options) {
    const h = new Host(db, n.options)
    h.setWebMembers(webEnabled() && !!n.options.internet)
    if (prefs.mode === 'standard')
      directory.preparePrimary(
        h,
        () =>
          'data:image/webp;base64,' +
          fs.readFileSync(
            path.join(__dirname, '../dist/community.webp'),
            'base64',
          ),
      )
    try {
      await h.start()
    } catch (e) {
      n.error = 'Host port unavailable. Close other instances and restart.'
      update()
      return
    }
    hosts.set(h.key, h)
    // Local operator opt-in on initial launch only. Never accept this via
    // invites, renderer IPC, shell links, or a second-instance command.
    if (process.env.GNODE_ENROLL_TEST_ROSTER === h.key && identity) {
      delete process.env.GNODE_ENROLL_TEST_ROSTER
      let status
      try {
        const added = require('../core/load-accounts.cjs').enroll(
          h,
          id(identity.seed),
        )
        const saved = db.get(h.scope)
        const names = Object.values(saved.members)
          .filter(require('../core/capacity.cjs').parked)
          .map((p) => p.name)
        check(
          names.length === 1000 &&
            new Set(names).size === 1000 &&
            saved.owner === id(identity.seed),
        )
        status = {
          added,
          retained: names.length,
          unique: new Set(names).size,
          ownerVerified: true,
          port: h.opts.port,
        }
      } catch {
        status = {
          error:
            'Enrollment failed. Check that the active account owns this primary.',
        }
      }
      try {
        fs.writeFileSync(
          path.join(folder, 'test-roster-result.json'),
          JSON.stringify(status),
          { mode: 0o600 },
        )
      } catch {}
    }
    h.onRouting = update
    n.route = h.route()
    save()
  }
  connect(n)
}
function addCommunity() {
  // Disposable test profiles must never contact the real Community.
  if (
    !identity ||
    isolated ||
    customDir ||
    prefs.mode !== 'standard' ||
    prefs.internet === false
  )
    return
  const route = directory.automatic(db, networks)
  if (!route) return
  const n = { route, internet: true }
  networks.push(n)
  save()
  return n
}
function removeMembership(key, c) {
  require('../core/workspace-sync.cjs').left(c)
  friends?.leaving(c)
  db.del(c.pool.mesh.slot)
  db.del(c.pool.mesh.pendingSlot)
  if (key === directory.COMMUNITY) db.set('communityLeft', true)
  clients.delete(key)
  networks = networks.filter((n) => n.route.key !== key)
  save()
  c.stop().catch(() => {})
}
async function init() {
  load()
  openFriends()
  addCommunity()
  for (const n of networks) await start(n)
  update()
}
// Device backups cannot grant automatic writes to a folder or transfer
// the device's phrase lock or scheduled backup key.
function portableDevice(snapshot) {
  snapshot.items = snapshot.items.filter(
    ([k]) =>
      typeof k === 'string' &&
      !/(^|:)(deviceSeed|mesh|meshWaiting):/.test(k) &&
      k !== 'recovery' &&
      !k.endsWith(':recovery'),
  )
  return snapshot
}
let hotkey = ''
function releaseTalkKey() {
  if (hotkey) require('electron').globalShortcut.unregister(hotkey)
  hotkey = ''
}
async function command(_event, op, a = {}) {
  if (quitting) {
    if (op === 'messages') return { items: [], total: 0 }
    return
  }
  check(!switching || op === 'state', 'Switching accounts')
  const c = clients.get(a.key) || friends?.channels.get(a.key)
  if (c?.route.independent) {
    check(
      [
        'messages',
        'trustPeer',
        'markRead',
        'signal',
        'media',
        'request',
        'send',
        'pending',
        'reading',
        'rememberChannel',
        'earlier',
      ].includes(op),
      'Choose a Network first',
    )
    check(!friends.blocked(c.contact), 'Member blocked')
  }
  switch (op) {
    case 'talkKey': {
      releaseTalkKey()
      if (!a.keyName) return
      check(
        prefs.ptt && a.keyName === prefs.talkKey && /^F[6-9]$/.test(a.keyName),
        'Choose a talk key in Voice settings',
      )
      check(
        require('electron').globalShortcut.register(a.keyName, () =>
          emit('talkPulse', true),
        ),
        'Shortcut is already in use. Use right Ctrl while focused.',
      )
      hotkey = a.keyName
      return true
    }
    case 'courier':
      return friends.mail.configure(a)
    case 'trustPeer':
      return friends.authorize(a)
    case 'friendCode':
      return friends.code.run(a)
    case 'directGroup':
      return friends.groups.run(a)
    case 'gif':
      check(
        identity && prefs.mode === 'standard' && prefs.internet !== false,
        'GIF search requires a standard Internet connection',
      )
      return gifs.run(a)
    case 'checkUpdate':
    case 'installUpdate': {
      if (
        isolated ||
        customDir ||
        !['win32', 'linux', 'appimage'].includes(platform) ||
        !identity ||
        prefs.mode !== 'standard' ||
        prefs.internet === false ||
        (prefs.checkUpdates === false && !a.manual)
      ) {
        if (a.manual)
          throw Error('Update checks are unavailable in this environment.')
        if (op === 'checkUpdate') return null
        throw Error('Updates disabled')
      }
      if (op === 'checkUpdate') return updates.check(db, a.manual === true)
      check(
        app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE,
        'Install the desktop app to receive updates.',
      )
      const account = db
      const file = await updates.download(
        db,
        a.value,
        path.join(folder, 'updates'),
        (value) => emit('updateProgress', value),
        a.manual === true,
      )
      check(
        db === account &&
          !quitting &&
          prefs.mode === 'standard' &&
          prefs.internet !== false &&
          (prefs.checkUpdates !== false || a.manual === true),
      )
      return require('./install.cjs').install(platform, file, { app, shell })
    }
    case 'dismissUpdate':
      return updates.dismiss(db, a.value)
    case 'browserMember':
      return access.run(a)
    case 'recovery':
      return recovery.run(a)
    case 'device': {
      if (!['accept', 'switch', 'importWeb'].includes(a.action))
        return linking.run(a, !!identity, prefs.mode === 'standard')
      check(
        ![...allChats().values()].some((x) => x.activeVoice),
        'Leave the call first',
      )
      if (a.action === 'importWeb') {
        const src = await dialog.showOpenDialog(win, {
          title: 'Import web account',
          properties: ['openFile'],
          filters: [{ name: 'Gnode Web account', extensions: ['gnode'] }],
        })
        if (src.canceled) return
        check(
          fs.statSync(src.filePaths[0]).size <= 1000000,
          'Choose a Gnode Web account file',
        )
        const map = new Map(
          restore(fs.readFileSync(src.filePaths[0]), a.password).items,
        )
        check(map.get('webMember') === 1, 'Choose a Gnode Web account file')
        const { seed, profile, revision } = map.get('identity')
        a.key = accounts.install(
          vault,
          {
            v: 1,
            seed,
            profile,
            revision,
            routes: map.get('networks').map((n) => n.route),
            communityLeft: map.get('communityLeft'),
          },
          false,
          !!a.internet,
        )
      }
      const key =
        a.action === 'accept'
          ? accounts.install(vault, linking.take(), false, a.internet)
          : a.key
      recovery.clear()
      accounts.select(vault, key)
      linking.cancel()
      switching = true
      await friends?.stop()
      access.clear()
      try {
        await Promise.all(
          [...clients.values(), ...hosts.values()].map((x) => x.stop()),
        )
        clients.clear()
        hosts.clear()
        clearTimeout(timer)
        timer = null
        version++
        await init()
        setImmediate(reloadView)
      } finally {
        switching = false
      }
      update()
      return
    }
    case 'rememberChannel': {
      if (c && direct.participants(a.room, c.me)) {
        if (lastDM?.key !== c.key || lastDM?.room !== a.room) {
          lastDM = { key: c.key, room: a.room }
          db.set('lastDM', lastDM)
          update()
        }
        return
      }
      const network = networks.find((item) => item.route.key === a.key)
      if (
        network &&
        network.lastChannel !== a.room &&
        c?.meta?.channels.some((ch) => ch.id === a.room && ch.type !== 'voice')
      ) {
        network.lastChannel = a.room
        save()
      }
      return
    }
    case 'state':
      return state()
    case 'reload':
      setImmediate(reloadView)
      return
    case 'consume':
      deepLink = ''
      return
    case 'identity':
      check(!identity)
      identity = { seed: newSeed(), profile: profile(a) }
      if (a.community === false) db.set('communityLeft', true)
      db.set('identity', identity)
      openFriends()
      {
        const n = addCommunity()
        if (n) connect(n)
      }
      update()
      return state()
    case 'gameSharing':
      check(
        identity &&
          process.platform === 'win32' &&
          typeof a.enabled === 'boolean',
      )
      shareGame = a.enabled
      db.set('gameSharing', shareGame)
      applyGame()
      update()
      return
    case 'profile':
      accounts.update(db, identity, clients, a)
      applyGame()
      update()
      return
    case 'create': {
      check(identity && networks.length < 32)
      if (a.internet && a.bridge) address(a.bridge.trim())
      const opts = {
        owner: id(identity.seed),
        seed: newSeed(),
        name: a.name,
        template: a.template,
        hosting: a.hosting,
        lan: !!a.lan && prefs.mode === 'standard',
        internet: !!a.internet && prefs.mode === 'standard',
        bridge: a.internet && prefs.mode === 'standard' ? a.bridge?.trim() : '',
        bootstrap: prefs.bootstrap,
      }
      const h = new Host(db, opts, a.photo)
      h.setWebMembers(webEnabled() && opts.internet)
      h.onRouting = update
      await h.start()
      hosts.set(h.key, h)
      const n = { route: h.route(), options: opts }
      networks.push(n)
      connect(n)
      save()
      // Publish the new selection before the renderer enables Network actions.
      emit('state', state())
      return h.key
    }
    case 'reach': {
      const n = networks.find((n) => n.route.key === a.key)
      const h = hosts.get(a.key)
      check(
        h && n?.options && prefs.mode === 'standard',
        'Change the primary in Standard mode',
      )
      await h.configureInternet(a.on === true, a.bridge?.trim())
      h.setWebMembers(webEnabled() && !!h.opts.internet)
      n.route = h.route()
      save()
      return
    }
    case 'volunteer':
      check(c && !hosts.has(a.key), 'This device already hosts this Network')
      await c.pool.volunteer(a.on === true)
      update()
      return
    case 'discover':
      check(prefs.mode === 'standard', 'LAN discovery disabled')
      return require('../core/discovery.cjs').discover()
    case 'orderNetworks':
      networks = require('../core/order.cjs').reorder(
        networks,
        a.id,
        a.target,
        a.after,
        (n) => n.route.key,
      )
      save()
      return
    case 'directory':
      check(
        identity && prefs.mode === 'standard',
        'Use Standard mode to browse public Networks',
      )
      return directory.browse(clients)
    case 'joinPublic':
    case 'join': {
      if (op === 'joinPublic')
        check(
          prefs.mode === 'standard' && !clients.has(a.key),
          'Already joined or unavailable in this connection mode',
        )
      check(identity && networks.length < 32, 'Network limit reached')
      const account = identity
      const allow =
        prefs.mode === 'standard' &&
        (op === 'joinPublic' || !!(a.internet ?? prefs.internet))
      const route =
        op === 'joinPublic'
          ? directory.route(a.key, false, a.card)
          : await shortLinks.resolve(a.link.trim(), {
              ...prefs,
              internet: allow,
            })
      check(
        identity === account &&
          !switching &&
          !quitting &&
          (!allow || prefs.mode === 'standard') &&
          networks.length < 32,
        'Account or connection settings changed. Try again.',
      )
      if (route.publicJoin)
        check(
          allow,
          'Public Networks require Internet discovery in Standard mode',
        )
      if (op === 'joinPublic' && typeof a.name === 'string')
        route.publicName = a.name.slice(0, 48)
      if (route.key === directory.COMMUNITY) db.del('communityLeft')
      if (prefs.mode === 'standard')
        check(
          route.hosts.length || allow,
          'Allow Internet discovery for this invite',
        )
      let n = networks.find((x) => x.route.key === route.key)
      if (n) {
        check(!n.options, 'Already hosting here')
        await clients.get(route.key)?.stop()
        n.route = route
      } else {
        n = { route }
        networks.push(n)
      }
      db.del('declined:' + route.key)
      n.internet = route.publicDht && allow
      connect(n)
      save()
      emit('state', state())
      return route.key
    }
    case 'leaveNetwork': {
      check(
        c && !hosts.has(a.key) && c.meta?.owner !== c.me,
        'Transfer ownership first',
      )
      check(!c.activeVoice, 'Leave the call first')
      check(
        c.status === 'Connected' && !c.delegate,
        'Reconnect to the primary to leave',
      )
      await c.request('leave')
      if (clients.get(a.key) === c) removeMembership(a.key, c)
      return
    }
    case 'forget': {
      const h = hosts.get(a.key)
      if (a.key === directory.COMMUNITY) db.set('communityLeft', true)
      if (c?.pool.options && c.status === 'Connected' && !c.delegate)
        await c.request('withdraw').catch(() => {})
      await c?.stop()
      await h?.stop()
      hosts.delete(a.key)
      clients.delete(a.key)
      networks = networks.filter((x) => x.route.key !== a.key)
      if (h) {
        db.clear(h.scope)
        db.del(h.scope)
        db.del('meshLatest:' + a.key)
      }
      if (c) {
        db.clear(c.scope)
        db.clear(c.pool.copy)
        db.clear(c.pool.unsent)
        for (const k of [
          c.pool.slot,
          c.pool.mesh.slot,
          c.pool.mesh.pendingSlot,
          'proof:' + a.key,
          'primaryCursor:' + a.key,
          'cursors:' + a.key,
          'withdraw:' + a.key,
        ])
          db.del(k)
        db.del(c.scope)
        db.del('pending:' + a.key)
        db.del('reads:' + a.key)
      }
      save()
      return
    }
    case 'prefs': {
      const next = { ...prefs, ...a }
      const endpoint = testEndpoint || WebAccess.gateway(next.gateway)
      check(['standard', 'relay', 'tor'].includes(next.mode))
      if (next.mode === 'relay') address(next.relay)
      if (next.mode === 'tor')
        check(
          /^[a-z2-7]{56}\.onion$/.test(address(next.onion).host),
          'Use a valid v3 onion address',
        )
      if (next.relay) address(next.relay)
      if (next.bootstrap)
        next.bootstrap.split(',').forEach((x) => address(x.trim()))
      if (next.mode !== 'standard')
        check(
          !networks.some((n) => n.options?.internet || n.options?.lan),
          'Public discovery is active on a local host',
        )
      if (next.startup !== prefs.startup && app.isPackaged)
        app.setLoginItemSettings({ openAtLogin: !!next.startup })
      const reset = ['mode', 'internet', 'bootstrap', 'relay', 'onion'].some(
        (k) => prefs[k] !== next[k],
      )
      if (next.internet !== prefs.internet)
        for (const n of networks) if (!n.options) delete n.internet
      const themeChanged = prefs.theme !== next.theme
      if (endpoint !== access.endpoint) {
        access.clear()
        access.endpoint = endpoint
      }
      prefs = next
      applyGame()
      friends?.configure(friendPrefs())
      if (reset || !prefs.webMembers) access.clear()
      for (const host of hosts.values())
        host.setWebMembers(webEnabled() && !!host.opts.internet)
      if (themeChanged) applyWindowTheme()
      if (prefs.mode !== 'standard')
        for (const client of clients.values()) client.media.prune(true)
      db.set('prefs', prefs)
      for (const client of clients.values())
        require('../core/sync.cjs').queue(client, prefs)
      if (reset)
        for (const n of networks)
          if (!n.options) {
            await clients.get(n.route.key)?.stop()
            connect(n)
          }
      if (reset) {
        const added = addCommunity()
        if (added) connect(added)
      }
      update()
      return prefs
    }
    case 'draft':
      prefs.drafts = {
        ...prefs.drafts,
        [a.scope]: a.mentions?.length
          ? { text: a.text, mentions: a.mentions }
          : a.text,
      }
      db.set('prefs', prefs)
      for (const client of clients.values())
        if (a.scope.startsWith(client.key))
          require('../core/sync.cjs').queue(client, prefs)
      update()
      return
    case 'markRead':
      return require('../core/unread.cjs').mark(
        allChats(),
        a.account,
        a.key,
        a.room,
        a.last,
      )
    case 'reading':
      if (c && a.account === c.me)
        require('../core/reading.cjs').save(db, c.key, a.room, a.value)
      return
    case 'earlier':
      c?.history(a.room, true)
      update()
      return
    case 'searchNetwork':
      return require('../core/chat-tools.cjs').results(c, a.q, prefs)
    case 'messages': {
      if (!c) return { items: [], total: 0 }
      const rows = a.room?.startsWith('dm:')
        ? direct.history(allChats(), a.room)
        : [...c.timeline(a.room), ...c.outbox()]
      const items = rows.filter(
        (m) =>
          m.room === a.room &&
          (!a.thread || m.id === a.thread || m.reply === a.thread) &&
          !prefs.blocked?.includes(m.author) &&
          (!a.pins || m.pin) &&
          (!a.saved || prefs.saved?.includes(m.id)) &&
          (!a.q ||
            require('../core/chat-tools.cjs').search(
              m,
              a.q,
              (m.source ? allChats().get(m.source) : c)?.meta,
            )),
      )
      const { anchor, count } =
        a.pins || a.q || a.saved || a.thread
          ? { count: a.limit }
          : require('../core/reading.cjs').page(
              db,
              c.key,
              a.room,
              items,
              a.limit,
            )
      const earlier =
        !a.q && !a.thread && !a.pins && !a.saved && items.length <= count
          ? c.history(a.room)
          : undefined
      return {
        readEdge: require('../core/unread.cjs').edge(allChats(), c.key, a.room),
        items: items.slice(-count),
        total: items.length,
        anchor,
        earlier,
      }
    }
    case 'request': {
      if (a.op === 'transferPart' && a.args?.action === 'saveDownload') {
        const parts = require('../core/parts.cjs'),
          r = a.args
        check(parts.valid({ ...r, id: r.key }))
        const slot = parts.checkpoint(c, r)
        const dest = await dialog.showSaveDialog(win, {
          title: 'Save attachment',
          defaultPath:
            r.name.replace(/[^\w .()-]/g, '_').replace(/^\.+/, '') ||
            'download',
        })
        if (dest.canceled) return false
        const temp =
          dest.filePath + '.' + require('node:crypto').randomUUID() + '.part'
        const hash = require('node:crypto').createHash('sha256')
        const out = await fs.promises.open(temp, 'wx', 0o600)
        try {
          try {
            for (let i = 0; i < r.count; i++) {
              check(clients.get(c.key) === c, 'Account changed')
              const block = Buffer.from(
                c.db.event(slot, r.key + '.' + i).content,
                'base64',
              )
              hash.update(block)
              await out.writeFile(block)
            }
            check(hash.digest('hex') === r.hash, 'File verification failed')
          } finally {
            await out.close()
          }
          await fs.promises.rename(temp, dest.filePath)
          return true
        } catch (e) {
          await fs.promises.unlink(temp).catch(() => {})
          throw e
        }
      }
      if (a.op === 'voice' && a.args?.room) {
        check(
          prefs.mode !== 'tor' &&
            (prefs.mode !== 'relay' || /^turns?:/.test(prefs.ice)),
          'Calls unavailable in this mode',
        )
      }
      const result = await c.request(a.op, a.args)
      // The host sends the new role state before acknowledging the request.
      // Deliver it before the editor closes instead of showing the old list.
      if (['customRole', 'updateRole', 'dropRole', 'role'].includes(a.op))
        flushState()
      return result
    }
    case 'send':
      return c.post(a.room, a.body, a.kind, a.ref)
    case 'media':
      check(prefs.mode === 'standard' && !prefs.blocked?.includes(a.to))
      return c.media.start(a.room, a.to, a.localIce)
    case 'signal':
      check(
        prefs.mode === 'standard' ||
          (prefs.mode === 'relay' && a.turnOnly && /^turns?:/.test(prefs.ice)),
        'Media requires a TURN relay',
      )
      return c.signal(a.room, a.to, a.value)
    case 'pending':
      if (a.discard && c.route.independent) return c.discard(a.uid)
      if (a.discard)
        c.pending = c.pending.filter((p) => p.event.data.uid !== a.uid)
      else
        for (const p of c.pending)
          if (p.event.data.uid === a.uid) delete p.failed
      c.savePending()
      c.flush()
      return
    case 'copy':
      clipboard.writeText(a.text)
      return
    case 'qr':
      return QR.toDataURL(a.text, { margin: 2, width: 240 })
    case 'openImage': {
      check(
        prefs.mode === 'standard',
        'External links disabled in privacy modes',
      )
      const { browserImage } = require('../core/image-view.cjs')
      return shell.openExternal(await browserImage(a.url))
    }
    case 'open':
      check(
        prefs.mode === 'standard',
        'External links disabled in privacy modes',
      )
      if (
        /^https?:\/\//i.test(a.url) &&
        new URL(a.url).protocol.startsWith('http')
      )
        await shell.openExternal(a.url)
      return
    case 'sources':
      return (
        await desktopCapturer.getSources({
          types: ['window', 'screen'],
          thumbnailSize: { width: 240, height: 135 },
        })
      ).map((x) => ({
        name: x.name,
        id: x.id,
        thumb: x.thumbnail.toDataURL(),
      }))
    case 'pick':
      capture = { ...a, expires: Date.now() + 10000 }
      return
    case 'movePrimary': {
      const h = hosts.get(a.key),
        n = networks.find((x) => x.route.key === a.key)
      check(
        h &&
          n?.options &&
          c &&
          c.status === 'Connected' &&
          !c.activeVoice &&
          h.m.owner === c.me,
        'Use the online primary owner and leave calls first',
      )
      const target = a.args.target
      const dest = await dialog.showSaveDialog(win, {
        title: 'Move primary · save encrypted Network',
        defaultPath: 'Network.gnode-network',
      })
      if (dest.canceled) return false
      check(
        hosts.get(a.key) === h && clients.get(a.key) === c && !c.activeVoice,
        'Network changed',
      )
      const buffer = require('../core/migration.cjs').pack(
        h,
        identity,
        target,
        a.args.password,
      )
      // No asynchronous gap between final snapshot and retiring this host.
      fs.writeFileSync(dest.filePath, buffer, {
        mode: 0o600,
        flag: 'wx',
        flush: true,
      })
      check(
        fs.readFileSync(dest.filePath).equals(buffer),
        'Archive verification failed. This computer remains the primary.',
      )
      const next = { ...n, route: h.route() }
      delete next.options
      const updated = networks.map((x) => (x === n ? next : x))
      try {
        vault.atomic(() => {
          db.set('networks', updated)
          db.del(h.scope)
          db.clear(h.scope)
          db.del('reports:' + a.key)
        })
      } catch (e) {
        throw Error(
          'Could not retire this primary. Do not import the saved file.',
        )
      }
      networks = updated
      hosts.delete(a.key)
      clients.delete(a.key)
      await Promise.all([c.stop(), h.stop()])
      connect(next)
      update()
      return true
    }
    case 'importPrimary': {
      check(
        identity && prefs.mode === 'standard',
        'Sign in and use Standard mode',
      )
      const original = identity
      const src = await dialog.showOpenDialog(win, {
        title: 'Open encrypted Network',
        properties: ['openFile'],
        filters: [{ name: 'Gnode Network', extensions: ['gnode-network'] }],
      })
      if (src.canceled) return
      check(
        original === identity && prefs.mode === 'standard',
        'Account changed',
      )
      const file = src.filePaths[0]
      check(fs.statSync(file).size <= 96 * 1024 * 1024, 'Archive too large')
      const move = require('../core/migration.cjs')
      const d = move.unpack(fs.readFileSync(file), a.password, identity)
      const old = clients.get(d.key)
      const prior = networks.find((n) => n.route.key === d.key)
      check(
        !prior?.options &&
          !hosts.has(d.key) &&
          !old?.activeVoice &&
          !old?.pool.options &&
          (prior || networks.length < 32),
        'Stop volunteering, leave the call and check for a local primary first',
      )
      if (d.from !== d.target)
        check(
          old?.home?.owner === d.from,
          'Open this Network as a member on this device before accepting a handoff',
        )
      check(
        (old?.home?.sharing?.version || 0) <= d.m.sharing.version,
        'This archive is older than the current Network',
      )
      const opts = {
        seed: d.seed,
        owner: d.target,
        name: d.m.name,
        internet: !!a.internet,
        lan: false,
        bootstrap: prefs.bootstrap,
      }
      const n = { route: { key: d.key, hosts: [] }, options: opts }
      const next = prior
        ? networks.map((x) => (x === prior ? n : x))
        : [...networks, n]
      vault.atomic(() => {
        move.install(db, d)
        db.set('networks', next)
        db.del('proof:' + d.key)
      })
      networks = next
      clients.delete(d.key)
      await old?.stop()
      await start(n)
      update()
      check(hosts.has(d.key), 'Imported. Restart to retry the hosting port.')
      return d.key
    }
    case 'backup': {
      const dest = await dialog.showSaveDialog(win, {
        title: 'Save encrypted backup',
        defaultPath: 'gnode-backup.gnode',
      })
      if (dest.canceled) return false
      fs.writeFileSync(
        dest.filePath,
        protect(portableDevice(vault.export()), a.password),
        {
          mode: 0o600,
        },
      )
      return true
    }
    case 'restore': {
      check(!identity, 'Restore in an empty profile')
      const src = await dialog.showOpenDialog(win, {
        title: 'Restore backup',
        properties: ['openFile'],
        filters: [{ name: 'gnode backup', extensions: ['gnode'] }],
      })
      if (src.canceled) return false
      const snapshot = restore(fs.readFileSync(src.filePaths[0]), a.password)
      check(
        snapshot.items?.some(([k]) => k === 'identity'),
        'For a single account file, choose Recover account instead.',
      )
      vault.import(portableDevice(snapshot))
      await init()
      return true
    }
    case 'download': {
      const dest = await dialog.showSaveDialog(win, {
        title: 'Save attachment',
        defaultPath:
          a.name.replace(/[^\w .()-]/g, '_').replace(/^\.+/, '') || 'download',
      })
      if (!dest.canceled)
        fs.writeFileSync(
          dest.filePath,
          Buffer.from(a.url.split(',')[1], 'base64'),
        )
      return
    }
    case 'insights':
      return require('../core/resources.cjs').inspect(
        c,
        hosts.get(a.key),
        a.args,
      )
    case 'stats':
      return {
        size: fs
          .readdirSync(folder)
          .filter((x) => x.startsWith('vault.sqlite'))
          .reduce((n, x) => n + fs.statSync(path.join(folder, x)).size, 0),
        clients: clients.size,
        hosts: hosts.size,
      }
  }
  throw Error('Unknown command')
}
// The renderer can die independently while the host and tray stay alive.
// Restoring just the page keeps the database and all listening sockets open.
let reloadPending = false
const failures = []
async function reloadView() {
  if (quitting || !win || win.isDestroyed() || reloadPending) return
  reloadPending = true
  try {
    await win.loadURL(page)
  } catch (e) {
    if (!quitting && !win.isDestroyed() && !win.webContents.isCrashed())
      dialog.showErrorBox('Could not reload gnode', e.message)
  } finally {
    reloadPending = false
  }
}
function showWindow() {
  if (quitting || !win || win.isDestroyed()) return
  if (win.webContents.isCrashed()) void reloadView()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
function recoverView(_, details) {
  if (quitting || win.isDestroyed() || details.reason === 'clean-exit') return
  capture = null
  for (const c of allChats().values())
    if (c.meta?.members[c.me]?.voice) c.request('voice').catch(() => {})
  const now = Date.now()
  while (failures.length && failures[0] < now - 60000) failures.shift()
  failures.push(now)
  console.warn('gnode window stopped', details.reason, details.exitCode)
  if (failures.length > 2) {
    if (win.isVisible())
      dialog.showErrorBox(
        'gnode window stopped repeatedly',
        'Automatic recovery is paused. Select Reload window from the gnode tray menu to try again. Hosting is still running.',
      )
    return
  }
  setTimeout(() => {
    if (!quitting && !win.isDestroyed() && win.webContents.isCrashed())
      void reloadView()
  }, 350).unref()
}
async function launch() {
  const file = path.join(folder, 'key.bin')
  check(
    safeStorage.isEncryptionAvailable() &&
      (process.platform !== 'linux' ||
        safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    'A supported OS key store is required',
  )
  if (!fs.existsSync(file))
    fs.writeFileSync(file, safeStorage.encryptString(newSeed()), {
      flag: 'wx',
      mode: 0o600,
    })
  vault = new Store(
    path.join(folder, 'vault.sqlite'),
    decode(safeStorage.decryptString(fs.readFileSync(file))),
  )
  recovery = new (require('../core/recovery.cjs').Recovery)(
    vault,
    false,
    require('./recovery-files.cjs')(() => win),
    (key) => command(null, 'device', { action: 'switch', key }),
    () => switching || [...allChats().values()].some((c) => c.activeVoice),
  )
  await init()
  recovery.start()
  const overlay =
    process.platform === 'win32' ? titleBarColors(prefs.theme) : null
  win = new BrowserWindow({
    width: 1260,
    height: 810,
    minWidth: 860,
    minHeight: 600,
    backgroundColor: overlay?.color || '#101217',
    ...(overlay && {
      titleBarStyle: 'hidden',
      titleBarOverlay: { ...overlay, height: 32 },
    }),
    autoHideMenuBar: true,
    icon,
    title: 'gnode',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  Menu.setApplicationMenu(null)
  win.webContents.on('render-process-gone', () => {
    releaseTalkKey()
    access.clear()
  })
  win.webContents.on('did-start-loading', releaseTalkKey)
  win.on('closed', releaseTalkKey)
  win.webContents.on('did-start-loading', () => access.clear())
  win.webContents.on('render-process-gone', recoverView)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  protocol.handle('gnode-player', (request) => {
    if (
      request.method !== 'GET' ||
      request.url !== 'gnode-player://org.gnode.desktop/youtube.html'
    )
      return new Response(null, { status: 404 })
    return new Response(
      fs.readFileSync(path.join(__dirname, '../dist/youtube.html')),
      {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      },
    )
  })
  // Identify the packaged app for the YouTube embed only. The privileged app
  // renderer never loads third-party scripts.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://www.youtube-nocookie.com/embed/*',
        'https://www.youtube.com/embed/*',
      ],
    },
    (details, done) => {
      if (details.resourceType === 'subFrame')
        details.requestHeaders.Referer = 'https://org.gnode.desktop/'
      done({ requestHeaders: details.requestHeaders })
    },
  )
  session.defaultSession.setPermissionRequestHandler((wc, p, cb, details) =>
    cb(
      wc === win.webContents &&
        (details.isMainFrame !== false || p === 'fullscreen') &&
        [
          'media',
          'display-capture',
          'notifications',
          'speaker-selection',
          'fullscreen',
        ].includes(p),
    ),
  )
  session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    const pick = capture
    capture = null
    try {
      check(
        pick &&
          pick.expires > Date.now() &&
          req.frame === win.webContents.mainFrame,
      )
      const src = (
        await desktopCapturer.getSources({ types: ['screen', 'window'] })
      ).find((x) => x.id === pick.id)
      check(src)
      cb({
        video: src,
        ...(pick.audio && process.platform === 'win32'
          ? { audio: 'loopback' }
          : {}),
      })
    } catch {
      cb({})
    }
  })
  ipcMain.handle('command', (e, ...args) => {
    check(
      e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === page,
    )
    return command(e, ...args)
  })
  win.on('close', (e) => {
    if (!quitting && prefs.tray && !isolated) {
      e.preventDefault()
      win.hide()
    } else if (!quitting) app.quit()
  })
  if (!isolated) {
    tray = new Tray(icon)
    tray.setToolTip('gnode')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open gnode', click: showWindow },
        {
          label: 'Reload window',
          click: () => {
            void reloadView()
            showWindow()
          },
        },
        { label: 'Quit and stop hosting', click: () => app.quit() },
      ]),
    )
    tray.on('click', showWindow)
  }
  await win.loadURL(page).catch((err) => {
    if (!quitting && !win.isDestroyed() && !win.webContents.isCrashed())
      throw err
  })
}
function link(url) {
  if (url) {
    deepLink = url
    update()
  }
  showWindow()
}
if (!isolated && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_, argv) =>
    link(argv.find((x) => x.startsWith('gnode://'))),
  )
  app.on('open-url', (e, url) => {
    e.preventDefault()
    link(url)
  })
  app.on('before-quit', () => {
    access.clear()
    if (quitting) return
    quitting = true
    recovery?.stop()
    friends?.stop()
    clearTimeout(timer)
    for (const c of clients.values()) c.stop()
    for (const h of hosts.values()) h.stop()
    linking.cancel()
    vault?.close()
  })
  app
    .whenReady()
    .then(launch)
    .catch((e) => {
      console.error(e)
      if (!isolated) dialog.showErrorBox('gnode could not start', e.message)
      app.exit(1)
    })
}
