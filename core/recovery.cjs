const { entropyToMnemonic, mnemonicToEntropy } = require('@scure/bip39')
const { wordlist } = require('@scure/bip39/wordlists/english')
const {
  check,
  decode,
  encode,
  id,
  isKey,
  verify,
  token,
  backupKey,
  protectWithKey,
  protect,
  restore,
} = require('./crypto.cjs')
const accounts = require('./accounts.cjs')
const { profile } = require('./rules.cjs')
const { address } = require('./transport.cjs')

const maxBytes = 32 * 1024 * 1024
const tooBig =
  'This backup exceeds 32 MiB. Save a smaller file without history or hosting.'
const format = 'gnode-account-v1'
const day = 86400000

// Encode the existing signing seed directly. A BIP39 wallet's derived seed
// would change every existing public ID.
function words(seed) {
  check(isKey(seed), 'Account unavailable')
  return entropyToMnemonic(decode(seed), wordlist)
}
function fromWords(input, name) {
  const phrase = String(input).trim().toLowerCase().split(/\s+/).join(' ')
  check(
    phrase.split(' ').length === 24 && phrase.length < 256,
    'Enter all 24 Gnode words in order.',
  )
  let seed
  try {
    seed = encode(mnemonicToEntropy(phrase, wordlist))
  } catch {
    throw Error('Check the spelling and order of your 24 words.')
  }
  return {
    format,
    account: {
      v: 1,
      seed,
      profile: profile({ name }),
      revision: 0,
      routes: [],
      communityLeft: true,
    },
    records: [],
    phrase: true,
  }
}

// Only portable preferences. Never transfer device IDs, relay credentials,
// startup flags, session or automatic-backup keys.
function settings(p = {}) {
  const prefs = {}
  for (const k of ['theme', 'accent', 'size', 'messageTone', 'mentionTone'])
    if (typeof p[k] === 'string' && /^[\w-]{1,24}$/.test(p[k])) prefs[k] = p[k]
  for (const k of [
    'compact',
    'reduced',
    'voiceSounds',
    'checkUpdates',
    'raw',
    'alerts',
    'dmAlerts',
    'discreet',
  ])
    if (typeof p[k] === 'boolean') prefs[k] = p[k]
  const modes = ['all', 'mentions', 'off']
  if (modes.includes(p.channelAlerts)) prefs.channelAlerts = p.channelAlerts
  if (p.networkAlerts)
    prefs.networkAlerts = Object.fromEntries(
      Object.entries(p.networkAlerts).filter(
        ([key, mode]) => isKey(key) && modes.includes(mode),
      ),
    )
  if (Array.isArray(p.muted))
    prefs.muted = p.muted.filter((x) => typeof x === 'string' && x.length < 150)
  if (Array.isArray(p.blocked)) prefs.blocked = p.blocked.filter(isKey)
  return prefs
}

function snapshot(db, mobile, { history, hosting }) {
  const identity = db.get('identity')
  check(identity, 'Create an identity first')
  const networks = db.get(mobile ? 'routes' : 'networks') || []
  const records = []
  let budget = maxBytes
  function events(scope) {
    const list = []
    for (const row of db.rows(scope)) {
      budget -= Buffer.byteLength(JSON.stringify(row))
      check(budget > 0, tooBig)
      list.push(row)
    }
    return list
  }
  const account = {
    v: 1,
    seed: identity.seed,
    profile: identity.profile,
    revision: identity.revision || 0,
    communityLeft: !!db.get('communityLeft'),
    routes: [],
  }
  for (const n of networks) {
    const route = n.route || n,
      key = route.key,
      local = n.options || route.local
    const meta = db.get('client:' + key)
    if (!meta && !local && (route.code || route.publicJoin)) continue
    const record = { key, meta, rows: history ? events('client:' + key) : [] }
    const info = local
      ? {
          key,
          hosts: require('./transport.cjs').endpoints(local.port),
          publicDht: !!local.internet,
          bridge: local.bridge || undefined,
        }
      : route
    // Re-fetch messages omitted from a lightweight file without replaying old alerts.
    account.routes.push({
      ...info,
      historyThrough: db.get('primaryCursor:' + key) || info.historyThrough,
      internet: !!(n.internet ?? info.publicDht),
    })
    if (hosting && local) {
      check(
        !local.secondary && !db.get('fenced:' + key),
        'Replicated hosts require a separate migration.',
      )
      record.host = {
        seed: local.seed,
        port: local.port,
        state: db.get('host:' + key),
        rows: events('host:' + key),
      }
    }
    records.push(record)
  }
  return {
    format,
    date: Date.now(),
    account: accounts.validate(account),
    records,
    prefs: settings(db.get(mobile ? 'mobilePrefs' : 'prefs')),
  }
}

