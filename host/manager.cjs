// One machine can run several independent primary hosts. The HTTP control
// plane binds only to loopback. Host sockets listen on the configured ports.
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const { once } = require('node:events')
const { token, decode, id, newSeed, check } = require('../core/crypto.cjs')
const { field } = require('../core/rules.cjs')
const Store = require('../core/store.cjs'),
  Host = require('../core/host.cjs')
async function manager({ dir, port = 45820, bind = '::' }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = path.join(dir, 'manager.key')
  if (!fs.existsSync(file))
    fs.writeFileSync(file, newSeed(), { flag: 'wx', mode: 0o600 })
  const db = new Store(
    path.join(dir, 'manager.sqlite'),
    decode(fs.readFileSync(file, 'utf8').trim()),
  )
  const configs = db.get('networks') || [],
    live = new Map(),
    errors = new Map()
  const save = () => db.set('networks', configs)
  async function start(c) {
    check(!live.has(c.key), 'Already running')
    check(!db.get('fenced:' + c.key), 'Primary retired')
    const host = new Host(db, { ...c, dedicated: true, owner: null, bind })
    try {
      await host.start()
      live.set(c.key, host)
      errors.delete(c.key)
    } catch (e) {
      await host.stop()
      errors.set(
        c.key,
        e.code === 'EADDRINUSE' ? 'Port in use' : 'Could not start this host',
      )
      throw Error(errors.get(c.key))
    }
  }
  function status() {
    return configs.map(({ key, port, internet, auto }) => {
      const h = live.get(key),
        m = h?.m || db.get('host:' + key)
      return {
        key,
        name: m?.name,
        port,
        internet,
        auto,
        online: !!h,
        claimed: !!m?.owner,
        members: Object.keys(m?.members || {}).length,
        active: new Set(
          [...(h?.clients || [])].map((s) => s.user).filter(Boolean),
        ).size,
        channels: m?.channels.length || 0,
        announced: !!h?.announced,
        error: errors.get(key) || h?.fault || h?.discoveryError || '',
      }
    })
  }
  function configure(r, c) {
    check(
      Number.isInteger(r.port) &&
        r.port > 1023 &&
        r.port <= 65535 &&
        !configs.some((x) => x !== c && x.port === r.port),
      'Choose an unused port from 1024 to 65535',
    )
    return {
      port: r.port,
      internet: r.internet === true,
      auto: r.auto === true,
    }
  }
  async function command(r) {
    if (r.op === 'create') {
      check(
        configs.length < 32,
        'This manager has reached its limit of 32 Networks',
      )
      const seed = newSeed()
      const c = {
        seed,
        key: id(seed),
        name: field(r.name, 48, true),
        ...configure(r),
      }
      configs.push(c)
      save()
      await start(c)
      return
    }
    const c = configs.find((x) => x.key === r.key)
    check(c, 'Unknown Network')
    const h = live.get(c.key)
    if (r.op === 'configure') {
      check(!h, 'Stop the host before changing its settings')
      Object.assign(c, configure(r))
      save()
      errors.delete(c.key)
      return
    }
    if (r.op === 'start') return start(c)
    check(h, 'Host offline')
    if (r.op === 'stop' || r.op === 'restart') {
      await h.stop()
      live.delete(c.key)
      if (r.op === 'restart') await start(c)
      return
    }
    if (r.op === 'claim') {
      check(
        !h.m.owner,
        'Create further invites with the owner account in Gnode',
      )
      h.m.invites = {}
      return h.makeInvite(1, 1)
    }
    throw Error('Unknown command')
  }
  const secret = token()
  let origin,
    busy = false
  const files = {
    '/': ['manager.html', 'text/html'],
    '/app.js': ['manager.js', 'text/javascript'],
    '/app.css': ['manager.css', 'text/css'],
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    if (
      !origin ||
      'http://' + req.headers.host !== origin ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return res.writeHead(403).end()
    if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
      const [file, mime] = files[req.url]
      return res
        .writeHead(200, { 'Content-Type': mime + '; charset=utf-8' })
        .end(fs.readFileSync(path.join(__dirname, file)))
    }
    if (
      req.url !== '/api' ||
      req.method !== 'POST' ||
      req.headers.authorization !== 'Bearer ' + secret ||
      req.headers['content-type'] !== 'application/json'
    )
      return res.writeHead(403).end()
    res.setHeader('Content-Type', 'application/json')
    try {
      let text = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        text += chunk
        check(text.length <= 2048, 'Request too large')
      }
      const r = JSON.parse(text)
      let invite
      if (r.op !== 'status') {
        check(!busy, 'A host operation is in progress')
        busy = true
        try {
          invite = await command(r)
        } finally {
          busy = false
        }
      }
      res.end(JSON.stringify({ hosts: status(), invite }))
    } catch (e) {
      res.writeHead(400).end(JSON.stringify({ error: e.message }))
    }
  })
  server.listen(port, '127.0.0.1')
  try {
    await once(server, 'listening')
  } catch (e) {
    db.close()
    throw e
  }
  origin = 'http://127.0.0.1:' + server.address().port
  for (const c of configs) if (c.auto) await start(c).catch(() => {})
  return {
    url: origin + '/#' + secret,
    async close() {
      server.close()
      await once(server, 'close')
      await Promise.all([...live.values()].map((h) => h.stop()))
      db.close()
    },
  }
}
module.exports = manager
if (require.main === module)
  manager({
    dir: path.resolve(process.env.GNODE_MANAGER_DATA || 'gnode-data/manager'),
    port: Number(process.env.GNODE_MANAGER_PORT || 45820),
  })
    .then((app) => {
      console.log(
        'Open this private link on this computer to manage Gnode hosts. Keep the link secret.\n' +
          app.url,
      )
      let stopping = false
      const stop = async () => {
        if (stopping) return
        stopping = true
        await app.close()
      }
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    })
    .catch((e) => {
      console.error(e.message)
      process.exitCode = 1
    })
