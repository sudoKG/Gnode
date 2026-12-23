const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('gnode', {
  offlineTest: !!process.env.GNODE_DISC && !!process.env.GNODE_TEST_DIR,
  call: (op, args) => ipcRenderer.invoke('command', op, args),
  on: (type, cb) => {
    const fn = (_, payload) => cb(payload)
    ipcRenderer.on(type, fn)
    return () => ipcRenderer.removeListener(type, fn)
  },
})
