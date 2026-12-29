const { EventEmitter } = require('node:events')
const { parse } = require('./transport.cjs')
const { check, id, decode, newSeed } = require('./crypto.cjs')
const Client = require('./client.cjs')
const Store = require('./store.cjs')
const { admin, field } = require('./rules.cjs')
const { roleIds } = require('./roles.cjs')

// Each instance uses one normal member identity and one Network.
class Bot extends EventEmitter {
  constructor({
    seed,
    invite,
    name = 'Gnode bot',
    store,
    channels = [],
    internet = false,
  }) {
    super()
    check(seed && invite, 'Supply a bot identity and invite')
    this.me = id(seed)
    this.owned = !store
    this.store = store || new Store(':memory:', decode(newSeed()))
    this.client = new Client(
      this.store,
      seed,
      { name: field(name, 32, true) },
      parse(invite),
      { internet },
    )
    this.allowed = new Set(channels)
    this.handlers = new Map()
    this.rate = new Map()
    this.client.on('message', (m) =>
      this.dispatch(m).catch((e) => this.emit('warning', e.message)),
    )
    this.client.on('warning', (msg) => this.emit('warning', msg))
    this.client.on('change', () => {
      if (this.client.status !== this.status) {
        this.status = this.client.status
        this.emit('status', this.status)
      }
    })
  }
  command(name, run, { staff = false, role, cooldown = 1500 } = {}) {
    check(
      /^[a-z][a-z0-9_-]{0,30}$/.test(name) &&
        typeof run === 'function' &&
        !this.handlers.has(name),
      'Invalid or duplicate command',
    )
    check(Number.isFinite(cooldown) && cooldown >= 0, 'Invalid cooldown')
    this.handlers.set(name, { run, staff, role, cooldown })
    return this
  }
  async dispatch(m) {
    const c = this.client
    if (
      c.status !== 'Connected' ||
      m.author === this.me ||
      m.room.startsWith('dm:') ||
      !m.text?.startsWith('/') ||
      (this.allowed.size && !this.allowed.has(m.room))
    )
      return
    const [name, ...args] = m.text.slice(1).trim().split(/\s+/)
    const access = c.meta.members[this.me]?.bot
    if (
      access &&
      (access.paused ||
        !access.rooms.includes(m.room) ||
        !access.commands.includes(name))
    )
      return
    const entry = this.handlers.get(name),
      person = c.meta.members[m.author]
    if (
      !entry ||
      !person ||
      (entry.staff && !admin(c.meta, m.author)) ||
      (entry.role && !roleIds(person).includes(entry.role))
    )
      return
    const key = m.author + ':' + name,
      now = Date.now()
    if (this.rate.get(key) > now) return
    this.rate.set(key, now + entry.cooldown)
    const reply = (text) =>
      c.post(m.room, { reply: m.id, text: field(text, 4000, true) })
    await entry.run({ args, room: m.room, author: m.author, id: m.id, reply })
  }
  start() {
    this.client.start()
    return this
  }
  async stop() {
    await this.client.stop()
    if (this.owned) this.store.close()
  }
}
module.exports = { Bot }
