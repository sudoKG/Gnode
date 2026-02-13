/**
 * Voice chat — WebRTC mesh via simple-peer + Gun.js signaling.
 * Each peer in a voice channel connects directly to every other peer.
 * simple-peer is loaded dynamically.
 * 
 * Signaling is now fully decentralized via Gun.js:
 * - Presence: 'voicePresence/channelKey/peerId'
 * - Signals: 'voiceSignals/targetPeerId/uniqueSignalId' -> { sender, signal, ts }
 */
import { getPeerId, getNickname, getAvatar } from './identity.js';
import gun from './gun.js';

let SimplePeer = null;
let currentChannelKey = null;
let localStream = null;
let localVideoStream = null;
let currentAudioDeviceId = null;
let currentOutputDeviceId = null;
let _isCameraOn = false;
const peerConnections = new Map(); // peerId -> SimplePeer instance
const remoteAudioElements = new Map(); // peerId -> HTMLAudioElement

// Callbacks
let _onPeersChanged = null;
let _onSelfMuteChanged = null;
let _onSpeakingChanged = null;
let _onVideoStream = null;
let _isMuted = false;
let _isDeafened = false;

// Speaking detection
let _audioContext = null;
const _speakingState = new Map();
const _analysers = new Map();
const SPEAKING_THRESHOLD = 50;

// Heartbeat & subscriptions
let _heartbeatInterval = null;
const HEARTBEAT_MS = 6000;
const PRESENCE_STALE_MS = 20000;
let _presenceUnsub = null;
let _signalUnsub = null;

// Signaling state
const processedSignals = new Set();
let joinTime = 0;

// Clean up on unload
if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
        cleanupPresence();
    });
}

/**
 * Remove our presence from Gun
 */
function cleanupPresence() {
    if (currentChannelKey) {
        const pid = getPeerId();
        if (pid) {
            gun.get('voicePresence').get(currentChannelKey).get(pid).put(null);
        }
    }
    if (_heartbeatInterval) {
        clearInterval(_heartbeatInterval);
        _heartbeatInterval = null;
    }
}

export function cleanupVoiceOnLogout() {
    cleanupPresence();
    leaveVoiceChannel();
}

/**
 * Join a voice channel
 */
export async function joinVoiceChannel(serverId, channelId, onStatus) {
    if (onStatus) onStatus('Loading required libraries...');
    const SP = await loadSimplePeer();
    if (!SP) throw new Error('Failed to load WebRTC library (simple-peer)');

    if (currentChannelKey) {
        leaveVoiceChannel();
    }

    currentChannelKey = `${serverId}/${channelId}`;
    joinTime = Date.now();
    processedSignals.clear();

    console.log(`[Voice] Joining voice channel: ${currentChannelKey}`);

    // Get microphone
    if (onStatus) onStatus('Requesting microphone access...');
    try {
        const constraints = {
            audio: currentAudioDeviceId ? { deviceId: { exact: currentAudioDeviceId } } : true,
            video: false
        };
        localStream = await navigator.mediaDevices.getUserMedia(constraints);
        if (onStatus) onStatus('Microphone access granted');
    } catch (err) {
        console.error('[Voice] Cannot access microphone:', err);
        localStream = null;
        throw new Error('Microphone access denied or unavailable');
    }

    // Check if we were cancelled/timed out while waiting for mic or modules
    if (currentChannelKey !== `${serverId}/${channelId}`) {
        console.warn('[Voice] Join cancelled or timed out');
        if (localStream) localStream.getTracks().forEach(t => t.stop());
        return;
    }

    if (_isMuted && localStream) {
        localStream.getAudioTracks().forEach((t) => (t.enabled = false));
    }

    // 1. Start listening for incoming signals (mailbox)
    subscribeToSignals();

    // 2. Start heartbeat (announce presence)
    startHeartbeat();

    // 3. Watch for other peers in the channel
    subscribeToPresence();

    // 4. Start local speaking detection
    if (localStream) {
        startSpeakingDetection(getPeerId(), localStream);
    }

    notifyPeersChanged();
}

/**
 * Subscribe to presence changes in the current channel
 */
