import { joinRoom } from 'trystero/mqtt';

// Multi-Broker Redundancy
const MQTT_CONFIG = {
    appId: 'gnode-chat-app',
    mqttUrl: [
        'wss://test.mosquitto.org:8081',
        'wss://broker.emqx.io:8084/mqtt',
        'wss://broker.hivemq.com:8000/mqtt'
    ]
};

// Global Mesh State
let room;
let sendMsg;

/**
 * Initialize the P2P Mesh and link it to Gun.js
 * @param {Object} gun - The Gun.js instance
 * @param {String} roomId - The unique room ID (Discovery Code)
 */
export function joinMesh(gun, roomId = 'gnode-global-v1') {
    if (room) {
        console.log('[Mesh] Leaving info room...');
        room.leave();
    }

    console.log(`[Mesh] Joining Trystero room (MQTT): ${roomId}`);
    // Trystero/MQTT auto-cycles through URLs if array provided
    room = joinRoom(MQTT_CONFIG, roomId);

    // Create a data channel for Gun Protocol
    const [send, get] = room.makeAction('gun-protocol');
    sendMsg = send;

    // 1. INCOMING: Feed received messages into Gun
    get((msg, peerId) => {
        // console.log(`[Mesh] < IN from ${peerId}`, msg);
        if (msg) {
            gun.on('in', msg);
        }
    });

    // 2. OUTGOING: Intercept Gun's 'out' event and broadcast
    // We add a listener to the Gun instance's root 'out' event
    // IMPORTANT: We must ensure we don't create an infinite loop. 
    // Gun handles deduplication, but we should be careful.

    // We use the internal 'opt.on' if available, or just wrap the instance.
    // The standard way to extend Gun is via `gun.on('out')`.
    gun.on('out', function (msg) {
        this.to.next(msg); // Pass down the chain (important!)

        // Broadcast to P2P Mesh
        // msg is the Gun graph diff or get request
        if (sendMsg) {
            // console.log('[Mesh] > OUT', msg);
            sendMsg(msg);
        }
    });

    // Peer Events for UI
    room.onPeerJoin(peerId => {
        console.log(`[Mesh] Peer Joined: ${peerId}`);
        updatePeerCount();
    });

    room.onPeerLeave(peerId => {
        console.log(`[Mesh] Peer Left: ${peerId}`);
        updatePeerCount();
    });

    return room;
}

function updatePeerCount() {
    const peers = room ? room.getPeers() : [];
    const count = Object.keys(peers).length;
    const el = document.getElementById('mesh-peer-count');
    if (el) {
        el.innerText = `${count} Peers Connected`;
        el.style.color = count > 0 ? '#4caf50' : '#aaa';
    }
}

export function getMeshPeers() {
    return room ? room.getPeers() : {};
}
