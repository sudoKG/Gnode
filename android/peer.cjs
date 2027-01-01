const { resolveChannel } = require('../core/last-channel.cjs')
const Client = require('../core/client.cjs')
const Host = require('../core/host.cjs')
const WebAccess = require('../core/web-access.cjs')
const { address } = require('../core/transport.cjs')
const shortLinks = require('../core/short-links.cjs')
const { id, newSeed, check } = require('../core/crypto.cjs')
const { profile, admin, field } = require('../core/rules.cjs')
const { eligible } = require('../core/hosting.cjs')
const direct = require('../core/direct.cjs')
const directory = require('../core/directory.cjs')
const accounts = require('../core/accounts.cjs')
const GifSearch = require('../core/gifs.cjs')
const updates = require('../core/updates.cjs').updateChecker('android')
const Linking = require('../core/link.cjs')

class Peer {
  constructor(db, send, autoCommunity = false, greetings = {}, files) {
    this.greetings = greetings
    this.autoCommunity = autoCommunity
    this.vault = db
    this.send = send
    this.linking = new Linking(
      () => this.update(),
      () =>
        accounts.bundle(
          this.identity,
          this.routes,
          this.hosts,
          this.clients,
          this.db,
        ),
    )
    this.load()
    this.web = new WebAccess(
      { get: (key) => WebAccess.standby(this.clients.get(key)) },
      (type, value) => this.send({ [type]: value }),
      () => this.prefs.webMembers === true && this.prefs.discovery !== false,
      WebAccess.gateway(this.prefs.gateway),
    )
    this.recovery = new (require('../core/recovery.cjs').Recovery)(
      db,
      true,
      files,
      (key) => this.run({ op: 'device', action: 'switch', key }),
      () => !!this.callKey,
    )
    if (files) this.recovery.start()
  }
  load() {
    const db = (this.db = accounts.active(this.vault))
    this.clients = new Map()
    this.hosts = new Map()
    this.identity = db.get('identity')
    this.accountChoices = accounts.list(this.vault)
    this.gifs = new GifSearch()
    this.gifDraft = null
    this.prefs = db.get('mobilePrefs') || {}
    this.routes = db.get('routes') || []
    this.selected = db.get('selected') || {}
    this.lastDM = db.get('lastDM')
    this.lastChannels = db.get('lastChannels') || {}
    this.limit = 80
    this.openFriends()
  }
  openFriends() {
    this.friends =
      this.identity &&
      new (require('../core/friends.cjs'))(
        this.db,
        this.identity,
        (c) => this.watch(c),
        { ...this.prefs, isolated: !this.autoCommunity },
        () => this.update(),
      )
  }
  allChats() {
    return this.friends?.all(this.clients) || this.clients
  }
  async start() {
    this.addCommunity()
    for (const route of this.routes) await this.connect(route)
    this.emit()
  }
  addCommunity() {
    if (!this.autoCommunity || !this.identity || this.prefs.discovery === false)
      return
    const route = directory.automatic(this.db, this.routes)
    if (route) {
      this.routes.push(route)
      this.db.set('routes', this.routes)
    }
    return route
  }
  removeMembership(c) {
    if (this.clients.get(c.key) !== c || c.route.local) return
    if (c.key === directory.COMMUNITY) this.db.set('communityLeft', true)
    require('../core/workspace-sync.cjs').left(c)
    this.friends?.leaving(c)
    this.db.del(c.pool.mesh.slot)
    this.db.del(c.pool.mesh.pendingSlot)
    this.clients.delete(c.key)
    this.routes = this.routes.filter((x) => x.key !== c.key)
    this.db.set('routes', this.routes)
    delete this.lastChannels[c.key]
    this.db.set('lastChannels', this.lastChannels)
    if (this.selected.key === c.key) {
      this.selected = {}
      this.db.set('selected', this.selected)
    }
    if (this.callKey === c.key) this.callKey = null
    c.stop().catch(() => {})
    this.update()
  }
  async connect(route) {
    const { seed, profile } = this.identity
    if (route.local && !route.paused && !this.hosts.has(route.key)) {
      const host = new Host(this.db, route.local)
      host.onRouting = () => this.update()
      try {
        await host.start()
        this.hosts.set(route.key, host)
      } catch {
        this.send({
          notice:
            'Phone hosting port is unavailable. Restart the app to retry.',
        })
      }
    }
    const c = new Client(this.db, seed, profile, route, {
      mode: 'standard',
      internet: !!route.publicDht && route.internet === true,
    })
    c.workspace = {
      clients: this.clients,
      hosts: this.hosts,
      prefs: () => ({ ...this.prefs, drafts: this.db.get('mobileDrafts') }),
      join: async (hint) => {
        if (
          this.clients.get(c.key) !== c ||
          this.prefs.discovery === false ||
          this.routes.length >= 32 ||
          this.routes.some((r) => r.key === hint.key)
        )
          return
        this.routes.push(hint)
        this.db.set('routes', this.routes)
        await this.connect(hint)
        this.emit()
      },
    }
    c.friends = this.friends
    this.clients.set(c.key, c)
    require('../core/mobile-power.cjs').apply(this)
    directory.attach(c, this.clients)
    c.on('joinedPublic', () => {
      if (this.clients.get(c.key) === c) this.db.set('routes', this.routes)
    })
    c.on('left', () => this.removeMembership(c))
    c.revision = this.identity.revision
    c.on('profile', (p, revision) => {
      if (
        this.clients.get(c.key) === c &&
        revision > (this.identity.revision || 0)
      ) {
        accounts.update(this.db, this.identity, this.clients, p, revision)
        this.update()
      }
    })
    this.watch(c)
    if (!route.local || this.hosts.has(c.key)) c.start()
  }
  watch(c) {
    c.on('message', (msg) => {
      if (
        msg.author !== c.me &&
        c.status === 'Connected' &&
        this.identity.profile.presence !== 'busy'
      ) {
        const ping = require('../core/roles.cjs').mentioned(msg, c.me)
        if (
          require('../core/notifications.cjs').shouldAlert(
            this.prefs,
            c.key,
            msg.room,
            ping,
          )
        ) {
          const alert = ping
            ? 'mention'
            : msg.room.startsWith('dm:')
              ? 'direct'
              : 'message'
          const foreground =
            ping ||
            msg.room.startsWith('dm:') ||
            msg.room !== this.selected.room ||
            c.key !== this.selected.key
          this.send({
            alert,
            foreground,
            tone: ping
              ? (this.prefs.mentionTone ?? 'prism')
              : (this.prefs.messageTone ?? 'bubble'),
          })
        }
      }
    })
    c.on('change', () => this.update())
    c.on('syncPrefs', (data) => {
      if (this.clients.get(c.key) !== c) return
      const { drafts, ...settings } = data
      this.prefs = { ...this.prefs, ...settings }
      this.db.set('mobilePrefs', this.prefs)
      this.db.set('mobileDrafts', { ...this.db.get('mobileDrafts'), ...drafts })
      this.send({ syncedDrafts: drafts })
      this.emit()
    })
    c.on('activity', (data) => this.send({ activity: { key: c.key, data } }))
    c.on('voiceSwitch', (data) => {
      if (data.user === c.me && this.callKey === c.key) this.callKey = null
      this.send({ voiceSwitch: { key: c.key, data } })
    })
    c.on('signal', (data) => this.send({ signal: { key: c.key, data } }))
    c.on('warning', (message) => this.send({ notice: String(message) }))
  }
  update() {
    if (!this.timer) this.timer = setTimeout(() => this.emit(), 65)
  }
  select(key, room) {
    check(this.allChats().has(key), 'Unknown Network')
    this.selected = { key, room }
    if (direct.participants(room, this.allChats().get(key).me)) {
      this.lastDM = { key, room }
      this.db.set('lastDM', this.lastDM)
    }
    this.db.set('selected', this.selected)
    this.limit = 80
  }
  emit() {
    this.web.prune()
    clearTimeout(this.timer)
    this.timer = null
    // The native service must not depend on an attached or running WebView.
    const serving = [...this.clients.values()].some(
      (x) => x.pool.report.enabled || this.hosts.has(x.key),
    )
    const messaging = !!this.identity && this.prefs.keepConnected === true
    const mode = Number(serving) + 2 * Number(messaging)
    if (mode !== this.serviceMode) {
      this.serviceMode = mode
      this.send({ service: { serving, messaging } })
    }
    if (this.background && !this.callKey && !this.web.enabled()) return
    const chats = this.allChats()
    const { key, room } =
      !this.clients.size &&
      !chats.has(this.selected.key) &&
      this.friends?.channels.size
        ? [...this.friends.channels.values()][0]
        : this.selected
    const c =
      chats.get(key) ||
      [...chats.values()].find((x) => x.room === room && room) ||
      this.clients.values().next().value
    const state = {
      name: this.identity?.profile.name,
      profile: this.identity?.profile,
      mail: this.friends?.mail.state,
      prefs: this.prefs,
      me: this.identity && id(this.identity.seed),
      accounts: this.accountChoices,
      linking: this.linking.state,
      friendCode: this.friends?.code.state,
      groupInvites: this.friends?.groups.list(),
      lastDM: this.lastDM,
      activity: require('../core/activity.cjs').collect(chats, this.prefs),
      inbox: direct.inbox(chats, this.prefs.blocked),
      unread: require('../core/unread.cjs').counts(chats, this.prefs.blocked),
      networks: [...this.clients.values()].map((x) => ({
        key: x.key,
        name:
          x.meta?.name ||
          (x.key === directory.COMMUNITY
            ? directory.NAME
            : x.route.publicName || 'Joining Network'),
        community: x.key === directory.COMMUNITY,
        joined: !!x.meta,
        photo: x.meta?.photo || '',
        status: x.status,
        via: x.via,
        pending: x.pending.length,
        local: !!x.route.local,
        listenWeb: this.web.enabled() && !!WebAccess.standby(x),
        publicDht: !!x.route.publicDht,
        internet: !!x.prefs.internet,
      })),
      serving,
    }
    const call = chats.get(this.callKey)
    if (call && call !== c) {
      // Keep signaling and the roster tied to the call while reading another Network.
      state.otherCall = {
        key: call.key,
        status: call.status,
        connectedAt: call.connectedAt,
        pool: call.pool?.report,
        meta: {
          independent: call.route.independent,
          roles: call.meta?.roles,
          owner: call.meta?.owner,
          standby: call.meta?.standby,
          studio: call.meta?.studio,
          community: call.meta?.community,
          channels: call.meta?.channels.filter((x) => x.type === 'voice') || [],
          members: Object.fromEntries(
            Object.entries(call.meta?.members || {}).map(
              ([id, { name, avatar, voice, flair, role, extraRoles }]) => [
                id,
                { name, avatar, voice, flair, role, extraRoles },
              ],
            ),
          ),
        },
      }
    }
    if (c) {
      const h = this.hosts.get(c.key)
      const m = c.meta,
        p = m?.sharing
      const channels = m?.channels.filter((x) => x.type !== 'voice') || []
      const dm = direct.participants(room, c.me)
      const active = dm
        ? room
        : resolveChannel(channels, room, this.lastChannels[c.key])?.id
      if (!dm && active && this.lastChannels[c.key] !== active) {
        this.lastChannels[c.key] = active
        this.db.set('lastChannels', this.lastChannels)
      }
      const rows = dm
        ? direct.history(chats, room)
        : [
            ...c.timeline(active),
            ...c
              .outbox()
              .filter((x) => x.kind === 'message' && !c.messages.has(x.id)),
          ].filter((x) => x.room === active)
      const { anchor, count } = require('../core/reading.cjs').page(
        this.db,
        c.key,
        active,
        rows,
        this.limit,
      )
      this.limit = count
      const people = Object.entries(m?.members || {}).map(([id, u]) => ({
        id,
        name: u.name,
        avatar: u.avatar,
        pronouns: u.pronouns,
        bio: u.bio,
        flair: u.flair,
        nickname: u.nickname,
        bot: u.bot,
        acceptedGuide: u.acceptedGuide,
        status: u.status,
        statusUntil: u.statusUntil,
        presence: u.presence,
        online: u.presence !== 'offline',
        voice: u.voice,
        role: u.role,
        extraRoles: u.extraRoles,
        until: u.until,
      }))
      Object.assign(state, {
        key: c.key,
        network: m?.name,
        testAccounts: m?.testAccounts,
        independent: !!c.route.independent,
        listed: !!m?.listed,
        sharing: p,
        publicDhtEnabled: !!m?.internet,
        community: c.key === directory.COMMUNITY,
        roles: m?.roles || {},
        guide: m?.community,
        studio: m?.studio,
        groupMentions: m?.groupMentions,
        watchRoles: m?.watchRoles,
        allChannels: m?.channels || [],
        welcomeRoom: m?.welcomeRoom,
        adminData:
          m && !m.standby && admin(m, c.me)
            ? {
                audit: m.audit,
                bans: m.bans,
                invites: m.invites,
                reports: m.reports,
              }
            : undefined,
        ownerId: m?.owner,
        social: m?.social?.map(({ from, to, accepted, offer, answer }) => ({
          offerBy: offer?.data.author,
          linked: !!answer,
          from,
          to,
          accepted,
        })),
        canEditPhoto: !!(m && !m.standby && admin(m, c.me)),
        status: c.status,
        connectedAt: c.connectedAt,
        via: c.via,
        internet: c.route.local ? !!c.route.local.internet : !!c.prefs.internet,
        bridge: c.route.local?.bridge || c.route.bridge,
        announced: h?.announced,
        relayReady: h?.relayReady,
        discoveryError: h?.discoveryError,
        error: c.error,
        room: active,
        owner: m?.owner === c.me,
        local: !!c.route.local,
        paused: !!c.route.local && !this.hosts.has(c.key),
        paired: p?.paired,
        canHost: !!(m && eligible(m, c.me) && !p.paired),
        mode: p?.mode,
        ready: p?.ready?.length || 0,
        standby: m?.standby,
        provisional: m?.provisional,
        pool: c.pool.report,
        channels,
        voiceChannels: m?.channels.filter((x) => x.type === 'voice') || [],
        people,
        anchor,
        readEdge: require('../core/unread.cjs').edge(chats, c.key, active),
        more: rows.length > this.limit,
        earlier:
          !dm && active && rows.length <= this.limit
            ? c.history(active)
            : undefined,
        messages: rows.slice(-this.limit).map((x) => ({
          id: x.id,
          join: x.join,
          source: x.source,
          sourceName: x.sourceName,
          archived: x.archived,
          roleColor: x.roleColor,
          author: x.author,
          time: x.time,
          pending: x.pending,
          failed: x.failed,
          text: x.text,
          mentions: x.mentions,
          file: x.file?.name,
          files: x.files,
          expires: x.expires,
          recording: x.file?.url.startsWith('data:audio/webm;'),
          image: /^data:image\/(gif|webp|png|jpe?g);base64,/.test(x.file?.url),
          edited: x.edited,
          reply: x.reply,
          poll: x.poll,
          votes: x.votes,
          reactions: x.reactions,
        })),
      })
    }
    this.send({ state })
  }
  async run({
    op,
    files,
    expires,
    trusted,
    takeover,
    action,
    code,
    key,
    room,
    text,
    mentions,
    poll,
    name,
    link,
    on,
    uid,
    index,
    reply,
    internet,
    bridge,
    to,
    value,
    localIce,
    photo,
    account,
    settings,
    user,
    role,
    roles,
    last,
    previousRoles,
    color,
    post,
    voice,
    watchPlayback,
    mentionRoles,
    mentionEveryone,
    mentionHere,
    id: entryId,
    target,
    after,
    args,
    community,
    card,
    reusable,
    days = 1,
    uses = 1,
    manual = false,
  }) {
    const c = this.clients.get(key) || this.friends?.channels.get(key)
    if (
      c?.route.independent &&
      ['manage', 'reach', 'primary', 'volunteer', 'invite', 'leave'].includes(
        op,
      )
    )
      throw Error('Choose a Network first.')
    if (op === 'courier') {
      this.friends.mail.configure(args)
      return this.emit()
    }
    if (op === 'trustPeer') {
      this.friends.authorize(args)
      return this.emit()
    }
    if (op === 'friendCode') return this.friends.code.run(args)
    if (op === 'directGroup') {
      const result = this.friends.groups.run(args)
      if (
        args.action === 'leave' &&
        this.selected.key === 'friend:' + args.tag
      ) {
        const next = this.clients.keys().next().value
        this.selected = next ? { key: next } : {}
        this.db.set('selected', this.selected)
      }
      this.emit()
      return result
    }
    if (op === 'browserMember') return this.web.run(args)
    if (op === 'recovery') return this.recovery.run(args)
    if (op === 'device') {
      if (!['accept', 'switch'].includes(action)) {
        // Don't block the bridge while a discovery node starts.
        const job = this.linking.run(
          { action, code, link, internet },
          !!this.identity,
        )
        if (job)
          job.catch(() =>
            this.linking.cancel('error', { message: 'Could not link device.' }),
          )
        return
      }
      check(!this.callKey, 'Disconnect your current call first')
      const next =
        action === 'accept'
          ? accounts.install(this.vault, this.linking.take(), true, internet)
          : key
      this.recovery.clear()
      this.web.clear()
      accounts.select(this.vault, next)
      this.linking.cancel()
      await this.friends?.stop()
      await Promise.all(
        [...this.clients.values(), ...this.hosts.values()].map((x) => x.stop()),
      )
      clearTimeout(this.timer)
      this.timer = null
      this.load()
      await this.start()
      this.send({ switched: true })
      return
    }
    if (op === 'leaveCalls') {
      this.callKey = null
      for (const client of this.allChats().values())
        if (client.activeVoice) client.request('voice').catch(() => {})
      return
    }
    if (op === 'networkChanged' || op === 'networkLost') {
      this.offline = op === 'networkLost'
      require('../core/mobile-power.cjs').apply(this)
      if (this.offline) return
    }
    if (op === 'networkChanged' || (op === 'background' && !on)) {
      for (const client of this.clients.values()) client.wake()
      if (op === 'networkChanged') return
    }
    if (op === 'background') {
      this.background = !!on
      require('../core/mobile-power.cjs').apply(this)
      if (!on) this.emit()
      return
    }
    if (op === 'stopMessaging') {
      this.prefs = { ...this.prefs, keepConnected: false }
      this.db.set('mobilePrefs', this.prefs)
      return this.emit()
    }
    if (op === 'refresh') {
      this.web.clear()
      return this.emit()
    }
    if (op === 'power') {
      this.level = value
      this.charging = args?.charging
      this.saver = args?.saver
      require('../core/mobile-power.cjs').apply(this)
      for (const c of this.clients.values()) {
        c.pool.budget.battery = value
        c.pool.budget.tick()
      }
      return
    }
    if (op === 'insights')
      return require('../core/resources.cjs').inspect(
        c,
        this.hosts.get(key),
        args,
      )
    if (op === 'stats') {
      this.send({ storage: this.vault.usage() })
      return
    }
    if (op === 'identity') {
      check(!this.identity, 'An identity already exists')
      this.identity = { seed: newSeed(), profile: profile({ name }) }
      if (community === false) this.db.set('communityLeft', true)
      this.db.set('identity', this.identity)
      this.openFriends()
      const route = this.addCommunity()
      if (route) await this.connect(route)
    } else {
      check(this.identity, 'Create your phone identity first')
      if (op === 'gif') {
        check(
          this.prefs.discovery !== false,
          'Enable Internet discovery to search GIFs',
        )
        const gifs = this.gifs
        const result = await gifs.run({ action, text, index, uid })
        if (action !== 'select') return result
        check(gifs === this.gifs, 'Account changed')
        // Keep the file on the engine side of Android's 64 KiB request bridge.
        const token = require('node:crypto').randomUUID()
        this.gifDraft = { token, file: result }
        return { ...result, token }
      }
      if (op === 'mobileDraft' && c) {
        check(
          (c.meta?.channels.some((ch) => ch.id === room) ||
            (room.startsWith('dm:') &&
              room.slice(3).split(',').includes(c.me))) &&
            typeof text === 'string' &&
            text.length <= 8000,
        )
        const drafts = {
          ...this.db.get('mobileDrafts'),
          [room.startsWith('dm:') ? room : c.key + room]: { text },
        }
        this.db.set('mobileDrafts', drafts)
        require('../core/sync.cjs').queue(c, { ...this.prefs, drafts })
        return
      }
      if (op === 'mobileDrafts') return this.db.get('mobileDrafts') || {}
      if (op === 'searchNetwork')
        return require('../core/chat-tools.cjs').results(c, text, this.prefs)
      if (op === 'markRead') {
        if (this.background) return
        if (
          require('../core/unread.cjs').mark(
            this.allChats(),
            account,
            key,
            room,
            last,
          )
        )
          this.emit()
        return
      }
      if (op === 'reading') {
        if (c && account === c.me)
          require('../core/reading.cjs').save(this.db, c.key, room, value)
        return
      }
      if (op === 'checkUpdate') {
        if (manual)
          check(
            this.prefs.discovery !== false,
            'Enable Internet discovery to check for updates.',
          )
        if (
          this.prefs.discovery === false ||
          (this.prefs.checkUpdates === false && !manual)
        )
          return null
        return updates.check(this.db, manual === true)
      }
      if (op === 'installUpdate') {
        check(
          this.prefs.discovery !== false &&
            (this.prefs.checkUpdates !== false || manual === true),
        )
        const db = this.db
        const file = await updates.download(
          db,
          value,
          require('node:path').join(process.argv[2], 'updates'),
          (updateProgress) => this.send({ updateProgress }),
          manual === true,
        )
        check(
          db === this.db &&
            this.prefs.discovery !== false &&
            (this.prefs.checkUpdates !== false || manual === true),
        )
        await require('node:fs/promises').rename(
          file,
          require('node:path').join(process.argv[2], 'updates', 'verified.apk'),
        )
        return
      }
      if (op === 'dismissUpdate') return updates.dismiss(this.db, value)
      if (op === 'directory') return directory.browse(this.clients)
      if (op === 'orderNetworks') {
        this.routes = require('../core/order.cjs').reorder(
          this.routes,
          entryId,
          target,
          after,
        )
        // Keep the same conversation open, including the implicit first selection.
        if (!this.selected.key) this.select(this.clients.keys().next().value)
        const ordered = new Map(this.clients)
        this.clients.clear()
        for (const route of this.routes)
          this.clients.set(route.key, ordered.get(route.key))
        this.db.set('routes', this.routes)
        return this.emit()
      }
      if (op === 'profile') {
        accounts.update(this.db, this.identity, this.clients, account)
        return this.emit()
      }
      // Saving a local mixer change must not reconfigure live peer links.
      if (op === 'callMedia') {
        check(user === id(this.identity.seed), 'Account changed')
        const media = require('../core/call-media.cjs')
        const callMedia = {
          levels: media.volumes(args?.levels),
          movieVolume: media.movieVolume(args?.movieVolume),
          quality: media.quality(args?.quality, true),
        }
        this.prefs = { ...this.prefs, callMedia }
        this.db.set('mobilePrefs', this.prefs)
        return this.emit()
      }
      if (op === 'settings') {
        const opt = (key, list) =>
          list.includes(settings[key]) ? settings[key] : list[0]
        const ice = field(settings.ice || '', 300)
        check(
          !ice || /^(stun|turn|turns):[^\s/]+$/.test(ice),
          'Check the STUN or TURN URL',
        )
        const prefs = {
          callMedia: this.prefs.callMedia,
          missed: settings.missed?.slice(0, 30),
          streamer: !!settings.streamer,
          mutedUntil: settings.mutedUntil || {},
          folders: settings.folders ?? this.prefs.folders,
          adaptivePower:
            settings.adaptivePower ?? this.prefs.adaptivePower ?? true,
          keepConnected:
            settings.keepConnected === undefined
              ? this.prefs.keepConnected === true
              : settings.keepConnected === true,
          alerts: settings.alerts !== false,
          dmAlerts: settings.dmAlerts !== false,
          channelAlerts: opt('channelAlerts', ['mentions', 'all', 'off']),
          networkAlerts: Object.fromEntries(
            Object.entries(settings.networkAlerts || {}).filter(
              ([k, v]) =>
                this.routes.some((r) => r.key === k) &&
                ['mentions', 'all', 'off'].includes(v),
            ),
          ),
          theme: opt('theme', ['dark', 'light', 'contrast']),
          accent: opt('accent', ['cyan', 'green', 'purple', 'amber']),
          size: opt('size', ['15', '13', '17', '20']),
          compact: !!settings.compact,
          reduced: !!settings.reduced,
          raw: !!settings.raw,
          voiceSounds: settings.voiceSounds !== false,
          facing: opt('facing', ['user', 'environment']),
          width: opt('width', ['640', '320', '1280']),
          ice,
          turnUser: field(settings.turnUser || '', 128),
          turnPass: field(settings.turnPass || '', 512),
          messageTone: opt('messageTone', [
            'bubble',
            'orbit',
            'sprout',
            'pixel',
            'prism',
            'off',
          ]),
          mentionTone: opt('mentionTone', [
            'prism',
            'bubble',
            'orbit',
            'sprout',
            'pixel',
            'off',
          ]),
          checkUpdates: settings.checkUpdates !== false,
          discovery: settings.discovery !== false,
          directFriends: settings.directFriends !== false,
          webMembers: settings.webMembers === true,
          gateway: field(settings.gateway || '', 320),
        }
        const endpoint = WebAccess.gateway(prefs.gateway)
        if ((prefs.gateway || '') !== (this.prefs.gateway || '')) {
          this.web.clear()
          this.web.endpoint = endpoint
        }
        this.db.set('mobilePrefs', prefs)
        this.prefs = prefs
        require('../core/mobile-power.cjs').apply(this)
        for (const client of this.clients.values())
          require('../core/sync.cjs').queue(client, {
            ...prefs,
            drafts: this.db.get('mobileDrafts'),
          })
        this.friends?.configure({ ...prefs, isolated: !this.autoCommunity })
        const route = this.addCommunity()
        if (route) await this.connect(route)
        return this.emit()
      }
      if (op === 'join' || op === 'create' || op === 'joinPublic') {
        check(this.routes.length < 32, 'Network limit reached')
        let route
        if (op === 'create') {
          if (internet && bridge) address(bridge.trim())
          const opts = {
            seed: newSeed(),
            owner: id(this.identity.seed),
            name,
            hosting: 'community',
            internet: internet === true,
            bridge: internet ? bridge?.trim() : '',
          }
          const h = await new Host(this.db, opts, photo).start()
          h.onRouting = () => this.update()
          this.hosts.set(h.key, h)
          route = {
            key: h.key,
            hosts: [{ host: '127.0.0.1', port: opts.port }],
            local: opts,
          }
        } else if (op === 'joinPublic') {
          check(!this.clients.has(key), 'Already joined')
          route = directory.route(key, false, card)
          if (typeof name === 'string') route.publicName = name.slice(0, 48)
        } else {
          const account = this.identity
          route = await shortLinks.resolve(link.trim(), {
            internet: internet === true,
          })
          check(
            account === this.identity && this.routes.length < 32,
            'Account changed. Try again.',
          )
          route.internet = route.publicDht && internet !== false
          check(
            route.hosts.length || route.internet,
            'Enable Internet discovery for this invite',
          )
        }
        const existing = this.clients.get(route.key)
        if (existing) {
          if (existing.route.local) {
            this.select(route.key)
            return this.emit()
          }
          await existing.stop()
          this.routes = this.routes.filter((x) => x.key !== route.key)
        }
        if (route.key === directory.COMMUNITY) this.db.del('communityLeft')
        this.db.del('declined:' + route.key)
        this.routes.push(route)
        this.db.set('routes', this.routes)
        await this.connect(route)
        this.select(route.key)
      } else {
        check(c, 'Select a Network')
        if (op === 'readImage' || op === 'readAudio') {
          const message =
            c.messages.get(uid) ||
            c.outbox().find((item) => item.id === uid) ||
            (c.archived &&
              [...c.archived(this.allChats())].find((m) => m.id === uid))
          const url = message?.file?.url
          if (message?.room !== room) return null
          if (op === 'readAudio')
            return url?.startsWith('data:audio/webm;base64,') ? url : null
          if (!/^data:image\/(gif|webp|png|jpe?g);base64,/.test(url))
            return null
          if (action === 'browser')
            return require('../core/image-view.cjs').browserImage(url)
          return url
        }
        if (op === 'friend') {
          check(
            c.meta &&
              !c.meta.standby &&
              ['add', 'accept', 'remove', 'link'].includes(action),
            'Friend requests unavailable',
          )
          await c.request('friend', { user, action, trusted })
          return this.emit()
        }
        if (
          [
            'reports',
            'studio',
            'watch',
            'devices',
            'syncDevice',
            'pageAlias',
            'transferPart',
            'resolveReport',
            'report',
            'automod',
          ].includes(op)
        ) {
          const result = await c.request(op, args)
          if (op === 'transferPart') return result
          this.emit()
          return result
        }
        if (op === 'guide' || op === 'flair') {
          await c.request(op, args)
          return this.emit()
        }
        if (op === 'manage') {
          check(
            c.meta && !c.meta.standby && admin(c.meta, c.me),
            'Administrator permission required',
          )
          check(
            [
              'hosting',
              'listing',
              'networkPhoto',
              'community',
              'expression',
              'rename',
              'customRole',
              'updateRole',
              'dropRole',
              'kick',
              'ban',
              'unban',
              'timeout',
              'transfer',
              'role',
              'moveChannel',
              'remove',
              'channel',
              'revoke',
            ].includes(action),
          )
          await c.request(action, args)
          return this.emit()
        }
        if (op === 'leaveNetwork') {
          check(
            !c.route.local && c.meta?.owner !== c.me,
            'Transfer ownership first',
          )
          check(!c.activeVoice && this.callKey !== key, 'Leave the call first')
          check(
            c.status === 'Connected' && !c.delegate,
            'Reconnect to the primary to leave',
          )
          await c.request('leave')
          this.removeMembership(c)
          return this.emit()
        }
        if (op === 'role' || op === 'customRole') {
          check(
            c.meta?.owner === c.me && !c.meta.standby,
            'Primary owner required',
          )
          await c.request(
            op,
            op === 'role'
              ? { user, role, roles, previousRoles }
              : {
                  name,
                  color,
                  post,
                  voice,
                  watchPlayback,
                  mentionRoles,
                  mentionEveryone,
                  mentionHere,
                },
          )
          return this.emit()
        }
        if (op === 'networkPhoto') {
          await c.request('networkPhoto', { photo })
          return this.emit()
        }
        if (op === 'voice') {
          if (room) {
            check(
              this.selected.key === key ||
                this.callKey === key ||
                (c.route.independent &&
                  !this.allChats().has(this.selected.key) &&
                  room === c.room),
              'Select this Network first',
            )
            check(
              !this.callKey || this.callKey === key,
              'Disconnect your current call first',
            )
          }
          if (!room && this.callKey === key) this.callKey = null
          await c.request('voice', { room, takeover })
          if (room) this.callKey = key
          require('../core/mobile-power.cjs').apply(this)
          return this.emit()
        }
        if (op === 'signal') return c.signal(room, to, value)
        if (op === 'media') return c.media.start(room, to, localIce)
        if (op === 'select') this.select(key, room)
        else if (op === 'more') this.limit += 80
        else if (op === 'earlier') {
          check(
            key === this.selected.key ||
              key === this.clients.values().next().value?.key,
          )
          c.history(room, true)
          this.limit += 25
        } else if (op === 'reach') {
          const h = this.hosts.get(key)
          check(h, 'Resume this Network before changing Internet access')
          await h.configureInternet(on === true, bridge?.trim())
          this.db.set('routes', this.routes)
        } else if (op === 'primary') {
          const route = c.route
          check(route.local, 'Only local Networks can pause hosting')
          if (on && !this.hosts.has(key)) {
            const h = new Host(this.db, route.local)
            h.onRouting = () => this.update()
            await h.start()
            this.hosts.set(key, h)
            route.paused = false
            this.db.set('routes', this.routes)
            c.start()
          } else if (!on && this.hosts.has(key)) {
            route.paused = true
            this.db.set('routes', this.routes)
            await c.stop()
            await this.hosts.get(key).stop()
            this.hosts.delete(key)
          }
        } else if (op === 'post') {
          const welcome = action === 'welcome'
          if (welcome)
            check(
              c.meta?.welcomes?.some(
                (x) => x.id === reply && x.room === room,
              ) &&
                typeof value === 'string' &&
                Object.hasOwn(this.greetings, value),
              'Welcome message unavailable',
            )
          else if (value)
            check(this.gifDraft?.token === value, 'Choose the GIF again')
          const file = welcome
            ? { name: value + '.gif', url: this.greetings[value] }
            : value
              ? this.gifDraft.file
              : undefined
          check(
            typeof text === 'string' &&
              (text.trim() || file || files?.length) &&
              text.length <= 8000,
            'Write up to 8000 characters',
          )
          if (reply && !welcome)
            check(
              c.messages.get(reply)?.room === room ||
                (room.startsWith('dm:') &&
                  [...this.allChats().values()].some(
                    (client) => client.messages.get(reply)?.room === room,
                  )),
              'Original message unavailable',
            )
          if (poll !== undefined)
            check(
              text.trim() &&
                !file &&
                Array.isArray(poll) &&
                poll.length >= 2 &&
                poll.length <= 10 &&
                poll.every(
                  (option) =>
                    typeof option === 'string' &&
                    option.trim() &&
                    option.length <= 128,
                ) &&
                new Set(poll.map((option) => option.trim().toLowerCase()))
                  .size === poll.length,
              'Choose 2 to 10 different answers',
            )
          c.post(room, {
            text: text.trim(),
            mentions,
            reply,
            file,
            poll,
            files,
            expires,
          })
          if (file && !welcome) this.gifDraft = null
        } else if (['edit', 'delete', 'reaction', 'vote'].includes(op)) {
          const item = c.messages.get(uid)
          check(item && item.room === room, 'Original message unavailable')
          if (op === 'edit' || op === 'delete') {
            check(item.author === c.me, 'Only the author can do that')
            if (op === 'edit') text = field(text, 8000, true)
            c.post(room, op === 'edit' ? { text, mentions } : {}, op, uid)
          } else if (op === 'reaction') {
            const emoji = field(
              text,
              !room.startsWith('dm:') && /^:gnode:[\w-]{24}$/.test(text)
                ? 31
                : 16,
              true,
            )
            const active = !item.reactions[emoji]?.includes(c.me)
            c.post(room, { text: emoji, active }, op, uid)
          } else {
            check(
              Number.isInteger(index) &&
                index >= 0 &&
                index < item.poll?.length,
              'Invalid option',
            )
            c.post(room, { index }, op, uid)
          }
        } else if (op === 'retry') {
          const msg = c.pending.find((x) => x.event.data.uid === uid)
          if (msg) {
            delete msg.failed
            c.savePending()
            c.flush()
          }
        } else if (op === 'volunteer') await c.pool.volunteer(on === true)
        else if (op === 'invite') {
          const invite = await c.request('invite', {
            days,
            uses,
            reusable,
            role: 'member',
          })
          this.send({ invite })
        } else if (op === 'cancel') {
          check(
            (!c.meta || c.status === 'Denied') && !c.route.local,
            'Only pending joins can be cancelled',
          )
          this.removeMembership(c)
        } else throw Error('Unknown request')
      }
    }
    this.emit()
  }
}
module.exports = Peer
