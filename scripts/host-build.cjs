const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process')
const payload = {}
for (const dir of [
  'core',
  'host',
  ...Object.entries(require('../package-lock.json').packages)
    .filter(([d, p]) => d && !p.dev)
    .map(([d]) => d),
]) {
  for (const file of fs.readdirSync(dir, { recursive: true })) {
    const full = path.join(dir, file)
    if (
      !/\.(c?js|json|node)$|license/i.test(file) ||
      !fs.statSync(full).isFile()
    )
      continue
    if (
      file.endsWith('.node') &&
      !full.includes(process.platform + '-' + process.arch)
    )
      continue
    payload[full] = fs.readFileSync(full).toString('base64')
  }
}
fs.mkdirSync('.cache', { recursive: true })
fs.mkdirSync('release/0.4.13', { recursive: true })
fs.writeFileSync(
  '.cache/runtime.gz',
  require('node:zlib').gzipSync(JSON.stringify(payload)),
)
fs.writeFileSync(
  '.cache/sea.json',
  JSON.stringify({
    main: 'scripts/sea.cjs',
    output: '.cache/host.blob',
    disableExperimentalSEAWarning: true,
    assets: { runtime: '.cache/runtime.gz' },
  }),
)
execFileSync(process.execPath, ['--experimental-sea-config', '.cache/sea.json'])
const exe =
  process.platform === 'win32'
    ? 'release/0.4.13/gnode-host.exe'
    : 'release/0.4.13/gnode-host-linux-x64'
fs.copyFileSync(process.execPath, exe)
require('postject')
  .inject(exe, 'NODE_SEA_BLOB', fs.readFileSync('.cache/host.blob'), {
    sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  })
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
