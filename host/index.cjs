const fs = require('node:fs'),
  path = require('node:path')
const Host = require('../core/host.cjs'),
  Store = require('../core/store.cjs')
const { newSeed, decode, check, id } = require('../core/crypto.cjs')
const { address } = require('../core/transport.cjs')
const env = process.env
async function main() {
  if (env.GNODE_NEW_REPLICA === '1') {
    const seed = newSeed()
    console.log('Secondary secret:', seed, '\nPrimary allowlist key:', id(seed))
    return
  }
  const port = +(env.GNODE_PORT || 45821)
  const bind = env.GNODE_BIND || '::'
  if (env.GNODE_RENDEZVOUS === '1') {
    const server = require('../core/rendezvous.cjs').relay()
    server.listen(port, bind, () =>
      console.log(
        'gnode rendezvous relay listening on TCP ' + server.address().port,
      ),
    )
    return
  }
  if (env.GNODE_RELAY_TO) {
    const server = require('./relay.cjs')(
      port,
      address(env.GNODE_RELAY_TO),
      bind,
    )
    server.on('listening', () =>
      console.log('Forwarding encrypted connections on TCP ' + port),
    )
    return
  }
  if (env.GNODE_BOOTSTRAP_ONLY) {
    require('hyperdht').bootstrapper(port, bind === '::' ? '0.0.0.0' : bind)
    console.log('DHT bootstrap node running on UDP ' + port)
    return
  }
  const dir = path.resolve(env.GNODE_DATA || 'gnode-data')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const keyFile = path.join(dir, 'host.key')
  if (!env.GNODE_STORAGE_KEY && !fs.existsSync(keyFile))
    fs.writeFileSync(keyFile, newSeed(), { mode: 0o600, flag: 'wx' })
  const key = decode(
    env.GNODE_STORAGE_KEY || fs.readFileSync(keyFile, 'utf8').trim(),
  )
  check(key.length === 32, 'Invalid storage key')
  const db = new Store(path.join(dir, 'host.sqlite'), key)
  if (env.GNODE_IMPORT) {
    check(
      !db.get('seed') && !db.get('mirror') && !env.GNODE_FOLLOW,
      'Use a fresh dedicated host data directory',
    )
    const move = require('../core/migration.cjs')
    check(
      env.GNODE_IMPORT_PASSWORD_FILE,
      'Set GNODE_IMPORT_PASSWORD_FILE to a private password file',
    )
    const data = move.unpack(
      fs.readFileSync(env.GNODE_IMPORT),
      fs.readFileSync(env.GNODE_IMPORT_PASSWORD_FILE, 'utf8').trimEnd(),
    )
    db.atomic(() => {
      move.install(db, data)
      db.set('seed', data.seed)
    })
  }
  const options = {
    name: env.GNODE_NAME || 'My Network',
    dedicated: true,
    owner: null,
    port,
    bind,
    advertise: env.GNODE_ADDRESS
      ? env.GNODE_ADDRESS.split(',').map(address)
      : undefined,
    internet: env.GNODE_INTERNET === '1',
    bridge: env.GNODE_RENDEZVOUS_ADDRESS,
    bootstrap: env.GNODE_BOOTSTRAP,
  }
  let h
  if (env.GNODE_FOLLOW && !db.get('mirror')) {
    h = await require('./replica.cjs')(db, {
      options,
      source: address(env.GNODE_FOLLOW),
      primary: env.GNODE_PRIMARY_KEY,
      seed: env.GNODE_REPLICA_SEED,
      onReady: () =>
        console.log('Replica synchronized. Waiting for primary disconnect.'),
    })
  } else {
    const seed = db.get('seed') || newSeed()
    db.set('seed', seed)
    check(
      !db.get('fenced:' + id(seed)),
      'Primary retired. Start the promoted secondary instead.',
    )
    h = new Host(db, { ...options, seed, secondary: env.GNODE_SECONDARY_KEY })
    await h.start()
  }
  console.log('Hosting ' + h.m.name + ' on TCP ' + h.opts.port + ' · ' + h.key)
  if (!h.m.owner) {
    h.m.invites = {}
    console.log(
      'First join claims ownership. Keep this one-use invite private:',
    )
    console.log(h.makeInvite(1, 1))
  }
  const shutdown = async () => {
    await h.stop()
    db.close()
    process.exit(0)
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  if (env.GNODE_SELF_TEST === '1') await shutdown()
}
main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
