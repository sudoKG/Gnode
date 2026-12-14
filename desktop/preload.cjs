const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('gnode', {
  call: (op, args) => ipcRenderer.invoke('command', op, args),
  on: (type, cb) => {
    const fn = (_, payload) => cb(payload)
    ipcRenderer.on(type, fn)
    return () => ipcRenderer.removeListener(type, fn)
  },
})
