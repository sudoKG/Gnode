const fs = require('node:fs/promises')
const path = require('node:path')
const { token, check } = require('../core/crypto.cjs')

// Only the encrypted file crosses the private staging directory. Picker
// tokens and persisted tree URIs stay on the native side of the WebView.
module.exports = (send, root) => {
  let pending
  async function request(action, name, directory, bytes) {
    check(!pending, 'Close the previous file picker first.')
    const ticket = token()
    const file = path.join(root, 'recovery-' + ticket)
    let timer
    try {
      if (bytes) await fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
      const result = await new Promise((resolve, reject) => {
        pending = { ticket, resolve }
        timer = setTimeout(
          () => reject(Error('File selection timed out.')),
          300000,
        )
        send({ fileRequest: { ticket, action, name, directory } })
      })
      if (result.cancelled) return null
      check(
        result.success,
        'File unavailable. Check access, storage and the 32 MiB size limit.',
      )
      if (action === 'open') return await fs.readFile(file)
      if (action === 'folder') {
        check(
          result.folder?.startsWith('content://'),
          'Choose a backup folder.',
        )
        return result.folder
      }
      return true
    } finally {
      clearTimeout(timer)
      pending = null
      await fs.unlink(file).catch(() => {})
    }
  }
  return {
    read: () => request('open'),
    write: (bytes, name, directory) => request('save', name, directory, bytes),
    folder: () => request('folder'),
    result: (r) => {
      if (pending && pending.ticket === r.ticket) pending.resolve(r)
    },
  }
}
