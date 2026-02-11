/**
 * Gun.js instance — shared across the app.
 * Connects to the relay node on port 3001 for data sync.
 */
import Gun from 'gun';
import 'gun/sea.js';

// Gun relay runs on port 3001 (separate from signaling on 3000)
const relayUrl = window.location.hostname === 'localhost'
    ? 'http://localhost:3001/gun'
    : `${window.location.origin}/gun`;

console.log('[Gun] Connecting to relay:', relayUrl);

const gun = Gun({
    peers: [relayUrl],
    localStorage: true,
});

gun.on('hi', (peer) => {
    console.log('[Gun] Connected to relay peer');
});

export default gun;
