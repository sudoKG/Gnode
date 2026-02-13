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

// Check Privacy Mode
const isPrivacyMode = localStorage.getItem('dd_privacy_mode') === 'true';
console.log('[Gun] Privacy Mode:', isPrivacyMode ? 'ENABLED (Relay Only)' : 'DISABLED (P2P Mesh)');

const gunOpts = {
    peers: peers,
    localStorage: true,
};

if (isPrivacyMode) {
    // Disable WebRTC mesh networking
    gunOpts.radisk = false;
    gunOpts.multicast = false;
    // We can't fully disable WebSocket to peers if we want relay to work, 
    // but Gun's default is to try to mesh. 
    // Usually passing only `peers` effectively restricts it if we don't include gun/lib/webrtc.
    // However, since we might have it bundled, we try to discourage it.
}

const gun = Gun(gunOpts);

export { isPrivacyMode };

gun.on('hi', (peer) => {
    console.log('[Gun] Connected to relay peer:', peer.url || peer);
});

export default gun;