function subscribeToPresence() {
    if (_presenceUnsub && typeof _presenceUnsub === 'function') _presenceUnsub();

    const myPid = getPeerId();

    gun.get('voicePresence').get(currentChannelKey).map().on((data, remotePid) => {
        // self or invalid
        if (remotePid === myPid || !data || !data.lastSeen) return;

        // Check staleness
        if (Date.now() - data.lastSeen > PRESENCE_STALE_MS) return;

        // If we are already connected or connecting, skip
        if (peerConnections.has(remotePid)) return;

        // Deterministic initiation
        // We need a stable comparison. IDs are UUIDs or random strings.
        if (myPid > remotePid) {
            console.log(`[Voice] Creating initiator peer for ${remotePid}`);
            createPeerConnection(remotePid, true);
        } else {
            // We wait for them to initiate.
            // Pre-creating non-initiator peer is optional but can speed up setup.
            // We'll create it when we get the offer (lazy creation).
        }
    });
}

/**
 * Subscribe to incoming signals for me
 */
function subscribeToSignals() {
    const myPid = getPeerId();
    gun.get('voiceSignals').get(myPid).map().on((data, key) => {
        if (!data || !currentChannelKey) return;

        // Ignore processed signals
        if (processedSignals.has(key)) return;
        processedSignals.add(key);

        // Ignore signals older than our join time (plus buffer for clock skew)
        // Relaxing constraint: JoinTime - 2 minutes
        if (data.ts < joinTime - 120000) {
            console.warn(`[Voice] Ignored stale signal from ${senderPid} (diff: ${data.ts - joinTime}ms)`);
            return;
        }

        // Handle null (deleted signal)
        if (!data.signal) return;

        const senderPid = data.sender;
        let signal = data.signal;

        try {
            if (typeof signal === 'string') signal = JSON.parse(signal);
        } catch (e) { console.warn(e); return; }

        console.log(`[Voice] Received signal from ${senderPid}: ${signal.type || 'candidate'}`);

        const peer = peerConnections.get(senderPid);

        if (peer) {
            try {
                peer.signal(signal);
            } catch (e) { console.warn(`[Voice] Error signaling peer ${senderPid}:`, e); }
        } else {
            // No peer yet. 
            // Only create if we receive an OFFER (start of handshake)
            if (signal.type === 'offer') {
                console.log(`[Voice] Got offer from ${senderPid}, creating answerer`);
                const newPeer = createPeerConnection(senderPid, false);
                try {
                    newPeer.signal(signal);
                } catch (e) { console.warn(e); }
            } else {
                console.warn(`[Voice] Got non-offer signal from unknown peer ${senderPid}`);
            }
        }

        // Cleanup processed signal to keep graph clean? 
        // gun.get('voiceSignals').get(myPid).get(key).put(null);
        // Maybe later to avoid thrashing.
    });
}

/**
 * Create WebRTC Connection
 */
