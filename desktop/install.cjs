const fs = require('node:fs/promises')
const path = require('node:path')
const { spawn } = require('node:child_process')
async function install(platform, file, { app, shell }) {
  if (platform === 'linux') {
    const error = await shell.openPath(file)
    if (error)
      throw Error('Install a Debian package manager to open this update.')
    return 'Finish in the Linux package installer, then reopen Gnode.'
  }
  if (platform === 'appimage') {
    const target = process.env.APPIMAGE
    if (
      !target ||
      !path.isAbsolute(target) ||
      !(await fs.lstat(target)).isFile()
    )
      throw Error('Cannot find running AppImage')
    const temp = target + '.' + process.pid + '.new'
    await fs.copyFile(file, temp, fs.constants.COPYFILE_EXCL)
    try {
      await fs.chmod(temp, 0o755)
      await fs.copyFile(target, target + '.previous')
      await fs.rename(temp, target)
      await fs.unlink(file).catch(() => {})
      app.relaunch({ execPath: target, args: [] })
    } catch (e) {
      await fs.unlink(temp).catch(() => {})
      throw e
    }
  } else if (platform === 'win32') {
    const child = spawn(file, ['/S', '--updated', '--force-run'], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    })
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
    child.unref()
  } else throw Error('Unsupported installer')
  app.quit()
}
module.exports = { install }
