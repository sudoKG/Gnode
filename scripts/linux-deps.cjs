const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
execFileSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  [
    'install',
    '--prefix',
    '.cache/runtime',
    'node-linux-x64@24.24.0',
    'node-win-x64@24.24.0',
    '--ignore-scripts',
    '--force',
    '--no-audit',
    '--no-fund',
  ],
  { shell: process.platform === 'win32', stdio: 'inherit' },
)
import('@electron/get').then(async ({ downloadArtifact }) => {
  const zip = await downloadArtifact({
    version: require('electron/package.json').version,
    artifactName: 'electron',
    platform: 'linux',
    arch: 'x64',
    checksums: require('electron/checksums.json'),
  })
  fs.copyFileSync(zip, '.cache/electron-linux.zip')
})
