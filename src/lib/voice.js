/**
 * Voice chat — WebRTC mesh via simple-peer + WebSocket signaling.
 * Each peer in a voice channel connects directly to every other peer.
 * simple-peer is loaded dynamically to avoid blocking app startup.
 * 
 * Presence is heartbeat-based: each user writes lastSeen every 10s.
 * watchers ignore users whose lastSeen is older than 30s.
 */
import { getPeerId, getNickname, getAvatar } from './identity.js';
import gun from './gun.js';

let SimplePeer = null;
let signalingSocket = null;
let currentChannelKey = null;
let localStream = null;
let localVideoStream = null;
let _isCameraOn = false;
const peerConnections = new Map(); // peerId -> SimplePeer instance
const remoteAudioElements = new Map(); // peerId -> HTMLAudioElement

// Callbacks
let _onPeersChanged = null;
let _onSelfMuteChanged = null;
let _onSpeakingChanged = null;
let _onVideoStream = null; // (peerId, stream|null) callback for video
let _isMuted = false;
let _isDeafened = false;

// Speaking detection
let _audioContext = null;
const _speakingState = new Map(); // peerId -> boolean
const _analysers = new Map(); // peerId -> { analyser, dataArray, interval }
const SPEAKING_THRESHOLD = 15; // audio level threshold (0-255)

// Heartbeat
let _heartbeatInterval = null;
const HEARTBEAT_MS = 10000; // 10 seconds
const PRESENCE_STALE_MS = 30000; // 30 seconds

// ===========================
// Cleanup on page unload / tab close
// ===========================
if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
        cleanupPresence();
    });
}

/**
 * Remove our presence from Gun (called on leave, unload, logout)
 */
function cleanupPresence() {
    if (currentChannelKey) {
        const pid = getPeerId();
        if (pid && pid !== 'anonymous') {
            gun.get('voicePresence').get(currentChannelKey).get(pid).put(null);
        }
    }
    if (_heartbeatInterval) {
        clearInterval(_heartbeatInterval);
        _heartbeatInterval = null;
    }
}

/**
 * Explicitly clean up all voice state (for logout)
 */
export function cleanupVoiceOnLogout() {
    cleanupPresence();
    leaveVoiceChannel();
}

/**
 * Start monitoring audio levels for a stream (speaking detection)
 */
function startSpeakingDetection(peerId, stream) {
    stopSpeakingDetection(peerId); // clean up previous

    if (!stream || stream.getAudioTracks().length === 0) return;

    try {
        if (!_audioContext) {
            _audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }

        const source = _audioContext.createMediaStreamSource(stream);
        const analyser = _audioContext.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.4;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const interval = setInterval(() => {
            analyser.getByteFrequencyData(dataArray);
            // Average of frequency data
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
            }
            const avg = sum / dataArray.length;
            const isSpeaking = avg > SPEAKING_THRESHOLD;
            const wasSpeaking = _speakingState.get(peerId) || false;

            if (isSpeaking !== wasSpeaking) {
                _speakingState.set(peerId, isSpeaking);
                if (_onSpeakingChanged) {
                    _onSpeakingChanged(peerId, isSpeaking);
                }
            }
        }, 100); // Check every 100ms

        _analysers.set(peerId, { analyser, source, interval });
    } catch (err) {
        console.warn('[Voice] Could not start speaking detection:', err);
    }
}

/**
 * Stop speaking detection for a peer
 */
function stopSpeakingDetection(peerId) {
    const entry = _analysers.get(peerId);
    if (entry) {
        clearInterval(entry.interval);
        try { entry.source.disconnect(); } catch (e) { /* ignore */ }
        _analysers.delete(peerId);
    }
    _speakingState.delete(peerId);
    if (_onSpeakingChanged) {
        _onSpeakingChanged(peerId, false);
    }
}

/**
 * Dynamically load simple-peer (avoids blocking app init if Buffer polyfill is missing)
 */
