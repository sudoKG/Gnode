const net = require('node:net')
const os = require('node:os')
const Noise = require('@hyperswarm/secret-stream')
const { SocksClient } = require('socks')
const {
  encode,
  decode,
  keys,
  id,
  bytes,
  check,
  isKey,
} = require('./crypto.cjs')
const maxFrame = 9 * 1024 * 1024
function send(s, obj) {
  if (s.destroyed || s.destroying) return false
  return sendFrame(s, bytes(obj))
}
function sendFrame(s, buf) {
  if (s.destroyed || s.destroying) return false
  check(buf.length <= maxFrame, 'Message exceeds transport limit')
  if (s._writableState?.buffered > maxFrame * 4) {
    s.destroy()
    return false
  }
  if (s.gnodeMeter) {
    if (s.gnodeMeter.budget && !s.gnodeMeter.budget.allow(buf.length))
      return false
    s.gnodeMeter.tx += buf.length
  }
  return s.write(buf)
}
function read(buf) {
  check(buf.length <= maxFrame)
  return JSON.parse(buf)
}
function endpoints(port) {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((x) => !x.internal && x.family === 'IPv4')
    .map((x) => x.address)
  return [...new Set(ips)]
    .slice(0, 8)
    .map((host) => ({ host, port }))
    .concat({ host: '127.0.0.1', port })
}
function invite(route, code) {
  return 'gnode://join/' + encode(bytes({ ...route, code }))
}
function parse(str) {
  try {
    check(
      typeof str === 'string' &&
        str.length < 4096 &&
        /^gnode:\/\/join\/[\w-]+\/?$/.test(str),
    )
    const a = JSON.parse(decode(str.slice(13).replace(/\/$/, '')))
    const publicNetwork = require('./public-page.cjs').publicRoute(a, isKey)
    if (publicNetwork) return publicNetwork
    check(
      isKey(a.key) &&
        /^[\w-]{24}$/.test(a.code) &&
        Array.isArray(a.hosts) &&
        a.hosts.length <= 12,
    )
    for (const x of a.hosts)
      check(
        typeof x.host === 'string' &&
          /^[\w.:-]{1,253}$/.test(x.host) &&
          Number.isInteger(x.port) &&
          x.port > 0 &&
          x.port <= 65535,
      )
    if (a.bridge !== undefined) {
      check(
        typeof a.bridge === 'string' &&
          a.bridge.length <= 260 &&
          a.publicDht === true,
      )
      address(a.bridge)
    }
    check(a.hosts.length || a.publicDht === true)
    return {
      key: a.key,
      hosts: a.hosts.map(({ host, port }) => ({ host, port })),
      publicDht: a.publicDht === true,
      ...(a.bridge ? { bridge: a.bridge } : {}),
      code: a.code,
      ...(a.fallback && { fallback: a.fallback }),
    }
  } catch {
    throw Error('Invalid invitation. Paste a full gnode://join/ link.')
  }
}
function address(str) {
  check(typeof str === 'string' && str.length <= 260, 'Use host:port')
  const m = /^([\w.-]+|\[[\da-fA-F:]+\]):(\d+)$/.exec(str)
  check(m && +m[2] > 0 && +m[2] < 65536, 'Use host:port')
  return { host: m[1].replace(/[\[\]]/g, ''), port: +m[2] }
}
function routes(route, prefs) {
  if (prefs.mode === 'tor') return [{ tor: address(prefs.onion) }]
  if (prefs.mode === 'relay') return [{ relay: address(prefs.relay) }]
  const list = [...route.hosts]
  if (route.publicDht && prefs.internet) {
    list.splice(1, 0, { dht: true })
    if (route.bridge) list.splice(2, 0, { bridge: address(route.bridge) })
  }
  if (prefs.relay) list.push({ relay: address(prefs.relay) })
  check(list.length, 'No permitted routes')
  return list
}
function dht(prefs) {
  const DHT = require('hyperdht')
  // The isolated QA guest only has loopback. It cannot infer inbound reachability.
  if (
    process.env.GNODE_DISC &&
    prefs.isolated &&
    /^127\.0\.0\.1:\d+$/.test(prefs.bootstrap)
  )
    return new DHT({
      bootstrap: [prefs.bootstrap],
      host: '127.0.0.1',
      firewalled: false,
    })
  return new DHT(
    prefs.bootstrap
      ? { bootstrap: prefs.bootstrap.split(',').map((x) => x.trim()) }
      : {},
  )
}
async function dial(target, route, seed, getDht) {
  const keyPair = keys(seed)
  if (target.dht) return getDht().connect(decode(route.key), { keyPair })
  let raw
  if (target.tor) {
    check(
      /^[a-z2-7]{56}\.onion$/.test(target.tor.host),
      'A v3 onion address is required',
    )
    raw = (
      await SocksClient.createConnection({
        proxy: { host: '127.0.0.1', port: 9050, type: 5 },
        command: 'connect',
        destination: target.tor,
        timeout: 20000,
      })
    ).socket
  } else raw = net.connect(target.bridge || target.relay || target)
  raw.on('error', () => {})
  raw.setNoDelay(true)
  if (target.bridge) raw.write('JOIN ' + route.key + '\n')
  return new Noise(true, raw, { keyPair })
}
module.exports = {
  send,
  sendFrame,
  read,
  endpoints,
  invite,
  parse,
  address,
  routes,
  dht,
  dial,
  Noise,
}
