const { once } = require('node:events')
const { send, read, dial } = require('../core/transport.cjs')
const { check, encode, token, isKey, id } = require('../core/crypto.cjs')
const Host = require('../core/host.cjs')

// A one-way, fenced handoff. A primary configured for a pair cannot serve
// without the follower. The promoted follower never rejoins as a follower.
async function follow(
  db,
  { source, primary, seed, options, onReady = () => {} },
) {
  check(
    isKey(primary) && isKey(seed),
    'Specify the primary public key and the secondary seed',
  )
  check(
    !db.get('mirror'),
    'Use a fresh secondary database or resume the promoted host',
  )
  const socket = await dial(source, { key: primary }, seed)
  socket.on('error', () => {})
  socket.setKeepAlive(1000)
  socket.setTimeout(6000)
  await once(socket, 'connect')
  if (encode(socket.remotePublicKey) !== primary) {
    socket.destroy()
    throw Error('Primary identity mismatch')
  }
  const scope = 'host:' + primary
  let active = false
  return new Promise((resolve, reject) => {
    socket.on('data', (buf) => {
      try {
        const packet = read(buf)
        check(!packet.reject, packet.reject)
        if (packet.begin) {
          check(
            !db.get('seed') && id(packet.begin) === primary,
            'Secondary storage must be empty',
          )
          db.set('seed', packet.begin)
          db.set(scope, packet.state)
        } else if (packet.event) {
          const row = packet.event
          db.append(scope, row.event.data.uid, {
            event: row.event,
            time: row.time,
          })
          check(
            db.event(scope, row.event.data.uid).seq === row.seq,
            'Replication cursor mismatch',
          )
        } else if (packet.state) db.set(scope, packet.state)
        else if (packet.ready) {
          db.set('mirror', primary)
          active = true
          send(socket, { synced: true })
          onReady()
        } else if (packet.commit && active)
          send(socket, { commit: packet.commit })
        else throw Error('Unexpected replica frame')
      } catch (e) {
        active = false
        socket.destroy()
        reject(e)
      }
    })
    socket.on('close', async () => {
      if (!active) return reject(Error('Initial replica sync interrupted'))
      try {
        const next = new Host(db, { ...options, seed: db.get('seed') })
        await next.start()
        resolve(next)
      } catch (e) {
        reject(e)
      }
    })
    send(socket, { rid: token(), op: 'replica' })
  })
}
module.exports = follow
