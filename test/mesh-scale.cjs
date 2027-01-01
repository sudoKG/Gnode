// Optional headless capacity check. All four volunteers and 252 other
// members run in this process on a disposable loopback Network.
const { newSeed, decode, id } = require('../core/crypto.cjs'),
  Host = require('../core/host.cjs'),
  Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs'),
  { parse } = require('../core/transport.cjs')
const db = () => new Store(':memory:', decode(newSeed()))
const assert = require('node:assert/strict')
const group = [],
  limit = 256
const wait = async (fn) => {
  for (let end = Date.now() + 40000; Date.now() < end;) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw Error('Timeout ' + fn)
}
;(async () => {
  const seeds = Array.from({ length: limit }, newSeed)
  const h = await new Host(db(), {
    owner: id(seeds[0]),
    seed: newSeed(),
    name: 'Stage 1 loopback',
    bind: '127.0.0.1',
  }).start()
  try {
    for (const seed of seeds)
      h.m.members[id(seed)] = {
        role: 'member',
        name: 'M',
        bio: '',
        pronouns: '',
        status: '',
        avatar: '',
        presence: 'online',
      }
    const route = parse(h.makeInvite(1, 10))
    route.hosts = route.hosts.slice(-1)
    async function batch(start, end, gateway = false) {
      for (let i = start; i < end; i++) {
        const disk = db()
        if (gateway) {
          disk.set('proof:' + h.key, group[0].pool.proof)
          disk.set('mesh:' + h.key, { use: true, slots: 0, gateway: true })
        }
        group.push(new Client(disk, seeds[i], { name: 'M' }, route).start())
      }
      await wait(() =>
        group.every((c) => c.status === 'Connected' && !c.delegate),
      )
    }
    await batch(0, 5)
    const owner = group[0]
    await owner.request('hosting', {
      mode: 'trusted',
      allowed: group.slice(1).map((c) => c.me),
      mesh: 2,
    })
    await wait(() => group[4].meta.sharing.mesh)
    for (const v of group.slice(1)) {
      v.pool.mesh.configure({ slots: 64, use: false })
      await v.pool.volunteer(true)
    }
    await wait(() => owner.pool.mesh.health?.rows.length === 4)
    for (let i = 5; i < 128; i += 12) await batch(i, Math.min(i + 12, 128))
    for (let i = 128; i < limit; i += 12)
      await batch(i, Math.min(i + 12, limit), true)
    assert.equal(h.clients.size, limit)
    assert.equal([...h.clients].filter((x) => x.gatewayParent).length, 128)
    console.log(
      'connected',
      h.clients.size,
      'via gateways',
      [...h.clients].filter((x) => x.gatewayParent).length,
    )
    const uid = group.at(-1).post(h.m.channels[0].id, { text: 'live demo' })
    await wait(() =>
      group.every((c) => c.messages.get(uid)?.text === 'live demo'),
    )
    console.log('Verified encrypted deliveries', group.length)
  } finally {
    console.log(
      'physical',
      [...h.clients].filter((s) => !s.gatewayParent).length,
      'Mesh',
      group.filter((c) => c.via === 'Mesh').length,
    )
    await h.stop()
    await Promise.all(group.map((c) => c.stop()))
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
