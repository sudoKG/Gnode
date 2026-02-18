import express from 'express';
import http from 'http';
import Gun from 'gun';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------------
// Auto-build frontend if dist/ doesn't exist
// ---------------------
const distPath = path.join(__dirname, 'dist');
if (!fs.existsSync(distPath)) {
    console.log('📦 Building frontend (first run)...');
    execSync('npx vite build', { cwd: __dirname, stdio: 'inherit' });
    console.log('✅ Build complete.\n');
}

// ---------------------
// Single unified server — Gun relay + signaling + static files
// Every user running this IS a Gun relay node.
// ---------------------
const app = express();
const server = http.createServer(app);

// Serve static frontend
app.use(express.static(distPath));

// Gun relay — attaches to the same HTTP server
const gun = Gun({
    web: server,
    file: 'gun-data',
});

// ---------------------
// WebSocket signaling for WebRTC voice/video
// REMOVED: Signaling is now decentralized via Gun.js
// ---------------------

// Upgrade handling — route to Gun
server.on('upgrade', (req, socket, head) => {
    // Gun handles its own upgrade via the 'web' option — just let it flow?
    // Gun attaches to 'server' directly. We don't need manual upgrade handling for Gun unless proxying.
    // Express doesn't handle upgrades. 'http.createServer(app)' does.
    // Gun attaches to the http server instance. It handles upgrades automatically.
});

// SPA fallback — serve index.html for all non-API routes
app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
});

// ---------------------
// Start
// ---------------------
const PORT = process.env.PORT || 4200;

// Get local network IP for display
import os from 'os';
function getLocalIP() {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                return net.address;
            }
        }
    }
    return 'localhost';
}

// ---------------------
// Localtunnel (Auto-Public URL)
// ---------------------
import localtunnel from 'localtunnel';
let publicUrl = null;

async function startTunnel() {
    try {
        const tunnel = await localtunnel({ port: PORT });
        publicUrl = tunnel.url;
        console.log(`\n🌍 Public Tunnel Open: ${publicUrl}`);
        console.log(`   (This URL is auto-published to Gun.js so friends can connect!)`);

        tunnel.on('close', () => {
            console.log('Tunnel closed');
        });
    } catch (err) {
        console.error('Failed to start localtunnel:', err);
    }
}

// Endpoint for frontend to get the public URL
app.get('/api/tunnel-url', (req, res) => {
    res.json({ url: publicUrl });
});

server.listen(PORT, '0.0.0.0', () => {
    const localIP = getLocalIP();
    console.log(`\n🚀 Gnode is running!`);
    console.log(`- GUI:     http://localhost:${PORT}`);
    console.log(`   Network: http://${localIP}:${PORT}`);
    console.log(`\n   🔗 Gun relay:   http://localhost:${PORT}/gun`);

    // Start Tunnel
    startTunnel();
});
