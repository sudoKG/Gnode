const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')
const publisher = {
  key: Buffer.from(require('./update-key.cjs'), 'base64'),
  type: 'spki',
  format: 'der',
}
function verify(release, name, publicKey = publisher) {
  const asset = release.assets.find((a) => a.name === name)
  const prefix = '<!-- gnode-update ' + name + ' '
  const line = release.body
    ?.split(/\r?\n/)
    .find((x) => x.startsWith(prefix) && x.endsWith(' -->'))
  if (
    !line ||
    !asset ||
    asset.state !== 'uploaded' ||
    !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > 350 * 1024 * 1024 ||
    !crypto.verify(
      'sha256',
      Buffer.from(name + ' ' + asset.digest),
      publicKey,
      Buffer.from(line.slice(prefix.length, -4), 'base64'),
    )
  )
    throw Error('Could not verify the Gnode publisher. No update installed.')
  return asset
}
async function download(
  release,
  name,
  directory,
  progress,
  request = fetch,
  publicKey = publisher,
) {
  const asset = verify(release, name, publicKey)
  const signal = AbortSignal.timeout(15 * 60 * 1000)
  const url =
    'https://github.com/sudoKG/Gnode/releases/download/' +
    encodeURIComponent(release.tag_name) +
    '/' +
    encodeURIComponent(name)
  let response = await request(url, { redirect: 'manual', signal })
  if (response.status === 302) {
    const dest = new URL(response.headers.get('location'))
    if (dest.origin !== 'https://release-assets.githubusercontent.com')
      throw Error('Unexpected update source')
    response = await request(dest, { redirect: 'error', signal })
  }
  if (response.status !== 200) throw Error('Update download failed')
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  const file = path.join(directory, name)
  const partial = file + '.' + crypto.randomUUID() + '.part'
  const hash = crypto.createHash('sha256')
  let received = 0,
    last = -1
  try {
    const out = await fs.open(partial, 'wx', 0o600)
    try {
      for await (const chunk of response.body) {
        received += chunk.length
        if (received > asset.size) throw Error('Invalid update size')
        hash.update(chunk)
        await out.writeFile(chunk)
        const percent = Math.floor((100 * received) / asset.size)
        if (percent !== last) {
          progress(percent)
          last = percent
        }
      }
      await out.sync()
    } finally {
      await out.close()
    }
    if (
      received !== asset.size ||
      asset.digest !== 'sha256:' + hash.digest('hex')
    )
      throw Error('Update verification failed')
    await fs.rename(partial, file)
    return file
  } catch (e) {
    await fs.unlink(partial).catch(() => {})
    throw e
  }
}
module.exports = { verify, download }