function createPeerConnection(remotePeerId, initiator) {
    if (!SimplePeer) return null;
    if (peerConnections.has(remotePeerId)) {
        return peerConnections.get(remotePeerId);
    }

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

    peer.on('signal', (signal) => {
        // Send signal via Gun with unique ID
        const signalId = `${getPeerId()}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        console.log(`[Voice] Sending signal to ${remotePeerId}: ${signal.type || 'candidate'}`);

        gun.get('voiceSignals')
            .get(remotePeerId)
            .get(signalId)
            .put({
                sender: getPeerId(),
                signal: JSON.stringify(signal),
                ts: Date.now()
            });
    });

    peer.on('connect', () => {
        console.log(`[Voice] Connected to ${remotePeerId}`);
        notifyPeersChanged();
    });

    peer.on('stream', (remoteStream) => {
        handleRemoteStream(remotePeerId, remoteStream);
    });

    peer.on('close', () => {
        removePeer(remotePeerId);
    });

    peer.on('error', (err) => {
        console.warn(`[Voice] Peer error ${remotePeerId}:`, err);
        removePeer(remotePeerId);
    });

    peerConnections.set(remotePeerId, peer);
    return peer;
}

function handleRemoteStream(id, stream) {
    console.log(`[Voice] Stream from ${id}`);
    if (stream.getAudioTracks().length > 0) {
        audio = new Audio();
        audio.autoplay = true;
        if (currentOutputDeviceId && typeof audio.setSinkId === 'function') {
            audio.setSinkId(currentOutputDeviceId).catch(err => console.warn('Failed to set sinkId:', err));
        }
        remoteAudioElements.set(id, audio);
    }
    audio.srcObject = stream;
    audio.muted = _isDeafened;
    audio.play().catch(e => console.warn(e));
    startSpeakingDetection(id, stream);

    if (stream.getVideoTracks().length > 0) {
        if (_onVideoStream) _onVideoStream(id, stream);
    }
}

/**
 * Cleanup specific peer
 */
function removePeer(id) {
    const peer = peerConnections.get(id);
    if (peer) {
        peer.destroy();
        peerConnections.delete(id);
    }
    const audio = remoteAudioElements.get(id);
    if (audio) {
        audio.srcObject = null;
        remoteAudioElements.delete(id);
    }
    stopSpeakingDetection(id);
    if (_onVideoStream) _onVideoStream(id, null);
    notifyPeersChanged();
}

/**
 * Public functions (restored)
 */
export function leaveVoiceChannel() {
    if (!currentChannelKey) return;
    cleanupPresence();

    for (const [id, peer] of peerConnections) {
        peer.destroy();
        stopSpeakingDetection(id);
    }
    peerConnections.clear();
    remoteAudioElements.clear();
    processedSignals.clear();

    // Stop local
    if (localStream) {
        localStream.getTracks().forEach(t => t.stop());
        localStream = null;
    }
    if (localVideoStream) {
        localVideoStream.getTracks().forEach(t => t.stop());
        localVideoStream = null;
    }
    _isCameraOn = false;
    currentChannelKey = null;
    notifyPeersChanged();
}

export function toggleMute() {
    _isMuted = !_isMuted;
    if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = !_isMuted);
    writePresence(); // Broadcast state
    if (_onSelfMuteChanged) _onSelfMuteChanged({ muted: _isMuted, deafened: _isDeafened });
    return _isMuted;
}

export function toggleDeafen() {
    _isDeafened = !_isDeafened;
    for (const audio of remoteAudioElements.values()) audio.muted = _isDeafened;
    if (_isDeafened && !_isMuted) {
        _isMuted = true;
        if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = false);
    }
    writePresence(); // Broadcast state
    if (_onSelfMuteChanged) _onSelfMuteChanged({ muted: _isMuted, deafened: _isDeafened });
    return _isDeafened;
}

export async function toggleCamera() {
    if (!currentChannelKey) return false;
    if (_isCameraOn) {
        if (localVideoStream) {
            localVideoStream.getTracks().forEach(t => t.stop());
            localVideoStream = null;
        }
        _isCameraOn = false;
        // Simple-peer renegotiation is tricky. We'll just rely on muting/stopping tracks.
        // Or if we want to remove track, we assume the peer handles "ended" track.
        if (_onVideoStream) _onVideoStream(getPeerId(), null);
        return false;
    } else {
        try {
            localVideoStream = await navigator.mediaDevices.getUserMedia({
                video: { width: 320, height: 240, frameRate: 15 },
                audio: false
            });
            const track = localVideoStream.getVideoTracks()[0];
            for (const peer of peerConnections.values()) {
                peer.addTrack(track, localVideoStream);
            }
            _isCameraOn = true;
            if (_onVideoStream) _onVideoStream(getPeerId(), localVideoStream);
            return true;
        } catch (e) {
            console.error(e);
            return false;
        }
    }
}

/**
 * Get list of audio devices
 */
export async function getAudioDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        return { inputs: [], outputs: [] };
    }
    // Ensure we have permission to get labels
    try {
        if (!localStream) {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(t => t.stop());
        }
    } catch (e) { console.warn('Could not get permission for device labels', e); }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter(d => d.kind === 'audioinput');
    const outputs = devices.filter(d => d.kind === 'audiooutput');
    return { inputs, outputs };
}

/**
 * Switch microphone input device
 */
export async function setAudioInputDevice(deviceId) {
    if (currentAudioDeviceId === deviceId) return;
    currentAudioDeviceId = deviceId;

    if (!currentChannelKey) return; // Will apply on next join

    // If currently connected, replace track
    if (localStream) {
        try {
            const newStream = await navigator.mediaDevices.getUserMedia({
                audio: { deviceId: { exact: deviceId } },
                video: false
            });
            const newTrack = newStream.getAudioTracks()[0];

            // Replace in all peer connections
            const oldTrack = localStream.getAudioTracks()[0];
            if (oldTrack) oldTrack.stop();

            localStream.removeTrack(oldTrack);
            localStream.addTrack(newTrack);

            // Respect mute state
            newTrack.enabled = !_isMuted;

            for (const peer of peerConnections.values()) {
                peer.replaceTrack(oldTrack, newTrack, localStream);
            }

            // Restart speaking detection
            stopSpeakingDetection(getPeerId());
            startSpeakingDetection(getPeerId(), localStream);

        } catch (err) {
            console.error('Failed to switch input device:', err);
            throw err;
        }
    }
}

/**
 * Switch speaker output device
 */
export async function setAudioOutputDevice(deviceId) {
    currentOutputDeviceId = deviceId;
    if (typeof HTMLMediaElement.prototype.setSinkId !== 'function') {
        console.warn('setSinkId not supported');
        return;
    }

    for (const audio of remoteAudioElements.values()) {
        try {
            await audio.setSinkId(deviceId);
        } catch (e) {
            console.warn('Error setting sinkId:', e);
        }
    }
}

// Helpers
function startHeartbeat() {
    if (_heartbeatInterval) clearInterval(_heartbeatInterval);
    writePresence();
    _heartbeatInterval = setInterval(writePresence, HEARTBEAT_MS);
}

function writePresence() {
    if (!currentChannelKey) return;
    const pid = getPeerId();
    gun.get('voicePresence').get(currentChannelKey).get(pid).put({
        nickname: getNickname(),
        avatar: getAvatar() || '',
        peerId: pid,
        joinedAt: Date.now(),
        lastSeen: Date.now(),
        muted: _isMuted,
        deafened: _isDeafened
    });
}

function startSpeakingDetection(id, stream) {
    if (!stream.getAudioTracks().length) return;
    try {
        if (!_audioContext) _audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const src = _audioContext.createMediaStreamSource(stream);
        const analyser = _audioContext.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const interval = setInterval(() => {
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            const speaking = avg > SPEAKING_THRESHOLD;
            if (speaking !== _speakingState.get(id)) {
                _speakingState.set(id, speaking);
                if (_onSpeakingChanged) _onSpeakingChanged(id, speaking);
            }
        }, 100);
        _analysers.set(id, { src, analyser, interval });
    } catch (e) { console.warn(e); }
}

function stopSpeakingDetection(id) {
    const a = _analysers.get(id);
    if (a) {
        clearInterval(a.interval);
        a.src.disconnect();
        _analysers.delete(id);
    }
    _speakingState.delete(id);
    if (_onSpeakingChanged) _onSpeakingChanged(id, false);
}

async function loadSimplePeer() {
    if (SimplePeer) return SimplePeer;
    try {
        const m = await import('simple-peer');
        SimplePeer = m.default || m;
        return SimplePeer;
    } catch (e) { return null; }
}

export function isCameraOn() { return _isCameraOn; }
export function getCurrentChannel() { return currentChannelKey; }
export function isInVoice() { return !!currentChannelKey; }
export function getMuteState() { return { muted: _isMuted, deafened: _isDeafened }; }
export function onPeersChanged(cb) { _onPeersChanged = cb; }
export function onMuteStateChanged(cb) { _onSelfMuteChanged = cb; }
export function onSpeakingChanged(cb) { _onSpeakingChanged = cb; }
export function onVideoStream(cb) { _onVideoStream = cb; }
export function getConnectedPeers() { return Array.from(peerConnections.keys()); }
export function isSpeaking(id) { return _speakingState.get(id) || false; }
export function watchVoiceMembers(serverId, channelId, callback) {
    const k = `${serverId}/${channelId}`;
    const members = {};
    const timer = setInterval(() => {
        const now = Date.now();
        let ch = false;

        // Force local user into list if in this channel (fixes local echo delay)
        if (currentChannelKey === k) {
            const pid = getPeerId();
            if (!members[pid]) {
                members[pid] = {
                    nickname: getNickname(),
                    avatar: getAvatar() || '',
                    peerId: pid,
                    joinedAt: joinTime || now,
                    lastSeen: now,
                    muted: _isMuted,
                    deafened: _isDeafened
                };
                ch = true;
            } else {
                // Refresh local timestamp to prevent self-expiration if Gun lags
                members[pid].lastSeen = now;
                members[pid].muted = _isMuted;
                members[pid].deafened = _isDeafened;
            }
        } else {
            // If I am NOT in this channel, but I am in the list 'as myself', remove me immediately.
            const pid = getPeerId();
            if (members[pid] && members[pid].peerId === pid) {
                delete members[pid];
                ch = true;
            }
        }

        for (const [id, m] of Object.entries(members)) {
            if (now - (m.lastSeen || 0) > PRESENCE_STALE_MS) {
                delete members[id];
                ch = true;
            }
        }
        if (ch) callback(Object.values(members));
    }, 1000);

    gun.get('voicePresence').get(k).map().on((d, id) => {
        if (!d || !d.lastSeen || Date.now() - d.lastSeen > PRESENCE_STALE_MS) {
            delete members[id];
        } else {
            members[id] = d;
        }
        callback(Object.values(members));
    });
    return () => clearInterval(timer);
}

function notifyPeersChanged() {
    if (_onPeersChanged) _onPeersChanged(getConnectedPeers());
}