function validate(data) {
  check(
    data?.format === format,
    'Select an account backup. Use the desktop restore option for older device backups.',
  )
  const account = accounts.validate(data.account)
  const me = id(account.seed)
  check(
    Array.isArray(data.records) &&
      data.records.length === account.routes.length,
  )
  let hosts = 0,
    count = 0
  for (const [i, record] of data.records.entries()) {
    const { key, meta, host, rows } = record
    check(key === account.routes[i].key && Array.isArray(rows))
    if (meta)
      check(
        meta.key === key && meta.members?.[me] && Array.isArray(meta.channels),
      )
    if (host) {
      check(
        isKey(host.seed) &&
          id(host.seed) === key &&
          host.state?.owner === me &&
          Array.isArray(host.state.channels) &&
          host.state.members?.[me] &&
          Array.isArray(host.rows),
        'Invalid hosted Network',
      )
      check(Number.isInteger(host.port) && host.port > 0 && host.port < 65536)
      hosts++
    }
    for (const [list, primary] of [
      [rows, false],
      [host?.rows || [], true],
    ]) {
      const seen = new Set()
      for (const row of list) {
        const item = primary ? row : row.item
        const { data: d, sig } = item.event
        check(
          d.network === key &&
            /^[\w-]{24}$/.test(d.uid) &&
            !seen.has(d.uid) &&
            verify(d.author, d, sig) &&
            (primary || d.boxes[me]),
          'Invalid history in backup',
        )
        check(
          Number.isSafeInteger(item.seq) &&
            item.seq > 0 &&
            item.seq < Number.MAX_SAFE_INTEGER - 1000000,
        )
        seen.add(d.uid)
        if (!primary && d.kind === 'message') count++
      }
    }
  }
  return { account, me, hosts, count }
}

function install(
  root,
  mobile,
  data,
  { internet = false, hosting = false } = {},
) {
  const { account, me } = validate(data)
  const known = accounts.list(root)
  if (known.some((x) => x.key === me)) {
    check(
      data.phrase,
      'This account already exists here. Switch to it under Linked devices. No data was replaced.',
    )
    return me
  }
  check(known.length < 8, 'This device already has eight accounts')
  const prefix = known.length ? 'account:' + me + ':' : ''
  const items = [],
    events = [],
    networks = []
  const set = (k, v) => items.push([prefix + k, v])
  const { seed, profile, revision } = account
  for (const [i, entry] of account.routes.entries()) {
    const { key, meta, host, rows } = data.records[i]
    const route = { ...entry, internet: !!(internet && entry.internet) }
    if (meta) set('client:' + key, meta)
    for (const row of rows)
      events.push([
        prefix + 'client:' + key,
        row.item.event.data.uid,
        { item: row.item, via: row.via, delivery: row.delivery },
      ])
    let options
    if (host && hosting) {
      const online = !!(internet && route.publicDht)
      if (online && route.bridge) address(route.bridge)
      options = {
        owner: me,
        seed: host.seed,
        port: host.port,
        name: host.state.name,
        internet: online,
        bridge: online ? route.bridge || '' : '',
      }
      set('host:' + key, host.state)
      for (const row of host.rows) {
        const { seq, ...value } = row
        events.push([prefix + 'host:' + key, row.event.data.uid, value, seq])
      }
      route.hosts = [{ host: '127.0.0.1', port: host.port }]
    }
    networks.push(
      mobile
        ? options
          ? { ...route, local: options }
          : route
        : { route, internet: route.internet, ...(options ? { options } : {}) },
    )
  }
  set(mobile ? 'routes' : 'networks', networks)
  const prefs = settings(data.prefs)
  set(
    mobile ? 'mobilePrefs' : 'prefs',
    mobile
      ? { ...prefs, discovery: !!internet }
      : {
          mode: 'standard',
          alerts: true,
          tray: true,
          fps: '30',
          width: '1920',
          size: '15',
          ...prefs,
          internet: !!internet,
          webMembers: false,
        },
  )
  if (account.communityLeft) set('communityLeft', true)
  set('identity', { seed, profile, revision })
  if (known.length)
    items.push(['otherAccounts', [...known.slice(1).map((x) => x.key), me]])
  root.import({ items, events })
  return me
}