async function loadSimplePeer() {
    if (SimplePeer) return SimplePeer;
    try {
        const mod = await import('simple-peer');
        SimplePeer = mod.default || mod;
        console.log('[Voice] simple-peer loaded successfully');
        return SimplePeer;
    } catch (err) {
        console.error('[Voice] Failed to load simple-peer:', err);
        return null;
    }
}

/**
 * Connect to signaling server
 */
function ensureSignaling() {
    if (signalingSocket && signalingSocket.readyState === WebSocket.OPEN) return;

    const wsUrl =
        window.location.hostname === 'localhost'
            ? `ws://localhost:3000/signal`
            : `ws${window.location.protocol === 'https:' ? 's' : ''}://${window.location.host}/signal`;

    console.log('[Voice] Connecting to signaling server:', wsUrl);
    signalingSocket = new WebSocket(wsUrl);

    signalingSocket.onopen = () => {
        console.log('[Voice] Signaling server connected');
        // Register our peer ID
        signalingSocket.send(JSON.stringify({
            type: 'register',
            peerId: getPeerId(),
        }));
    };

    signalingSocket.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);
            handleSignalingMessage(msg);
        } catch (e) {
            console.error('[Voice] Bad signaling message:', e);
        }
    };

    signalingSocket.onerror = (err) => {
        console.error('[Voice] Signaling WebSocket error:', err);
    };

    signalingSocket.onclose = () => {
        console.log('[Voice] Signaling connection closed, will reconnect...');
        // Attempt reconnect after a delay
        setTimeout(ensureSignaling, 3000);
    };
}

/**
 * Handle incoming signaling messages
 */
function handleSignalingMessage(msg) {
    switch (msg.type) {
        case 'voice-join': {
            console.log(`[Voice] Peer ${msg.peerId} joined channel ${msg.channelKey}`);
            if (msg.channelKey === currentChannelKey && !peerConnections.has(msg.peerId)) {
                // Someone joined our channel — initiate connection as the offerer
                console.log(`[Voice] Creating peer connection to ${msg.peerId} (we are initiator)`);
                createPeerConnection(msg.peerId, true);
            }
            break;
        }

        case 'signal': {
            if (msg.channelKey === currentChannelKey) {
                const peer = peerConnections.get(msg.fromPeerId);
                if (peer) {
                    console.log(`[Voice] Received signal from ${msg.fromPeerId} (forwarding to existing peer)`);
                    peer.signal(msg.signal);
                } else if (currentChannelKey) {
                    // We got a signal but no peer yet — create one as answerer
                    console.log(`[Voice] Received signal from ${msg.fromPeerId} (creating answerer peer)`);
                    const newPeer = createPeerConnection(msg.fromPeerId, false);
                    if (newPeer) {
                        newPeer.signal(msg.signal);
                    }
                }
            }
            break;
        }

        case 'voice-leave':
        case 'peer-disconnect': {
            console.log(`[Voice] Peer ${msg.peerId} left/disconnected`);
            removePeer(msg.peerId);
            break;
        }
    }
}

/**
 * Create a WebRTC peer connection
 */
