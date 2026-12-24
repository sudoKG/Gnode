const installed = require('../package.json').version
const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
const minute = 60_000

function assetName(platform, version) {
  return {
    win32: 'gnode-Setup-' + version + '.exe',
    android: 'gnode-Android-' + version + '.apk',
    linux: 'gnode-desktop-' + version + '-amd64.deb',
    appimage: 'gnode-' + version + '-x86_64.AppImage',
  }[platform]
}
function availableVersion(release, platform, current = installed) {
  if (release?.draft !== false || release.prerelease !== false) return null
  const tag = release.tag_name
  if (typeof tag !== 'string' || !tag.startsWith('v')) return null
  const version = tag.slice(1)
  if (!stable.test(version) || !stable.test(current)) return null
  const parts = current.split('.').map(Number)
  const next = version.split('.').map(Number)
  const diff = next.findIndex((n, i) => n !== parts[i])
  if (diff < 0 || next[diff] < parts[diff]) return null
  const filename = assetName(platform, version)
  return filename &&
    release.assets?.some(
      (a) => a.name === filename && a.state === 'uploaded' && a.size > 0,
    )
    ? version
    : null
}

async function latestRelease() {
  const response = await fetch(
    'https://api.github.com/repos/sudoKG/Gnode/releases/latest',
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Gnode-Update-Check',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    },
  )
  if (!response.ok) throw Error('Release check unavailable')
  return response.json()
}

// Share a single request across foreground events and account changes.
function updateChecker(platform, load = latestRelease, now = Date.now) {
  let available = null
  let nextCheck = 0
  let pending,
    metadata,
    busy = false
  return {
    async check(db, manual = false) {
      if ((manual || now() >= nextCheck) && !pending) {
        pending = load()
          .then((release) => {
            if (
              release?.draft !== false ||
              release.prerelease !== false ||
              !Array.isArray(release.assets) ||
              !release.tag_name?.startsWith('v') ||
              !stable.test(release.tag_name.slice(1))
            )
              throw Error('Invalid release')
            metadata = release
            available = availableVersion(release, platform)
            nextCheck = now() + 6 * 60 * minute
          })
          .catch(() => {
            // Keep a previously confirmed notice while offline.
            nextCheck = now() + 15 * minute
            return false
          })
          .finally(() => {
            pending = null
          })
      }
      const success = await pending
      if (manual) {
        if (success === false)
          throw Error('Could not check GitHub. Try again later.')
        if (available) return available
        const next = metadata.tag_name.slice(1).split('.').map(Number)
        const current = installed.split('.').map(Number)
        const i = next.findIndex((n, i) => n !== current[i])
        if (i >= 0 && next[i] > current[i])
          throw Error(
            'A new release is listed but its download is not ready for this device.',
          )
        return null
      }
      return available && db.get('dismissedUpdate') !== available
        ? available
        : null
    },
    dismiss(db, version) {
      if (available && version === available) db.set('dismissedUpdate', version)
    },
    async download(db, version, directory, progress, manual = false) {
      if (
        busy ||
        !available ||
        version !== available ||
        (!manual && db.get('dismissedUpdate') === version)
      )
        throw Error('Release unavailable')
      busy = true
      try {
        const name = assetName(platform, version)
        return await require('./update-download.cjs').download(
          metadata,
          name,
          directory,
          progress,
        )
      } finally {
        busy = false
      }
    },
    releaseUrl(version) {
      if (!available || version !== available)
        throw Error('Release unavailable')
      return 'https://github.com/sudoKG/Gnode/releases/tag/v' + version
    },
  }
}
module.exports = { assetName, availableVersion, latestRelease, updateChecker }
