const fs = require('node:fs'),
  path = require('node:path'),
  { spawn } = require('node:child_process')
const Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const { parse } = require('../core/transport.cjs'),
  { newSeed, decode } = require('../core/crypto.cjs')
const dir = fs.mkdtempSync(path.resolve('test-output/binary-'))
const exe =
  'release/0.4.12/' +
  (process.platform === 'win32' ? 'gnode-host.exe' : 'gnode-host-linux-x64')
const app = spawn(path.resolve(exe), [], {
  windowsHide: true,
  env: {
    ...process.env,
    GNODE_BIND: '127.0.0.1',
    GNODE_ADDRESS: '127.0.0.1:49127',
    GNODE_PORT: '49127',
    GNODE_DATA: dir,
  },
})
let out = ''
app.stdout.on('data', (chunk) => (out += chunk))
app.stderr.on('data', (chunk) => console.error(chunk.toString()))
const clients = []
async function wait(fn) {
  for (let i = 0; i < 500; i++) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 25))
  }
  throw Error('Timeout ' + fn)
}
async function join(link) {
  const c = new Client(
    new Store(':memory:', decode(newSeed())),
    newSeed(),
    { name: 'Client' },
    parse(link),
  ).start()
  clients.push(c)
  await wait(() => c.status === 'Connected')
  return c
}
async function run() {
  await wait(() => out.includes('gnode://'))
  const a = await join(out.trim().split('\n').at(-1).trim())
  const b = await join(await a.request('invite', { days: 1, uses: 1 }))
  await wait(() => a.meta.members[b.me])
  const uid = a.post(a.meta.channels[0].id, { text: 'binary test' })
  await wait(() => b.messages.get(uid)?.text === 'binary test')
  console.log(
    'PASS standalone executable, initial owner claim, one-time invite, second member and message',
  )
}
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    clients.forEach((c) => c.stop())
    app.kill()
  })
