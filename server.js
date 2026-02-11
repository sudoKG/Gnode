import express from 'express';
import http from 'http';
import { WebSocketServer } from 'ws';
import Gun from 'gun';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------------
// Gun.js Relay — its own HTTP server on port 3001
// This avoids WebSocket conflicts with the signaling server.
// ---------------------
const gunApp = express();
const gunServer = http.createServer(gunApp);

const gun = Gun({
    web: gunServer,
    file: 'gun-data',
});

gunApp.get('/', (req, res) => {
    res.json({ ok: true, msg: 'Gun relay active' });
});

const GUN_PORT = 3001;
gunServer.listen(GUN_PORT, () => {
    console.log(`   Gun relay: http://localhost:${GUN_PORT}/gun`);
});

// ---------------------
// Main server — signaling + static files on port 3000
// ---------------------
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/signal' });

// Track connected peers: peerId -> ws
const peers = new Map();

wss.on('connection', (ws) => {
    let peerId = null;

    ws.on('message', (raw) => {
        try {
            const msg = JSON.parse(raw);

            switch (msg.type) {
                case 'register': {
                    peerId = msg.peerId;
                    peers.set(peerId, ws);
                    console.log(`[Signal] Peer registered: ${peerId}`);
                    break;
                }

                case 'signal': {
                    const target = peers.get(msg.targetPeerId);
                    if (target && target.readyState === 1) {
                        target.send(JSON.stringify({
                            type: 'signal',
                            fromPeerId: peerId,
                            signal: msg.signal,
                            channelKey: msg.channelKey,
                        }));
                    }
                    break;
                }

                case 'voice-join': {
                    for (const [id, socket] of peers) {
                        if (id !== peerId && socket.readyState === 1) {
                            socket.send(JSON.stringify({
                                type: 'voice-join',
                                peerId: peerId,
                                channelKey: msg.channelKey,
                                nickname: msg.nickname,
                            }));
                        }
                    }
                    break;
                }

                case 'voice-leave': {
                    for (const [id, socket] of peers) {
                        if (id !== peerId && socket.readyState === 1) {
                            socket.send(JSON.stringify({
                                type: 'voice-leave',
                                peerId: peerId,
                                channelKey: msg.channelKey,
                            }));
                        }
                    }
                    break;
                }

                default:
                    break;
            }
        } catch (e) {
            console.error('[Signal] Bad message:', e);
        }
    });

    ws.on('close', () => {
        if (peerId) {
            peers.delete(peerId);
            for (const [id, socket] of peers) {
                if (socket.readyState === 1) {
                    socket.send(JSON.stringify({
                        type: 'peer-disconnect',
                        peerId: peerId,
                    }));
                }
            }
            console.log(`[Signal] Peer disconnected: ${peerId}`);
        }
    });
});

// ---------------------
// Serve static files (production build only)
// ---------------------
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));

    app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
    });
}

// ---------------------
// Start main server
// ---------------------
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n🚀 Decentralized Discord relay running`);
    console.log(`   Signaling: ws://localhost:${PORT}/signal`);
});
