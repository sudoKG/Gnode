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
        backgroundColor: '#1a1a2e', // Default background to prevent white flash
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.cjs')
        },
        autoHideMenuBar: true,
    });

    // In dev, load localhost. In prod, load bundled file.
    // For this build, we are bundling the server too, so we'll always point to localhost
    // AFTER starting the internal server.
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
}

function startServer() {
    const expressApp = express();
    const server = http.createServer(expressApp);

    // In production (packaged), static files are in resources/app/dist
    // In dev, they are in dist
    const distPath = path.join(__dirname, 'dist');

    expressApp.use(express.static(distPath));

    // Gun relay
    Gun({ web: server, file: 'gun-data' });

    // Fallback
    expressApp.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
    });

    server.listen(PORT, '0.0.0.0', () => {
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