function createPeerConnection(remotePeerId, initiator) {
    if (!SimplePeer) {
        console.error('[Voice] SimplePeer not loaded yet');
        return null;
    }

    if (peerConnections.has(remotePeerId)) {
        console.log(`[Voice] Destroying existing connection to ${remotePeerId}`);
        peerConnections.get(remotePeerId).destroy();
    }

    console.log(`[Voice] Creating WebRTC peer: initiator=${initiator}, hasStream=${!!localStream}`);

    const peer = new SimplePeer({
        initiator,
        stream: localStream || undefined,
        trickle: true,
        config: {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
            ],
        },
    });

    peer._remotePeerId = remotePeerId;

    peer.on('signal', (signal) => {
        console.log(`[Voice] Sending signal to ${remotePeerId}: ${signal.type || 'candidate'}`);
        if (signalingSocket && signalingSocket.readyState === WebSocket.OPEN) {
            signalingSocket.send(JSON.stringify({
                type: 'signal',
                targetPeerId: remotePeerId,
                fromPeerId: getPeerId(),
                signal,
                channelKey: currentChannelKey,
            }));
        }
    });

    peer.on('connect', () => {
        console.log(`[Voice] ✅ WebRTC connected to ${remotePeerId}`);
        notifyPeersChanged();
    });

    peer.on('stream', (remoteStream) => {
        console.log(`[Voice] 🔊 Received stream from ${remotePeerId} — audio tracks: ${remoteStream.getAudioTracks().length}, video tracks: ${remoteStream.getVideoTracks().length}`);

        // Handle audio
        if (remoteStream.getAudioTracks().length > 0) {
            let audio = remoteAudioElements.get(remotePeerId);
            if (!audio) {
                audio = new Audio();
                audio.autoplay = true;
                remoteAudioElements.set(remotePeerId, audio);
            }
            audio.srcObject = remoteStream;
            audio.muted = _isDeafened;
            audio.play().catch((err) => {
                console.warn('[Voice] Audio play failed (user interaction needed?):', err);
            });

            // Start speaking detection on remote stream
            startSpeakingDetection(remotePeerId, remoteStream);
        }

        // Handle video
        if (remoteStream.getVideoTracks().length > 0) {
            console.log(`[Voice] 🎥 Received VIDEO stream from ${remotePeerId}`);
            if (_onVideoStream) {
                _onVideoStream(remotePeerId, remoteStream);
            }
        }
    });

    peer.on('close', () => {
        console.log(`[Voice] Peer ${remotePeerId} connection closed`);
        removePeer(remotePeerId);
    });

    peer.on('error', (err) => {
        console.error(`[Voice] Peer error with ${remotePeerId}:`, err.message);
        removePeer(remotePeerId);
    });

    peerConnections.set(remotePeerId, peer);
    notifyPeersChanged();

    return peer;
}

/**
 * Remove a peer connection
 */
function removePeer(peerId) {
    const peer = peerConnections.get(peerId);
    if (peer) {
        peer.destroy();
        peerConnections.delete(peerId);
    }

    const audio = remoteAudioElements.get(peerId);
    if (audio) {
        audio.srcObject = null;
        remoteAudioElements.delete(peerId);
    }

    stopSpeakingDetection(peerId);

    notifyPeersChanged();
}

/**
 * Notify UI that peers changed
 */
function notifyPeersChanged() {
    if (_onPeersChanged) {
        _onPeersChanged(getConnectedPeers());
    }
}

// ===========================
// Heartbeat presence
// ===========================
function startHeartbeat() {
    if (_heartbeatInterval) clearInterval(_heartbeatInterval);
    writePresence();
    _heartbeatInterval = setInterval(writePresence, HEARTBEAT_MS);
}

function writePresence() {
    if (!currentChannelKey) return;
    const pid = getPeerId();
    if (pid && pid !== 'anonymous') {
        gun.get('voicePresence').get(currentChannelKey).get(pid).put({
            nickname: getNickname(),
            avatar: getAvatar() || '',
            peerId: pid,
            joinedAt: Date.now(),
            lastSeen: Date.now(),
        });
    }
}

// ===========================
// Public API
// ===========================

/**
 * Join a voice channel
 */
