/**
 * Gun.js instance — shared across the app.
 * Connects to the local relay (same origin) and public Gun peers for
 * cross-network data sync. Every user running the app IS a relay node.
 */
import Gun from 'gun';
import 'gun/sea.js';

// Connect to:
// 1. Local relay (same origin) — for fast local network sync
// 2. Public relay (Gun Manhattan) — for cross-network sync
const peers = [
    `${window.location.origin}/gun`,
    'https://gun-manhattan.herokuapp.com/gun',
    'https://gun-us.herokuapp.com/gun',
    'https://gun-eu.herokuapp.com/gun',
    'https://peer.wallie.io/gun',
    'https://plato.run/gun'
];

console.log('[Gun] Connecting to relays:', peers);

const gun = Gun({
    peers: peers,
    localStorage: true,
});

gun.on('hi', (peer) => {
    console.log('[Gun] Connected to relay peer:', peer.url || peer);
});

export default gun;
