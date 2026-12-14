const Client = require('../core/client.cjs')
const Host = require('../core/host.cjs')
const { parse, address } = require('../core/transport.cjs')
const { id, newSeed, check } = require('../core/crypto.cjs')
const { profile, audience } = require('../core/rules.cjs')
const { eligible } = require('../core/hosting.cjs')

class Peer {
  constructor(db, send) {
    this.db = db
    this.send = send
    this.clients = new Map()
    this.hosts = new Map()
    this.identity = db.get('identity')
    this.routes = db.get('routes') || []
    this.selected = db.get('selected') || {}
    this.limit = 80
  }
  async start() {
    for (const route of this.routes) await this.connect(route)
    this.emit()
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
    this.clients.set(c.key, c)
    c.on('change', () => this.update())
    c.on('signal', (data) => this.send({ signal: { key: c.key, data } }))
    c.on('warning', (message) => this.send({ notice: String(message) }))
    if (!route.local || this.hosts.has(route.key)) c.start()
  }
  update() {
    if (!this.timer) this.timer = setTimeout(() => this.emit(), 65)
  }
  select(key, room) {
    check(this.clients.has(key), 'Unknown Network')
    this.selected = { key, room }
    this.db.set('selected', this.selected)
    this.limit = 80
  }
  emit() {
    clearTimeout(this.timer)
    this.timer = null
    const { key, room } = this.selected
    const c = this.clients.get(key) || this.clients.values().next().value
    const state = {
      name: this.identity?.profile.name,
      me: this.identity && id(this.identity.seed),
      networks: [...this.clients.values()].map((x) => ({
        key: x.key,
        name: x.meta?.name || 'Joining Network',
        status: x.status,
      })),
      serving: [...this.clients.values()].some(
        (x) => x.pool.report.enabled || this.hosts.has(x.key),
      ),
    }
    if (c) {
      const h = this.hosts.get(c.key)
      const m = c.meta,
        p = m?.sharing
      const channels = m?.channels.filter((x) => x.type !== 'voice') || []
      const messages = [
        ...c.messages.values(),
        ...c
          .outbox()
          .filter((x) => x.kind === 'message' && !c.messages.has(x.id)),
      ]
      const dms = [
        ...new Set(
          messages.map((x) => x.room).filter((x) => x.startsWith('dm:')),
        ),
      ]
      let active = channels.find((x) => x.id === room)?.id || channels[0]?.id
      if (room?.startsWith('dm:') && m) {
        try {
          audience(m, room, c.me)
          active = room
        } catch {}
      }
      const rows = messages.filter((x) => x.room === active)
      const people = Object.entries(m?.members || {}).map(([id, u]) => ({
        id,
        name: u.name,
        online: u.presence !== 'offline',
        voice: u.voice,
        role: u.role,
      }))
      Object.assign(state, {
        key: c.key,
        network: m?.name,
        status: c.status,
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
        pool: c.pool.report,
        channels,
        voiceChannels: m?.channels.filter((x) => x.type === 'voice') || [],
        dms,
        people,
        more: rows.length > this.limit,
        messages: rows.slice(-this.limit).map((x) => ({
          id: x.id,
          author: x.author,
          time: x.time,
          pending: x.pending,
          failed: x.failed,
          text: x.text,
          file: x.file?.name,
          edited: x.edited,
          reactions: x.reactions,
        })),
      })
    }
    this.send({ state })
  }
  async run({
    op,
    key,
    room,
    text,
    name,
    link,
    on,
    uid,
    internet,
    bridge,
    to,
    value,
    localIce,
  }) {
    const c = this.clients.get(key)
    if (op === 'leaveCalls') {
      for (const client of this.clients.values())
        if (client.meta?.members[client.me]?.voice)
          client.request('voice').catch(() => {})
      return
    }
    if (op === 'refresh') return this.emit()
    if (op === 'identity') {
      check(!this.identity, 'An identity already exists')
      this.identity = { seed: newSeed(), profile: profile({ name }) }
      this.db.set('identity', this.identity)
    } else {
      check(this.identity, 'Create your phone identity first')
      if (op === 'join' || op === 'create') {
        check(this.routes.length < 16, 'Network limit reached')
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
          const h = await new Host(this.db, opts).start()
          h.onRouting = () => this.update()
          this.hosts.set(h.key, h)
          route = {
            key: h.key,
            hosts: [{ host: '127.0.0.1', port: opts.port }],
            local: opts,
          }
        } else {
          route = parse(link.trim())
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
        this.routes.push(route)
        this.db.set('routes', this.routes)
        await this.connect(route)
        this.select(route.key)
      } else {
        check(c, 'Select a Network')
        if (op === 'voice') {
          if (room)
            check(this.selected.key === key, 'Select this Network first')
          await c.request('voice', { room })
          return this.emit()
        }
        if (op === 'signal') return c.signal(room, to, value)
        if (op === 'media') return c.media.start(room, to, localIce)
        if (op === 'select') this.select(key, room)
        else if (op === 'more') this.limit = Math.min(500, this.limit + 80)
        else if (op === 'reach') {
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
          check(
            typeof text === 'string' && text.trim() && text.length <= 8000,
            'Write up to 8000 characters',
          )
          c.post(room, { text: text.trim() })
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
            days: 1,
            uses: 1,
            role: 'member',
          })
          this.send({ invite })
        } else if (op === 'cancel') {
          check(
            (!c.meta || c.status === 'Denied') && !c.route.local,
            'Only pending joins can be cancelled',
          )
          await c.stop()
          this.clients.delete(key)
          this.routes = this.routes.filter((x) => x.key !== key)
          this.db.set('routes', this.routes)
        } else throw Error('Unknown request')
      }
    }
    this.emit()
  }
}
module.exports = Peer
