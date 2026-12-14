// Both sides dial out. This relay only pairs existing sockets by public key.
// The Noise handshake inside the pair authenticates the actual chat endpoints.
const net = require('node:net')
const { id, token, isKey, sign, verify } = require('./crypto.cjs')
const proof = (key, nonce) => ['gnode relay registration v1', key, nonce]

function line(socket, accept) {
  let data = Buffer.alloc(0)
  function receive(chunk) {
    const n = chunk.indexOf(10)
    if (data.length + (n < 0 ? chunk.length : n) > 160) return socket.destroy()
    data = Buffer.concat([data, n < 0 ? chunk : chunk.subarray(0, n)])
    if (n < 0) return
    socket.pause()
    socket.off('data', receive)
    if (n + 1 < chunk.length) socket.unshift(chunk.subarray(n + 1))
    try {
      accept(data.toString('utf8'))
    } catch {
      socket.destroy()
    }
  }
  socket.on('data', receive)
  socket.resume()
}

function relay() {
  const waiting = new Map(),
    sockets = new Set()
  const server = net.createServer((s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
    s.on('error', () => {})
    s.setNoDelay(true)
    s.setTimeout(8000, () => s.destroy())
    line(s, (request) => {
      const [verb, key, extra] = request.split(' ')
      if (!isKey(key) || extra !== undefined) return s.destroy()
      if (verb === 'JOIN') {
        const host = waiting.get(key)
        if (!host || host.destroyed) return s.destroy()
        waiting.delete(key)
        host.write('PAIRED\n')
        for (const [a, b] of [
          [s, host],
          [host, s],
        ]) {
          a.setTimeout(60000)
          a.on('close', () => b.destroy())
          a.pipe(b)
        }
        return
      }
      if (verb !== 'HOST') return s.destroy()
      const nonce = token()
      s.write(nonce + '\n')
      line(s, (signature) => {
        if (!verify(key, proof(key, nonce), signature)) return s.destroy()
        waiting.get(key)?.destroy()
        waiting.set(key, s)
        s.on('close', () => {
          if (waiting.get(key) === s) waiting.delete(key)
        })
        s.setTimeout(90000)
        s.write('READY\n')
        // Accept no data from a registered host before a client pairs.
        s.once('readable', onReadable)
        function onReadable() {
          if (waiting.get(key) === s) s.destroy()
        }
        s.once('pipe', () => s.off('readable', onReadable))
      })
    })
  })
  server.maxConnections = 512
  server.shutdown = () => {
    for (const s of sockets) s.destroy()
    server.close()
  }
  return server
}

function register(target, seed, accept, report) {
  const key = id(seed)
  let current,
    timer,
    stopped = false,
    backoff = 500
  function listen() {
    if (stopped) return
    const s = (current = net.connect(target))
    s.on('error', () => {})
    s.setNoDelay(true)
    const timeout = () => s.destroy()
    s.setTimeout(8000, timeout)
    s.on('close', () => {
      if (stopped || s !== current) return
      report(false)
      timer = setTimeout(listen, backoff).unref()
      backoff = Math.min(15000, backoff * 2)
    })
    s.write('HOST ' + key + '\n')
    line(s, (nonce) => {
      if (!/^[\w-]{24}$/.test(nonce)) return s.destroy()
      s.write(sign(seed, proof(key, nonce)) + '\n')
      line(s, (status) => {
        if (status !== 'READY' || stopped) return s.destroy()
        backoff = 500
        report(true)
        s.setTimeout(95000)
        line(s, (paired) => {
          if (stopped || paired !== 'PAIRED') return s.destroy()
          s.off('timeout', timeout)
          s.setTimeout(0)
          current = null
          listen()
          // Noise attaches its reader asynchronously. Keep any handshake
          // bytes coalesced with PAIRED buffered until that reader is ready.
          accept(s)
          setImmediate(() => {
            if (!s.destroyed) s.resume()
          })
        })
      })
    })
  }
  listen()
  return () => {
    stopped = true
    clearTimeout(timer)
    current?.destroy()
    report(false)
  }
}
module.exports = { register, relay }
