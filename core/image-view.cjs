const http = require('node:http')
const { randomBytes } = require('node:crypto')

// Give the default browser one local read, without writing decrypted files to disk.
async function browserImage(src) {
  const match =
    typeof src === 'string' &&
    /^data:image\/(gif|png|jpe?g|webp);base64,/.exec(src)
  if (!match || src.length > 6 * 1024 * 1024) throw Error('Invalid image')
  const bytes = Buffer.from(src.slice(match[0].length), 'base64')
  const type = match[1] === 'jpg' ? 'jpeg' : match[1]
  const path = '/' + randomBytes(24).toString('hex') + '.' + type
  let used = false
  const server = http.createServer((req, res) => {
    if (
      used ||
      req.method !== 'GET' ||
      req.url !== path ||
      req.headers.host !== host
    ) {
      res.writeHead(404, { Connection: 'close' }).end()
      return
    }
    used = true
    res.writeHead(200, {
      'Content-Type': 'image/' + type,
      'Content-Length': bytes.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      Connection: 'close',
    })
    res.end(bytes)
    server.close()
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const host = '127.0.0.1:' + server.address().port
  const timeout = setTimeout(() => {
    server.close()
    server.closeAllConnections()
  }, 60000)
  timeout.unref()
  server.unref()
  server.once('close', () => clearTimeout(timeout))
  return 'http://' + host + path
}
module.exports = { browserImage }
