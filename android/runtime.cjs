const net = require('node:net')
const path = require('node:path')
const readline = require('node:readline')
const channel = new net.Socket({
  fd: Number(process.argv[4]),
  readable: true,
  writable: true,
})
const send = (payload) => channel.write(JSON.stringify(payload) + '\n')
const files = require('./recovery-files.cjs')(send, process.argv[2])
let peer
async function start() {
  const lines = readline.createInterface({
    input: channel,
    crlfDelay: Infinity,
  })
  for await (const line of lines) {
    if (!peer) {
      const Peer = require('./peer.cjs')
      const Store = require('./store.cjs')
      const secret = Buffer.from(line, 'base64')
      if (secret.length !== 32) throw Error('Invalid local key')
      peer = new Peer(
        new Store(path.join(process.argv[2], 'vault'), secret),
        send,
        true,
        require('../ui/greetings.cjs'),
        files,
      )
      await peer.start()
      continue
    }
    const request = JSON.parse(line)
    if (request.op === 'power') {
      await peer.run(request)
      continue
    }
    if (request.op === 'fileResult') {
      files.result(request)
      continue
    }
    // Keep call signaling responsive during network lookups.
    if (
      (request.op === 'join' &&
        typeof request.link === 'string' &&
        request.link.startsWith('gnode://join/s1_')) ||
      [
        'directory',
        'reports',
        'insights',
        'directGroup',
        'friendCode',
        'browserMember',
        'recovery',
        'checkUpdate',
        'installUpdate',
        'gif',
        'readImage',
        'readAudio',
      ].includes(request.op)
    ) {
      const clients = peer.clients
      peer
        .run(request)
        .then((result) => {
          if (
            clients === peer.clients ||
            (request.op === 'recovery' && request.args.action === 'apply')
          )
            send({ ok: request.rid, result })
          else send({ failed: request.rid })
        })
        .catch((e) => send({ failed: request.rid, notice: e.message }))
      continue
    }
    try {
      await peer.run(request)
      send({ ok: request.rid })
    } catch (e) {
      send({ failed: request.rid, notice: e.message })
    }
  }
}
start().catch((e) =>
  send({
    fatal: 'Could not open local chat. ' + String(e.message).slice(0, 240),
  }),
)
