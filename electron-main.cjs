const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const express = require('express');
const http = require('http');
const Gun = require('gun');

// Port to run the internal server on
const PORT = 4200;

function createWindow() {
    const win = new BrowserWindow({
        width: 1280,
        height: 800,
        frame: false, // Custom title bar
        backgroundColor: '#1a1a2e',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.cjs')
        },
        autoHideMenuBar: true,
    });

    win.loadURL(`http://localhost:${PORT}`);

    // Window Control Handlers
    ipcMain.on('window-minimize', () => win.minimize());
    ipcMain.on('window-maximize', () => {
        if (win.isMaximized()) {
            win.unmaximize();
        } else {
            win.maximize();
        }
    });
    ipcMain.on('window-close', () => win.close());

    // Legacy IPC stubs for compatibility
    ipcMain.handle('get-tunnel-config', async () => ({}));
    ipcMain.handle('save-tunnel-config', async () => ({}));
    ipcMain.handle('restart-tunnel', async () => ({ success: true }));
    ipcMain.handle('get-tunnel-status', () => ({ url: null, status: 'mesh-mode' }));
}

async function startServer() {
    const expressApp = express();
    const server = http.createServer(expressApp);

    const distPath = path.join(__dirname, 'dist');
    expressApp.use(express.static(distPath));

    // Local Gun Relay (Internal Only)
    // This allows the renderer (Electron) to have a stable local endpoint 
    // to attach to if needed, but Trystero handles the mesh.
    Gun({ web: server });

    // Fallback
    expressApp.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
    });

    server.listen(PORT, '0.0.0.0', async () => {
        console.log(`Internal server running on port ${PORT}`);
        createWindow();
    });
}

app.whenReady().then(startServer);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        startServer();
    }
});
