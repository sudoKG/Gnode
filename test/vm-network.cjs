// Guest only. With no NIC, HyperDHT cannot infer inbound reachability.
// Bind the application peers to the same loopback interface as their testnet.
// Keep real UDP discovery, peer authentication and message exchange.
const assert = require('node:assert/strict')
const DHT = require('hyperdht')
const transport = require('../core/transport.cjs')
assert(process.env.GNODE_DISC && process.env.COMPUTERNAME === 'DOTRPA-LAB')
transport.dht = ({ bootstrap }) => {
  const nodes = (bootstrap || '').split(',').map((x) => x.trim())
  assert(
    nodes.length && nodes.every((x) => /^127\.0\.0\.1:\d+$/.test(x)),
    'The offline lab requires loopback bootstrap nodes',
  )
  return new DHT({ bootstrap: nodes, host: '127.0.0.1', firewalled: false })
}
