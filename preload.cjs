const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    getTunnelConfig: () => ipcRenderer.invoke('get-tunnel-config'),
    saveTunnelConfig: (subdomain) => ipcRenderer.invoke('save-tunnel-config', subdomain),
    restartTunnel: () => ipcRenderer.invoke('restart-tunnel'),
    getTunnelStatus: () => ipcRenderer.invoke('get-tunnel-status')
});
