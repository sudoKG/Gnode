const { dialog } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { maxBytes } = require('../core/recovery.cjs')
const { token, check } = require('../core/crypto.cjs')
const filters = [{ name: 'Gnode account', extensions: ['gnode'] }]
module.exports = (window) => ({
  async read() {
    const choice = await dialog.showOpenDialog(window(), {
      title: 'Open account backup',
      properties: ['openFile'],
      filters,
    })
    if (choice.canceled) return null
    const file = await fs.open(choice.filePaths[0], 'r')
    try {
      const info = await file.stat()
      check(
        info.isFile() && info.size <= maxBytes,
        'Select an account file up to 32 MiB.',
      )
      return await file.readFile()
    } finally {
      await file.close()
    }
  },
  async folder() {
    const choice = await dialog.showOpenDialog(window(), {
      title: 'Choose a folder for daily backups',
      properties: ['openDirectory', 'createDirectory'],
    })
    return choice.canceled ? null : choice.filePaths[0]
  },
  async write(bytes, name, directory) {
    if (directory) {
      await fs.writeFile(path.join(directory, name), bytes, {
        flag: 'wx',
        mode: 0o600,
      })
      return true
    }
    const choice = await dialog.showSaveDialog(window(), {
      title: 'Save account backup',
      defaultPath: name,
      filters,
    })
    if (choice.canceled) return false
    const tmp = choice.filePath + '.' + token() + '.tmp'
    try {
      await fs.writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 })
      await fs.rename(tmp, choice.filePath)
      return true
    } finally {
      await fs.unlink(tmp).catch(() => {})
    }
  },
})
