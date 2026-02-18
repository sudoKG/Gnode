/**
 * Gun.js instance — shared across the app.
 * Connects to the local relay (same origin) and public Gun peers for
 * cross-network data sync. Every user running the app IS a relay node.
 */
import Gun from 'gun';
import 'gun/sea.js';
import { joinMesh } from './mesh.js';

// Configuration
const DEFAULT_ROOM = 'gnode-global-v1';

// We still allow custom peers (HTTP Relays) as backup/hybrid mode
let customPeers = JSON.parse(localStorage.getItem('gnode_custom_peers') || '[]');

const gunOpts = {
    peers: customPeers, // Only use custom peers if user added them manually
    localStorage: true,
    radisk: true, // Enable local storage persistence
    multicast: false // We use Trystero instead of Gun's built-in multicast
};

console.log('[Gun] Initializing P2P Node...');
const gun = Gun(gunOpts);

// Start the P2P Mesh
// We check if a room ID is stored, otherwise default.
const currentRoom = localStorage.getItem('gnode_room_id') || DEFAULT_ROOM;
joinMesh(gun, currentRoom);

// Helper to switch rooms
export const switchRoom = (roomId) => {
    if (!roomId) return;
    localStorage.setItem('gnode_room_id', roomId);
    window.location.reload();
};

// Helper APIs for UI
export const getRoomId = () => localStorage.getItem('gnode_room_id') || DEFAULT_ROOM;

export const resetNetwork = () => {
    localStorage.removeItem('gnode_room_id');
    localStorage.removeItem('gnode_custom_peers');
    window.location.reload();
};

export { isPrivacyMode }; // Legacy export

gun.on('hi', (peer) => {
    console.log('[Gun] Connected to peer:', peer.url || peer);
});

export default gun;

// Legacy Wrappers for App Compatibility (can be removed later)
const isPrivacyMode = false;
export const addPeer = (url) => {
    customPeers.push(url);
    localStorage.setItem('gnode_custom_peers', JSON.stringify(customPeers));
    window.location.reload();
};
export const removePeer = (url) => {
    customPeers = customPeers.filter(p => p !== url);
    localStorage.setItem('gnode_custom_peers', JSON.stringify(customPeers));
    window.location.reload();
};
export const getPeerLists = () => ({ default: [], custom: customPeers });