export async function joinVoiceChannel(serverId, channelId) {
    // Ensure simple-peer is loaded
    const SP = await loadSimplePeer();
    if (!SP) {
        console.error('[Voice] Cannot join voice: simple-peer failed to load');
        return;
    }

    if (currentChannelKey) {
        leaveVoiceChannel();
    }

    currentChannelKey = `${serverId}/${channelId}`;
    console.log(`[Voice] Joining voice channel: ${currentChannelKey}`);

    // Get microphone
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        console.log('[Voice] Microphone acquired');
    } catch (err) {
        console.error('[Voice] Cannot access microphone:', err);
        localStream = null;
    }

    if (_isMuted && localStream) {
        localStream.getAudioTracks().forEach((t) => (t.enabled = false));
    }

    ensureSignaling();

    // Wait for signaling connection
    await new Promise((resolve) => {
        if (signalingSocket.readyState === WebSocket.OPEN) {
            resolve();
        } else {
            signalingSocket.addEventListener('open', resolve, { once: true });
        }
    });

    // Announce that we joined
    signalingSocket.send(JSON.stringify({
        type: 'voice-join',
        channelKey: currentChannelKey,
        peerId: getPeerId(),
        nickname: getNickname(),
    }));

    // Start heartbeat presence
    startHeartbeat();

    // Start speaking detection on local mic
    if (localStream) {
        startSpeakingDetection(getPeerId(), localStream);
    }

    notifyPeersChanged();
}

/**
 * Leave the current voice channel
 */
export function leaveVoiceChannel() {
    if (!currentChannelKey) return;

    console.log(`[Voice] Leaving voice channel: ${currentChannelKey}`);

    // Remove presence from Gun
    cleanupPresence();

    // Notify peers
    if (signalingSocket && signalingSocket.readyState === WebSocket.OPEN) {
        signalingSocket.send(JSON.stringify({
            type: 'voice-leave',
            channelKey: currentChannelKey,
            peerId: getPeerId(),
        }));
    }

    // Destroy all peer connections
    for (const [id, peer] of peerConnections) {
        peer.destroy();
        stopSpeakingDetection(id);
    }
    peerConnections.clear();

    // Clean up audio elements
    for (const [id, audio] of remoteAudioElements) {
        audio.srcObject = null;
    }
    remoteAudioElements.clear();

    // Stop local speaking detection
    stopSpeakingDetection(getPeerId());

    // Stop local stream
    if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
        localStream = null;
    }

    // Stop local video stream
    if (localVideoStream) {
        localVideoStream.getTracks().forEach((t) => t.stop());
        localVideoStream = null;
    }
    _isCameraOn = false;

    currentChannelKey = null;
    notifyPeersChanged();
}

/**
 * Toggle mute
 */
export function toggleMute() {
    _isMuted = !_isMuted;
    if (localStream) {
        localStream.getAudioTracks().forEach((t) => (t.enabled = !_isMuted));
    }
    if (_onSelfMuteChanged) _onSelfMuteChanged({ muted: _isMuted, deafened: _isDeafened });
    return _isMuted;
}

/**
 * Toggle deafen
 */
export function toggleDeafen() {
    _isDeafened = !_isDeafened;
    // Mute all remote audio
    for (const [id, audio] of remoteAudioElements) {
        audio.muted = _isDeafened;
    }
    // Also mute self when deafened
    if (_isDeafened && !_isMuted) {
        _isMuted = true;
        if (localStream) {
            localStream.getAudioTracks().forEach((t) => (t.enabled = false));
        }
    }
    if (_onSelfMuteChanged) _onSelfMuteChanged({ muted: _isMuted, deafened: _isDeafened });
    return _isDeafened;
}

/**
 * Get currently connected peers
 */
export function getConnectedPeers() {
    return Array.from(peerConnections.keys());
}

/**
 * Toggle camera on/off.
 * When turned on, acquires video and adds the track to all existing peer connections.
 * When turned off, removes video tracks and stops the camera.
 */
