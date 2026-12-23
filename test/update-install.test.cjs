const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const os = require('node:os')
const fs = require('node:fs/promises')
const path = require('node:path')
const { download } = require('../core/update-download.cjs')
const { availableVersion, assetName } = require('../core/updates.cjs')
const reading = require('../core/reading.cjs')
test('only signed complete releases install, with per-platform filenames and integrity checks', async (t) => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  })
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gnode-test-update-'))
  t.after(() => fs.rm(dir, { force: true, recursive: true }))
  const next = '99.0.1'
  const content = Buffer.from('demo installer')
  for (const platform of ['win32', 'linux', 'android', 'appimage']) {
    const name = assetName(platform, next)
    const digest =
      'sha256:' + crypto.createHash('sha256').update(content).digest('hex')
    const sig = crypto
      .sign('sha256', Buffer.from(name + ' ' + digest), privateKey)
      .toString('base64')
    const r = {
      tag_name: 'v' + next,
      draft: false,
      prerelease: false,
      assets: [{ name, size: content.length, digest, state: 'uploaded' }],
      body: '<!-- gnode-update ' + name + ' ' + sig + ' -->',
    }
    assert.equal(availableVersion(r, platform), next)
    const progress = []
    const mock = async (url) => {
      assert.equal(
        url,
        'https://github.com/sudoKG/Gnode/releases/download/v' +
          next +
          '/' +
          name,
      )
      return new Response(content)
    }
    await assert.rejects(
      download(r, name, dir, () => {}, mock),
      /publisher/,
    )
    await assert.rejects(
      download(
        r,
        name,
        dir,
        () => {},
        async () => new Response('wrong'),
        publicKey,
      ),
      /verification/,
    )
    await assert.rejects(
      download(
        r,
        name,
        dir,
        () => {},
        async () => new Response(Buffer.alloc(content.length)),
        publicKey,
      ),
      /verification/,
    )
    await assert.rejects(
      download(
        r,
        name,
        dir,
        () => {},
        async () => Response.redirect('https://example.org'),
        publicKey,
      ),
      /source/,
    )
    assert.deepEqual(await fs.readdir(dir), [])
    const dest = await download(
      r,
      name,
      dir,
      (p) => progress.push(p),
      mock,
      publicKey,
    )
    assert.equal(progress.at(-1), 100)
    assert.deepEqual(await fs.readFile(dest), content)
    await fs.unlink(dest)
  }
})
test('restore old message context per channel or shared DM route, clear on reaching bottom', () => {
  const db = new Map(),
    rows = Array.from({ length: 170 }, (_, id) => ({ id: String(id) }))
  const p = { id: '20', y: -3.5 }
  reading.save(db, 'a', 'general', p)
  assert.deepEqual(reading.page(db, 'a', 'general', rows, 80), {
    anchor: p,
    count: 158,
  })
  assert.equal(reading.page(db, 'b', 'general', rows, 80).anchor, null)
  reading.save(db, 'a', 'dm:one', p)
  assert.deepEqual(reading.page(db, 'b', 'dm:one', rows, 80).anchor, p)
  reading.save(db, 'a', 'general', null)
  assert.equal(reading.page(db, 'a', 'general', rows, 80).anchor, null)
})
