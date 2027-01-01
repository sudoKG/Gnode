const test = require('node:test')
const assert = require('node:assert/strict')
const { newSeed, id, sign, token, seal } = require('../core/crypto.cjs')
const WebAccess = require('../core/web-access.cjs')
const WebPool = require('../web/pool.cjs')
const { restored } = require('../web/standbys.cjs')

function setup() {
  const primary = newSeed(),
    replica = newSeed(),
    member = newSeed()
  const key = id(primary),
    me = id(member)
  const host = { key: id(replica), user: id(newSeed()), publicDht: true }
  const data = {
    network: key,
    version: 5,
    expires: Date.now() + 3600000,
    webMembers: true,
    owner: me,
    channels: [],
    roles: {},
    members: { [me]: { name: 'Nova' }, [host.user]: { name: 'Sky' } },
    hosts: [host],
  }
  const proof = (changes) => {
    const value = { ...data, ...changes }
    return { data: value, sig: sign(primary, value) }
  }
  const c = { key, me, route: { key }, emit() {} }
  return { primary, replica, member, key, me, host, data, proof, c }
}
test('web restores only Internet standby IDs from a desktop backup and requires current signed membership', (t) => {
  const { key, me, host, data, proof, c } = setup()
  const meta = {
    key,
    sharing: {
      version: data.version,
      hosts: [
        { ...host, hosts: [{ host: '127.0.0.1', port: 1234 }] },
        { ...host, key: id(newSeed()), publicDht: false },
      ],
    },
  }
  const snapshot = { date: Date.now(), records: [{ key, meta }] }
  c.route.webHosts = restored(snapshot, c.route)
  assert.deepEqual(c.route.webHosts.hosts, [host])
  const pool = new WebPool(c)
  t.after(() => pool.stop())
  assert.deepEqual(
    pool.candidates().map((x) => x.key),
    [key, host.key],
  )
  c.route.publicJoin = 'auto'
  assert.equal(pool.candidates().length, 1)
  delete c.route.publicJoin
  for (const p of [
    proof({ webMembers: false }),
    proof({ expires: Date.now() - 1 }),
    proof({ version: 4 }),
    proof({ network: id(newSeed()) }),
    proof({ members: {} }),
    proof({ hosts: [] }),
    proof({ hosts: [{ ...host, user: me }] }),
    proof({ hosts: [{ ...host, publicDht: false }] }),
    { ...proof(), sig: proof({ version: 7 }).sig },
  ])
    assert.throws(() => pool.delegated(host, p, {}))
  assert.equal(c.meta, undefined)
  pool.delegated(host, proof(), {})
  assert.equal(c.meta.standby, host.user)
  pool.primary({ sharing: { version: 6, hosts: [] } })
  assert.equal(pool.candidates().length, 1)
  assert.throws(() => pool.delegated(host, proof(), {}))
  assert.equal(
    restored({ ...snapshot, date: Date.now() - 8 * 86400000 }, c.route),
    undefined,
  )
})
test('a synchronized standby accepts only its own authenticated member requests during an outage', async (t) => {
  const { key, replica, member, host, data, proof } = setup()
  const listener = {
    key,
    transport: host.key,
    delegated: true,
    proof: proof(),
    m: data,
    opts: { internet: true, seed: replica },
  }
  const c = {
    status: 'Connected',
    pool: { listener, mine: host, options: { synced: true } },
  }
  assert(!WebAccess.standby(c))
  c.status = 'Offline'
  c.pool.options.synced = false
  assert(!WebAccess.standby(c))
  c.pool.options.synced = true
  listener.proof = proof({ webMembers: false })
  assert(!WebAccess.standby(c))
  listener.proof = proof({ expires: Date.now() - 1 })
  assert(!WebAccess.standby(c))
  listener.proof = proof()
  const access = new WebAccess(
    { get: () => WebAccess.standby(c) },
    () => {},
    () => true,
  )
  t.after(() => access.clear())
  function request(seed, network) {
    const once = newSeed(),
      sid = token(),
      offer = 'test offer',
      expires = Date.now() + 60000
    const proofOfIdentity = sign(seed, {
      kind: 'web-login',
      key: host.key,
      sid,
      reply: id(once),
      offer,
      expires,
      network,
    })
    return {
      sid,
      packet: seal(once, host.key, sid, 'web-offer', '', [host.key], {
        user: id(seed),
        offer,
        expires,
        proofOfIdentity,
      }),
    }
  }
  const valid = request(member, key)
  access.exchange = async (r) => {
    assert.equal(r.key, host.key)
    return {
      offers: [request(newSeed(), key), request(member, id(newSeed())), valid],
    }
  }
  assert.deepEqual(await access.poll(key), [
    { sid: valid.sid, offer: 'test offer' },
  ])
  assert.deepEqual(await access.poll(key), [])
  c.status = 'Connected'
  access.prune()
  assert.equal(access.sessions.size, 0)
  listener.client = c
  c.pool.mesh = { serving: true }
  const attach = (sid, props) =>
    access.sessions.set(sid, {
      sid,
      host: listener,
      key,
      socket: { ...props, destroy() {} },
    })
  attach('feed', { feed: id(member) })
  attach('fallback', { user: id(member) })
  c.delegate = host
  access.prune()
  assert.equal(access.sessions.size, 2)
  c.delegate = null
  access.prune()
  assert.deepEqual([...access.sessions.keys()], ['feed'])
})