export async function toggleCamera() {
    if (!currentChannelKey) return false;

    if (_isCameraOn) {
        // Turn camera OFF
        console.log('[Voice] Turning camera OFF');
        if (localVideoStream) {
            localVideoStream.getTracks().forEach((t) => t.stop());
            localVideoStream = null;
        }

        // Remove video track from all peers
        for (const [peerId, peer] of peerConnections) {
            try {
                // simple-peer doesn't have a clean removeTrack, so we rebuild
                // Instead we'll signal peers that video stopped
            } catch (e) { /* ignore */ }
        }

        _isCameraOn = false;
        // Notify self video off
        if (_onVideoStream) _onVideoStream(getPeerId(), null);
        return false;
    } else {
        // Turn camera ON
        console.log('[Voice] Turning camera ON');
        try {
            localVideoStream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } },
                audio: false,
            });
            console.log('[Voice] Camera acquired');

            // Add video track to all existing peer connections
            const videoTrack = localVideoStream.getVideoTracks()[0];

            for (const [peerId, peer] of peerConnections) {
                try {
                    peer.addTrack(videoTrack, localVideoStream);
                    console.log(`[Voice] Added video track to peer ${peerId}`);
                } catch (e) {
                    console.warn(`[Voice] Could not add video track to peer ${peerId}:`, e);
                }
            }

            _isCameraOn = true;
            // Notify self video on
            if (_onVideoStream) _onVideoStream(getPeerId(), localVideoStream);
            return true;
        } catch (err) {
            console.error('[Voice] Cannot access camera:', err);
            _isCameraOn = false;
            return false;
        }
    }
}

/**
 * Get camera state
 */
export function isCameraOn() {
    return _isCameraOn;
}

/**
 * Get current channel key
 */
export function getCurrentChannel() {
    return currentChannelKey;
}

/**
 * Check if in a voice channel
 */
export function isInVoice() {
    return currentChannelKey !== null;
}

/**
 * Get mute state
 */
export function getMuteState() {
    return { muted: _isMuted, deafened: _isDeafened };
}

/**
 * Register callback for peer changes
 */
export function onPeersChanged(cb) {
    _onPeersChanged = cb;
}

/**
 * Register callback for mute state changes
 */
export function onMuteStateChanged(cb) {
    _onSelfMuteChanged = cb;
}

/**
 * Register callback for speaking state changes
 */
export function onSpeakingChanged(cb) {
    _onSpeakingChanged = cb;
}

/**
 * Register callback for video stream changes
 * cb(peerId, stream|null)
 */
export function onVideoStream(cb) {
    _onVideoStream = cb;
}

/**
 * Get current speaking state for a peer
 */
export function isSpeaking(peerId) {
    return _speakingState.get(peerId) || false;
}

/**
 * Watch who is in a specific voice channel via Gun.js presence.
 * Uses heartbeat-based presence: ignores users whose lastSeen > PRESENCE_STALE_MS.
 * Calls callback whenever the member list changes.
 */
export function watchVoiceMembers(serverId, channelId, callback) {
    const channelKey = `${serverId}/${channelId}`;
    const members = {};

    // Periodically clean stale members
    const cleanStale = () => {
        const now = Date.now();
        let changed = false;
        for (const [pid, m] of Object.entries(members)) {
            if (now - (m.lastSeen || m.joinedAt) > PRESENCE_STALE_MS) {
                delete members[pid];
                changed = true;
            }
        }
        if (changed) callback(Object.values(members));
    };

    const staleTimer = setInterval(cleanStale, HEARTBEAT_MS);

    gun.get('voicePresence').get(channelKey).map().on((data, peerId) => {
        if (data && data.nickname && data.lastSeen) {
            const now = Date.now();
            // Only show if lastSeen is recent
            if (now - data.lastSeen < PRESENCE_STALE_MS) {
                members[peerId] = {
                    peerId: data.peerId || peerId,
                    nickname: data.nickname,
                    avatar: data.avatar || '',
                    joinedAt: data.joinedAt,
                    lastSeen: data.lastSeen,
                };
            } else {
                delete members[peerId];
            }
        } else {
            // User left (data is null)
            delete members[peerId];
        }
        callback(Object.values(members));
    });

    // Return cleanup function
    return () => clearInterval(staleTimer);
}
