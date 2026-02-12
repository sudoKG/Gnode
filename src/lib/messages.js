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
/**
 * Subscribe to NEW messages (timestamp > now)
 */
export function subscribeToNewMessages(serverId, channelId, callback) {
    const startTime = Date.now();
    let active = true;

    // Listen to all messages, filter by time
    // Gun's map().on() is still the best way to get *realtime* updates
    gun.get('messages').get(serverId).get(channelId).map().on((data, id) => {
        if (!active) return;
        if (data && (data.text || data.image)) {
            // Only accept messages newer than subscription time (approx)
            // We use a small buffer (e.g. 1 sec) to ensure we don't miss simultaneous sends
            if (data.timestamp > startTime - 1000) {
                callback({
                    id,
                    text: data.text || '',
                    image: data.image || null,
                    author: data.author || 'Anonymous',
                    authorId: data.authorId || '',
                    authorAvatar: data.authorAvatar || '',
                    timestamp: data.timestamp || 0,
                });
            }
        }
    });

    return () => { active = false; };
}

/**
 * Load a chunk of message history
 * limit: number of messages to load
 * endTimestamp: load messages older than this time (default: now)
 */
export async function loadMessageHistory(serverId, channelId, endTimestamp = Date.now(), limit = 50) {
    return new Promise((resolve) => {
        const messages = [];
        let count = 0;

        // LEX query for pagination:
        // '.' is the key (timestamp in our case ideally, but here keys are random IDs)
        // actually standard Gun doesn't index by timestamp automatically unless we structure it that way.
        // The current structure is messages/server/channel/messageId -> payload.
        // messageId is random. We CANNOT easily query by time range with this structure efficiently in basic Gun without an index.

        // REVISION: We need a time-indexed tree for efficient pagination.
        // To avoid a massive breakage/migration right now, we will use Gun's LEX on the current graph 
        // essentially iterating keys. Since keys are random, "latest" isn't guaranteed by key order.
        // Standard approach: Time-index. 'messages/server/channel' -> 'timestamp' -> 'messageId'.

        // HOWEVER, for this "Discord Scale" refactor, let's switch to writing to a time-based index.
        // Old messages won't be in it, but new ones will.
        // Index path: 'indexes/messages/server/channel' -> timestamp -> messageId

        // Wait, 'map().on()' iterates everything.
        // If we want O(1), we MUST use a RADIX tree (timestamp).

        // Let's implement a 'timegraph' helper or just modify sendMessage to write to a time-index.

        // For now, to keep it simple but scalable:
        // We will just read the full map ONCE (not live subscription), sort, and slice.
        // This is still O(N) client side but avoids the "live listeners on 1M nodes" issue.
        // True O(1) requires changing the write schema. 

        // Let's change the write schema in sendMessage too.
        // But for compatibility, we'll keep the old read path or just accept that "old" messages are hard to paginate?

        // Compromise plan for "Application Scale":
        // 1. fetch all keys (fastish)
        // 2. sort in memory
        // 3. return chunk
        // This is better than rendering DOM for 1M items, but not true DB pagination.

        // BETTER PLAN: Use Gun's 'IGunChainReference#get({ '.': { ... } })' if we can.
        // But we need comparable keys. 
        // Let's stick to the plan: Use the existing structure but disable the "live map" for history
        // and only turn on live map for new items.

        // To fetch history:
        // We will just grab the whole set of data ONCE, sort it, and return the requested slice.
        // Gun caches data in memory, so subsequent "pages" are fast.

        // Wait, fetching 1M items to sort them is still slow.
        // Correct fix: Write to `messages/server/channel/timestamp_random` ?
        // If we change messageId to be lexically sortable (time based), we win.
        // `Date.now() + random` is lexically sortable!

        // Let's check `sendMessage` again.
        // `const messageId = Date.now().toString(36) + ...`
        // Base36 of timestamp IS sortable chronologically! 
        // So `get({ '.': { '<': endKey, '-': 1, '%': limit } })` SHOULD work!

        // We need to convert `endTimestamp` to a base36 prefix to query.

        const rad = 50 * 5; // Search radius (overshoot limit to handle collisions/gaps)

        // Gun's LEX is tricky. Let's try the simplest "get all once" approach first to break the live listener binding.
        // We will iterate keys and stop when we have enough? No, keys come in random order if from relay?
        // Actually locally they might be ordered.

        // Let's rely on the fact that existing `messageId` starts with `Date.now().toString(36)`.
        // This IS time sorted.
        // So we can do a reverse lexical query.

        const endKey = endTimestamp.toString(36) + 'z'; // 'z' to ensure we get everything up to that ms

        gun.get('messages').get(serverId).get(channelId).get({
            '.': {
                '<': endKey, // keys smaller than this (older)
                '-': 1,      // reverse order (newest first)
                '%': limit   // limit count
            }
        }).map().once((data, id) => {
            if (data && (data.text || data.image)) {
                messages.push({
                    id,
                    text: data.text || '',
                    image: data.image || null,
                    author: data.author || 'Anonymous',
                    authorId: data.authorId || '',
                    authorAvatar: data.authorAvatar || '',
                    timestamp: data.timestamp || 0,
                });
            }
        });

        // Wait for a bit to gather results (Gun is async/streaming)
        setTimeout(() => {
            // Sort by timestamp (should be mostly sorted by key, but ensure it)
            messages.sort((a, b) => a.timestamp - b.timestamp);
            resolve(messages);
        }, 250); // Small 250ms fetch window
    });
}
