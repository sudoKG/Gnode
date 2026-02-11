/**
 * Messaging layer — send & receive messages in channels via Gun.js
 */
import gun from './gun.js';
import { getPeerId, getNickname, getAvatar } from './identity.js';

/**
 * Send a text message to a channel
 */
export function sendMessage(serverId, channelId, text, image = null) {
    const messageId = Date.now().toString(36) + Math.random().toString(36).substring(2, 8);

    const payload = {
        text,
        author: getNickname(),
        authorId: getPeerId(),
        authorAvatar: getAvatar() || '',
        timestamp: Date.now(),
    };

    if (image) {
        payload.image = image;
    }

    gun.get('messages').get(serverId).get(channelId).get(messageId).put(payload);
}

/**
 * Subscribe to messages in a channel.
 * Calls callback(messages[]) on each update.
 * Returns an unsubscribe function.
 */
export function onMessages(serverId, channelId, callback) {
    const messages = new Map();
    let active = true;

    const handler = gun.get('messages').get(serverId).get(channelId).map().on((data, id) => {
        if (!active) return;
        if (data && (data.text || data.image)) {
            messages.set(id, {
                id,
                text: data.text || '',
                image: data.image || null,
                author: data.author || 'Anonymous',
                authorId: data.authorId || '',
                authorAvatar: data.authorAvatar || '',
                timestamp: data.timestamp || 0,
            });

            // Sort by timestamp and return
            const sorted = Array.from(messages.values()).sort(
                (a, b) => a.timestamp - b.timestamp
            );
            callback(sorted);
        }
    });

    return () => {
        active = false;
        // Gun doesn't have a clean .off() for map().on(), so we just flag inactive
    };
}
