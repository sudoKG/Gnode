/**
 * Encrypted Direct Messages (DMs)
 * 
 * Uses Gun.js SEA (Security, Encryption, Authorization) for end-to-end encryption.
 * - Chat ID: Sorted public keys [pubA, pubB]
 * - Storage: 'dms' -> chatID -> timestamp -> encryptedMessage
 * - Discovery: 'dm_notifications' -> recipientPub -> { sender, ... }
 */
import gun from './gun.js';
import { getPeerId, getUserNode } from './identity.js';

// Cache for shared secrets to avoid re-calculating (expensive SCrypt)
const _secretCache = new Map();

/**
 * Get the shared secret between me and another peer.
 * Uses Gun.SEA.secret(epub, myPair).
 */
async function getSharedSecret(peerPub) {
    if (_secretCache.has(peerPub)) return _secretCache.get(peerPub);

    const user = getUserNode();
    if (!user || !user.is) return null;

    // We need the other user's 'epub' (encryption public key).
    // In Gun, usually user.is.epub is available if they are authenticated.
    // If we only have their 'pub' (signing key), we might need to fetch their epub from their user graph.
    // For simplicity in standard Gun auth, 'pub' is often used for both or epub is stored at 'epub'.

    // Let's try to fetch their epub first
    const peerEpub = await new Promise((resolve) => {
        gun.user(peerPub).get('epub').once((data) => {
            resolve(data);
        });
    });

    // Fallback: If no separate epub, some apps use the pub key (less secure but common in simple gun demos).
    // However, SEA.secret usually wants the 'epub'.
    // If peerEpub is missing, we can try to use their pub, but it might fail if they don't have a corresponding pair.
    // Standard Gun.user() creation generates both.

    const secret = await Gun.SEA.secret(peerEpub || peerPub, user._.sea);
    if (secret) {
        _secretCache.set(peerPub, secret);
    }
    return secret;
}

/**
 * Get the deterministic chat ID for two peers.
 */
function getChatId(peerPub) {
    const myPub = getPeerId();
    // Sort to ensure both parties use the same ID
    return [myPub, peerPub].sort().join('_');
}

/**
 * Send an encrypted DM.
 */
export async function sendDirectMessage(recipientPub, text, image) {
    const user = getUserNode();
    if (!user || !user.is) throw new Error('Not logged in');

    const secret = await getSharedSecret(recipientPub);
    if (!secret) throw new Error('Could not establish shared secret (peer keys missing?)');

    const msgContent = JSON.stringify({ text, image: image || null });
    const encrypted = await Gun.SEA.encrypt(msgContent, secret);
    const chatId = getChatId(recipientPub);
    const messageId = Date.now().toString(36) + Math.random().toString(36).substr(2);
    const timestamp = Date.now();

    const payload = {
        msg: encrypted,
        sender: getPeerId(),
        ts: timestamp
    };

    // 1. Store the message in the shared DMs graph
    gun.get('dms').get(chatId).get(messageId).put(payload);

    // 2. Notify the recipient so they know to check this chat
    notifyRecipient(recipientPub);

    // 3. Ensure it's in my own DM list too
    addToMyDMs(recipientPub);
}

/**
 * Notify recipient of a new message/chat interaction.
 */
function notifyRecipient(recipientPub) {
    const myPub = getPeerId();
    gun.get('dm_notifications').get(recipientPub).get(myPub).put({
        sender: myPub,
        lastInteraction: Date.now()
    });
}

/**
 * Add a peer to my list of open DMs.
 */
function addToMyDMs(peerPub) {
    const user = getUserNode();
    if (!user) return;

    user.get('myDMs').get(peerPub).put({
        pub: peerPub,
        lastInteraction: Date.now(),
        open: true
    });
}

/**
 * Get list of open DMs for the current user.
 */
export async function getOpenDMs() {
    const user = getUserNode();
    if (!user) return [];

    return new Promise((resolve) => {
        const dms = [];
        let timer = null;

        user.get('myDMs').map().once(async (data, pub) => {
            if (data && data.open) {
                // Fetch basic storage profile for nickname/avatar
                const profile = await getUserProfile(pub);
                dms.push({
                    pub,
                    nickname: profile.nickname || 'Unknown',
                    avatar: profile.avatar || '',
                    lastInteraction: data.lastInteraction || 0
                });
            }

            clearTimeout(timer);
            timer = setTimeout(() => {
                resolve(dms.sort((a, b) => b.lastInteraction - a.lastInteraction));
            }, 300);
        });

        setTimeout(() => resolve(dms), 2000);
    });
}

// Helper to get minimal profile
function getUserProfile(pub) {
    return new Promise(resolve => {
        let resolved = false;
        setTimeout(() => { if (!resolved) resolve({}); }, 2000);

        gun.user(pub).get('profile').once(data => {
            resolved = true;
            resolve(data || {});
        });
    });
}

/**
 * Subscribe to messages in a specific DM thread.
 */
export async function onDMMessages(peerPub, callback) {
    const chatId = getChatId(peerPub);
    const secret = await getSharedSecret(peerPub);

    if (!secret) {
        console.error('[DMs] No secret established for', peerPub);
        return () => { };
    }

    let active = true;

    gun.get('dms').get(chatId).map().on(async (data, id) => {
        if (!active) return;
        if (!data || !data.msg) return;

        // Decrypt
        try {
            const decrypted = await Gun.SEA.decrypt(data.msg, secret);
            if (decrypted) {
                console.log('[DMs] Decrypted raw:', typeof decrypted, decrypted);

                // Parse payload
                // Gun.SEA.decrypt might return the object directly if it acted on a JSON string internally?
                // Or if we need to parse it. 

                let text = '';
                let image = null;

                if (typeof decrypted === 'object' && decrypted !== null) {
                    // It's already an object
                    text = decrypted.text || '';
                    image = decrypted.image || null;
                } else if (typeof decrypted === 'string') {
                    // It's a string, try to parse as JSON
                    try {
                        if (decrypted.startsWith('{') && decrypted.endsWith('}')) {
                            const parsed = JSON.parse(decrypted);
                            text = parsed.text || '';
                            image = parsed.image || null;
                        } else {
                            text = decrypted;
                        }
                    } catch (e) {
                        text = decrypted;
                    }
                }

                // Fetch sender profile
                const profile = await getUserProfile(data.sender);
                if (!active) return; // specific check after async

                callback({
                    id,
                    text: text,
                    image: image,
                    sender: data.sender,
                    author: profile.nickname || 'Unknown',
                    authorAvatar: profile.avatar || '',
                    timestamp: data.ts
                });
            }
        } catch (err) {
            console.warn('[DMs] Failed to decrypt message:', id, err);
        }
    });

    return () => { active = false; };
}

/**
 * Global listener for incoming DMs (to show notifications/badges).
 * Listens to 'dm_notifications/myPub'.
 */
export function subscribeToDMNotifications(onNewDM) {
    const myPub = getPeerId();
    if (!myPub) return;

    gun.get('dm_notifications').get(myPub).map().on((data, senderPub) => {
        if (data && data.sender) {
            // Auto-add to my DMs list if not already there?
            // Or just notify UI
            onNewDM(senderPub);

            // Auto-add to my persistent list so it shows up
            addToMyDMs(senderPub);
        }
    });
}