class Recovery {
  constructor(root, mobile, files, activate, busy) {
    this.root = root
    this.mobile = mobile
    this.files = files
    this.activate = activate
    this.busy = busy
  }
  clear() {
    clearTimeout(this.expiry)
    this.pending = null
  }
  async run(a) {
    const { action, password } = a
    const db = accounts.active(this.root)
    const identity = db.get('identity')
    const me = identity && id(identity.seed)
    // The previous screen can unmount after a successful account switch.
    // Its cleanup must not affect the new account's preview.
    if (action === 'cancel') {
      if (this.pending?.me === a.account) this.clear()
      return
    }
    check(
      (a.account || null) === (me || null),
      'Account changed. Reopen recovery.',
    )
    check(!this.working, 'Another backup or restore is in progress.')
    this.working = true
    try {
      const current = () =>
        check(
          accounts.active(this.root).get('identity')?.seed === identity?.seed,
          'Account changed.',
        )
      if (action === 'read' || action === 'phrase') {
        this.clear()
        check(!this.busy(), 'Leave the call first.')
        let data
        if (action === 'phrase') data = fromWords(a.words, a.name)
        else {
          check(
            typeof password === 'string' && password.length >= 10,
            'Enter your file password.',
          )
          const file = await this.files.read()
          if (!file) return null
          check(file.length <= maxBytes, tooBig)
          try {
            data = restore(file, password)
          } catch {
            throw Error('Check your password and backup file.')
          }
          check(!data?.phrase, 'Invalid account file')
        }
        current()
        const { account, me: key, hosts, count } = validate(data)
        const ticket = token()
        this.pending = { data, ticket, me }
        this.expiry = setTimeout(() => this.clear(), 120000)
        this.expiry.unref?.()
        return {
          ticket,
          key,
          name: account.profile.name,
          networks: account.routes.length,
          hosts,
          count,
          date: data.date,
          phrase: !!data.phrase,
        }
      }
      if (action === 'apply') {
        check(!this.busy(), 'Leave the call first.')
        const job = this.pending
        check(
          job && job.me === me && job.ticket === a.ticket,
          'Preview expired. Try again.',
        )
        this.clear()
        const key = install(this.root, this.mobile, job.data, {
          internet: a.internet === true,
          hosting: a.hosting === true,
        })
        await this.activate(key)
        return true
      }
      check(identity, 'Sign in first')
      const cfg = db.get('recovery') || {}
      const status = () => ({
        locked: !!cfg.guard,
        confirmed: !!cfg.confirmed,
        last: cfg.last || 0,
        auto: !!cfg.auto,
        failed: !!cfg.failed,
      })
      if (action === 'status') return status()
      if (action === 'show') {
        check(
          typeof password === 'string' && password.length >= 10,
          'Use at least 10 characters.',
        )
        if (cfg.guard) {
          try {
            check(restore(decode(cfg.guard), password) === me)
          } catch {
            throw Error('Incorrect phrase password.')
          }
        } else {
          check(a.confirm === password, 'Passwords must match.')
          cfg.guard = encode(protect(me, password))
          db.set('recovery', cfg)
        }
        return { words: words(identity.seed) }
      }
      if (action === 'confirm') {
        const list = words(identity.seed).split(' ')
        check(
          [3, 12, 21].every(
            (i) => a.answers?.[i]?.trim().toLowerCase() === list[i],
          ),
          'Check the three words and try again.',
        )
        cfg.confirmed = true
      } else if (action === 'stop') {
        delete cfg.auto
        delete cfg.failed
      } else if (['save', 'schedule', 'tick'].includes(action)) {
        const automatic = action === 'tick'
        if (
          automatic &&
          (!cfg.auto || this.busy() || Date.now() - cfg.lastAuto < day)
        )
          return
        if (!automatic)
          check(
            typeof password === 'string' && password === a.confirm,
            'Passwords must match.',
          )
        const options = automatic
          ? cfg.auto
          : {
              history: !!a.history,
              hosting: !!a.hosting,
              secret: backupKey(password),
            }
        if (action === 'schedule') {
          options.directory = await this.files.folder()
          if (!options.directory) return null
        }
        current()
        try {
          const backup = snapshot(db, this.mobile, options)
          validate(backup)
          const file = protectWithKey(backup, options.secret)
          check(file.length <= maxBytes, tooBig)
          const name =
            'Gnode-' +
            me.slice(0, 8) +
            '-' +
            new Date().toISOString().replace(/[:.]/g, '-') +
            '.gnode'
          if (!(await this.files.write(file, name, options.directory)))
            return null
          current()
          if (action === 'schedule') cfg.auto = options
          cfg.last = Date.now()
          if (action !== 'save') {
            cfg.lastAuto = cfg.last
            delete cfg.failed
          }
        } catch (e) {
          if (automatic) {
            cfg.failed = true
            db.set('recovery', cfg)
          }
          throw e
        }
      } else throw Error('Invalid recovery operation')
      db.set('recovery', cfg)
      return status()
    } finally {
      this.working = false
    }
  }
  start() {
    const tick = () => {
      const seed = accounts.active(this.root).get('identity')?.seed
      if (seed) this.run({ action: 'tick', account: id(seed) }).catch(() => {})
    }
    this.timer = setInterval(tick, 30 * 60 * 1000)
    this.timer.unref()
    this.first = setTimeout(tick, 30000)
    this.first.unref()
  }
  stop() {
    this.clear()
    clearInterval(this.timer)
    clearTimeout(this.first)
  }
}
module.exports = {
  Recovery,
  words,
  fromWords,
  install,
  snapshot,
  validate,
  maxBytes,
}
