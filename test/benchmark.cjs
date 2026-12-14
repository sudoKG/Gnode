const { performance } = require('node:perf_hooks')
const { id, newSeed, decode } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
const Host = require('../core/host.cjs'),
  Store = require('../core/store.cjs'),
  Client = require('../core/client.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const wait = async (fn) => {
  for (let end = Date.now() + 15000; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setImmediate(r))
  }
  throw Error('Timeout ' + fn)
}
async function bench(n) {
  const ids = Array.from({ length: n }, newSeed)
  const h = await new Host(db(), {
    owner: id(ids[0]),
    name: 'test',
    seed: newSeed(),
    bind: '127.0.0.1',
  }).start()
  const route = parse(h.makeInvite(1, 30))
  route.hosts = route.hosts.slice(-1)
  const start = performance.now()
  const cs = ids.map((seed) =>
    new Client(db(), seed, { name: 'Benchmark' }, route).start(),
  )
  try {
    await wait(() =>
      cs.every(
        (c) =>
          c.status === 'Connected' && Object.keys(c.meta.members).length === n,
      ),
    )
    const joined = performance.now() - start
    const latencies = []
    const room = h.m.channels[0].id
    for (let j = 0; j < 40 * n; j++) {
      const t = performance.now(),
        uid = cs[j % n].post(room, { text: 'X'.repeat(128) })
      await wait(() => cs.every((c) => c.messages.has(uid)))
      latencies.push(performance.now() - t)
    }
    latencies.sort((a, b) => a - b)
    const t = performance.now(),
      uid = cs[0].post(room, {
        file: {
          name: 'bench.bin',
          url:
            'data:application/octet-stream;base64,' +
            Buffer.alloc(1048576).toString('base64'),
        },
      })
    await wait(() => cs.every((c) => c.messages.has(uid)))
    console.log(
      JSON.stringify({
        clients: n,
        messages: latencies.length,
        joinMs: joined,
        p50Ms: latencies[Math.floor(0.5 * latencies.length)],
        p95Ms: latencies[Math.floor(0.95 * latencies.length)],
        file1MiBMs: performance.now() - t,
        rssMiB: process.memoryUsage().rss / 1048576,
      }),
    )
  } finally {
    for (const c of cs) await c.stop()
    await h.stop()
  }
}
bench(2)
  .then(() => bench(8))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
