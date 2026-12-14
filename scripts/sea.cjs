const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const sea = require('node:sea')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnode-runtime-'))
const payload = JSON.parse(
  require('node:zlib').gunzipSync(Buffer.from(sea.getAsset('runtime'))),
)
for (const [file, value] of Object.entries(payload)) {
  const dest = path.join(dir, file)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, Buffer.from(value, 'base64'))
}
const entry = path.join(dir, 'host', 'index.cjs')
require('node:module').createRequire(entry)(entry)
