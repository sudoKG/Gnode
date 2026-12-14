const net = require('node:net')
function relay(port, destination, bind = '::') {
  const server = net.createServer((client) => {
    const upstream = net.connect(destination)
    const close = () => {
      client.destroy()
      upstream.destroy()
    }
    for (const s of [client, upstream]) {
      s.on('error', close)
      s.on('close', close)
      s.setTimeout(60000, close)
    }
    client.pipe(upstream).pipe(client)
  })
  server.maxConnections = 100
  return server.listen(port, bind)
}
module.exports = relay
