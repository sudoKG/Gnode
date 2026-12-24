const test = require('node:test')
const assert = require('node:assert/strict')
const { availableVersion, updateChecker } = require('../core/updates.cjs')
const current = require('../package.json').version

function release(version) {
  return {
    draft: false,
    prerelease: false,
    tag_name: 'v' + version,
    assets: [
      'gnode-Setup-' + version + '.exe',
      'gnode-Android-' + version + '.apk',
    ].map((name) => ({ name, state: 'uploaded', size: 30 })),
  }
}
test('update notices require a newer stable release with a completed platform download', () => {
  const r = release('0.4.10')
  const check = (patch, os = 'win32') =>
    availableVersion({ ...r, ...patch }, os, '0.4.9')
  assert.equal(check({}), '0.4.10')
  assert.equal(check({}, 'android'), '0.4.10')
  for (const patch of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v0.4.10-rc' },
    { tag_name: 'v0.4.10/extra' },
    release('0.4.9'),
    release('0.3.50'),
    { assets: [r.assets[1]] },
    { assets: [{ ...r.assets[0], size: 0 }] },
    { assets: [{ ...r.assets[0], state: 'new' }] },
  ])
    assert.equal(check(patch), null)
  assert.equal(check({ assets: [r.assets[0]] }, 'android'), null)
  assert.equal(check({}, 'linux'), null)
  assert.match(
    require('node:fs').readFileSync('android/AndroidManifest.xml', 'utf8'),
    new RegExp('android:versionName="' + current.replaceAll('.', '[.]') + '"'),
  )
})
test('update checks share requests, retry offline and honor per-profile version dismissals', async () => {
  let now = 0,
    loads = 0
  const a = new Map(),
    b = new Map()
  const checker = updateChecker(
    'android',
    async () => {
      if (++loads === 1) throw Error('offline')
      return release('99.0.' + loads)
    },
    () => now,
  )
  assert.equal(await checker.check(a), null)
  assert.equal(await checker.check(a), null)
  assert.equal(loads, 1)
  now += 15 * 60000
  assert.deepEqual(await Promise.all([checker.check(a), checker.check(b)]), [
    '99.0.2',
    '99.0.2',
  ])
  assert.equal(loads, 2)
  assert.throws(() => checker.releaseUrl('https://example.com'))
  assert.equal(
    checker.releaseUrl('99.0.2'),
    'https://github.com/sudoKG/Gnode/releases/tag/v99.0.2',
  )
  checker.dismiss(a, '99.0.2')
  assert.equal(await checker.check(a), null)
  assert.equal(await checker.check(b), '99.0.2')
  now += 6 * 3600000
  assert.equal(await checker.check(a), '99.0.3')
})
test('manual update checks refresh a cached or dismissed version and report offline and missing downloads', async () => {
  const db = new Map()
  let data = release(current)
  const checker = updateChecker('android', async () => {
    if (!data) throw Error('offline')
    return data
  })
  assert.equal(await checker.check(db, true), null)
  data = release('99.0.0')
  assert.equal(await checker.check(db), null)
  assert.equal(await checker.check(db, true), '99.0.0')
  checker.dismiss(db, '99.0.0')
  assert.equal(await checker.check(db), null)
  assert.equal(await checker.check(db, true), '99.0.0')
  data = null
  await assert.rejects(checker.check(db, true), /Could not check/)
  data = { ...release('99.0.1'), assets: [] }
  await assert.rejects(checker.check(db, true), /not ready/)
})
