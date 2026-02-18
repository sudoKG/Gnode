/**
 * Server & Channel management via Gun.js
 * Server list is now stored in the user's Gun graph for persistence across sessions.
 */
import gun from './gun.js';
import { getPeerId, getNickname, getAvatar, getUserNode } from './identity.js';

/**
 * Generate a short unique ID
 */
function uid() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

/**
 * Generate an invite code
 */
function generateInviteCode() {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
}

/**
 * Create a new server with a default "general" text and voice channel.
 * Returns { serverId, inviteCode }
 */
export function createServer(name) {
    const serverId = uid();
    const inviteCode = generateInviteCode();
    const peerId = getPeerId();
    const nickname = getNickname();

    const serverData = {
        name,
        ownerId: peerId,
        inviteCode,
        createdAt: Date.now(),
    };

    // Write server metadata
    const serverNode = gun.get('servers').get(serverId);
    serverNode.put(serverData);

    // Create default channels
    const generalId = uid();
    const voiceId = uid();

    serverNode.get('channels').get(generalId).put({
        name: 'general',
        type: 'text',
        createdAt: Date.now(),
    });

    serverNode.get('channels').get(voiceId).put({
        name: 'General Voice',
        type: 'voice',
        createdAt: Date.now(),
    });

    // Create default "Admin" role
    const adminRoleId = uid();
    const adminRole = {
        name: 'Admin',
        color: '#5865F2',
        level: 'admin',
        priority: 100,
        createdAt: Date.now()
    };
    serverNode.get('roles').get(adminRoleId).put(adminRole);

    // Add self as member with Admin role
    serverNode.get('members').get(peerId).put({
        nickname,
        avatar: getAvatar() || '',
        joinedAt: Date.now(),
        roles: { [adminRoleId]: true }
    });

    // Track in user's Gun graph (persistent across sessions)
    addToMyServers(serverId);

    // Also store invite code -> serverId mapping for lookups
    gun.get('invites').get(inviteCode).put({ serverId });

    return { serverId, inviteCode };
}

/**
 * Update server details (name, icon)
 */
export function updateServer(serverId, { name, icon }) {
    const serverNode = gun.get('servers').get(serverId);
    if (name) serverNode.get('name').put(name);
    if (icon !== undefined) serverNode.get('icon').put(icon);
}

import { addPeer } from './gun.js';

/**
 * Join a server by invite code.
 * Supports "CODE" or "CODE@URL" format.
 * If URL is present, it auto-connects to that peer first.
 */
export function joinServer(inviteCode) {
    return new Promise(async (resolve) => {
        let code = inviteCode.trim();
        let peerUrl = null;

        // Parse CODE@URL
        if (code.includes('@')) {
            const parts = code.split('@');
            code = parts[0];
            peerUrl = parts[1];

            if (peerUrl && peerUrl.startsWith('http')) {
                console.log('[joinServer] Found peer URL in invite:', peerUrl);
                addPeer(peerUrl);
                // Wait a moment for connection? addPeer doesn't return a promise but logic is async.
                // gun.opt happens immediately.
            }
        }

        code = code.toUpperCase();
        let resolved = false;

        // Set a timeout — if data doesn't arrive in 6 seconds, fail
        const timeout = setTimeout(() => {
            if (!resolved) {
                resolved = true;
                resolve(null);
            }
        }, 6000);

        // Use .on() instead of .once() to wait for data to replicate
        gun.get('invites').get(code).on((data) => {
            if (resolved) return;
            if (!data || !data.serverId) return; // keep waiting

            resolved = true;
            clearTimeout(timeout);

            const serverId = data.serverId;
            const peerId = getPeerId();
            const nickname = getNickname();

            // Add self as member
            gun.get('servers').get(serverId).get('members').get(peerId).put({
                nickname,
                avatar: getAvatar() || '',
                joinedAt: Date.now(),
            });

            // Track in user's Gun graph (persistent)
            addToMyServers(serverId);

            // Get server name — also use .on() with timeout
            let nameResolved = false;
            const nameTimeout = setTimeout(() => {
                if (!nameResolved) {
                    nameResolved = true;
                    resolve({ serverId, serverName: 'Server' });
                }
            }, 4000);

            gun.get('servers').get(serverId).on((serverData) => {
                if (nameResolved) return;
                if (!serverData || !serverData.name) return;
                nameResolved = true;
                clearTimeout(nameTimeout);
                resolve({
                    serverId,
                    serverName: serverData.name || 'Server',
                });
            });
        });
    });
}

/**
 * Delete a server (or leave it if not owner, though strictly for this feature we act as delete)
 */
export async function deleteServer(serverId) {
    console.log('[deleteServer] (Retry 4) Deleting:', serverId);
    const peerId = getPeerId();
    const server = await getServer(serverId);

    // Remove from my list (Gun) - Use joined: false instead of null
    const userNode = getUserNode();
    if (userNode && userNode.is) {
        // Wait for Ack
        await new Promise(resolve => {
            userNode.get('myServers').get(serverId).put({ joined: false, leftAt: Date.now() }, (ack) => {
                console.log('[deleteServer] Gun put(joined:false) ack:', ack);
                resolve();
            });
        });
    }

    // Remove from my list (Local)
    removeFromLocalServers(serverId);

    // If owner, we should ideally wipe it, but for decentralized systems, 
    // strictly deleting data is hard. We'll just nullify the metadata locals know about.
    if (server && server.ownerId === peerId) {
        gun.get('servers').get(serverId).put(null);
        // Also remove invite code if we knew it? Hard to query back without index.
        if (server.inviteCode) {
            gun.get('invites').get(server.inviteCode).put(null);
        }
    } else {
        // If just an admin (not owner), we just remove ourselves? 
        // The requirement is "Admins only". If an Admin deletes a server, does it delete for everyone?
        // In a true P2P system, "deleting" usually means checking a "deleted" flag.
        // For this simplified scope, we'll act as if the admin is nuking it by nulling the root node.
        gun.get('servers').get(serverId).put(null);
    }
}

/**
 * Get server info — waits for data to sync
 */
export function getServer(serverId) {
    return new Promise((resolve) => {
        let resolved = false;
        const timeout = setTimeout(() => {
            if (!resolved) {
                resolved = true;
                resolve(null);
            }
        }, 4000);

        gun.get('servers').get(serverId).on((data) => {
            if (resolved) return;
            if (!data || !data.name) return;
            resolved = true;
            clearTimeout(timeout);
            resolve({ ...data, id: serverId, serverId: serverId });
        });
    });
}

/**
 * Get channels for a server (returns via callback for real-time)
 */
export function getChannels(serverId, callback) {
    const channels = {};
    gun.get('servers').get(serverId).get('channels').map().on((data, id) => {
        if (data && data.name) {
            channels[id] = { id, ...data };
            callback(Object.values(channels).sort((a, b) => {
                // Text channels first, then voice
                if (a.type !== b.type) return a.type === 'text' ? -1 : 1;
                return (a.createdAt || 0) - (b.createdAt || 0);
            }));
        }
    });
}

/**
 * Create a channel in a server
 */
export function createChannel(serverId, name, type = 'text') {
    const channelId = uid();
    gun.get('servers').get(serverId).get('channels').get(channelId).put({
        name,
        type,
        createdAt: Date.now(),
    });
    return channelId;
}

/**
 * Delete a channel from a server
 */
export function deleteChannel(serverId, channelId) {
    gun.get('servers').get(serverId).get('channels').get(channelId).put(null);
}

/**
 * Get members of a server
 */
export function getMembers(serverId, callback) {
    const members = {};
    gun.get('servers').get(serverId).get('members').map().on((data, id) => {
        if (data && data.nickname) {
            members[id] = { peerId: id, ...data };
            callback(Object.values(members));
        }
    });
}

/**
 * Update the current user's member profile (nickname, avatar) across all joined servers.
 */
export async function updateMemberProfile() {
    const peerId = getPeerId();
    const nickname = getNickname();
    const avatar = getAvatar();
    const userNode = getUserNode();

    if (!userNode || !userNode.is) return;

    // Get all server IDs the user has joined
    const serverIds = await new Promise((resolve) => {
        const ids = [];
        let timer = null;

        userNode.get('myServers').map().once((data, key) => {
            if (data && data.joined) {
                ids.push(key);
            }
            clearTimeout(timer);
            timer = setTimeout(() => resolve(ids), 300);
        });

        setTimeout(() => resolve(ids), 2000);
    });

    // Update member data in each server
    serverIds.forEach((serverId) => {
        gun.get('servers').get(serverId).get('members').get(peerId).put({
            nickname,
            avatar: avatar || '',
            joinedAt: Date.now(),
        });
    });
}

// ===========================
// User's server list — stored in Gun user graph
// ===========================

/**
 * Add a server to the user's persistent list
 */
function addToMyServers(serverId) {
    const userNode = getUserNode();
    if (userNode && userNode.is) {
        userNode.get('myServers').get(serverId).put({ joined: true, joinedAt: Date.now() });
    }
    // Also keep localStorage as fallback
    addToLocalServers(serverId);
}

/**
 * Get all servers the user has joined.
 * Tries Gun user graph first, falls back to localStorage.
 * Returns a promise that resolves with [{ serverId, name, inviteCode }]
 */
export async function getMyServers() {
    console.log('[getMyServers] Fetching server list...');
    const userNode = getUserNode();
    let serverIds = [];
    const leftIds = new Set(); // Track explicitly left servers

    if (userNode && userNode.is) {
        // Try to get from Gun user graph
        serverIds = await new Promise((resolve) => {
            const ids = [];
            let timer = null;

            userNode.get('myServers').map().once((data, key) => {
                // If data exists, check status
                if (data) {
                    if (data.joined) {
                        ids.push(key);
                    } else if (data.joined === false) {
                        leftIds.add(key); // Explicitly marked as left
                        console.log('[getMyServers] Found left server:', key);
                    }
                }

                // Debounce — wait for all entries
                clearTimeout(timer);
                timer = setTimeout(() => resolve(ids), 300);
            });

            // Timeout if no data
            setTimeout(() => resolve(ids), 2000);
        });
    }

    console.log('[getMyServers] Gun matched IDs:', serverIds);
    console.log('[getMyServers] Gun explicitly left IDs:', Array.from(leftIds));

    // Merge with localStorage fallback
    let localIds = getLocalServers();
    console.log('[getMyServers] Local IDs before filter:', localIds);

    // Filter out any local IDs that are known to be left in Gun OR in blacklist
    const deletedIds = getDeletedServers();
    localIds = localIds.filter(id => !leftIds.has(id) && !deletedIds.includes(id));

    console.log('[getMyServers] Local IDs after filter:', localIds);

    // Filter valid, non-blacklisted IDs
    // Ensure we don't have undefined/null IDs
    const allIds = [...new Set([...serverIds, ...localIds])]
        .filter(id => id && typeof id === 'string' && !deletedIds.includes(id));

    // Sync any localStorage-only servers to Gun (only if NOT in leftIds AND NOT blacklisted)
    if (userNode && userNode.is) {
        for (const id of localIds) {
            if (!serverIds.includes(id) && !leftIds.has(id) && !deletedIds.includes(id)) {
                // Double check it wasn't validly removed
                console.log('[getMyServers] Resurrecting local-only server to Gun:', id);
                userNode.get('myServers').get(id).put({ joined: true, joinedAt: Date.now() });
            }
        }
    }

    const servers = [];
    for (const serverId of allIds) {
        const data = await getServer(serverId);
        if (data && data.name) {
            servers.push({
                serverId,
                name: data.name,
                inviteCode: data.inviteCode,
                icon: data.icon
            });
        }
    }
    return servers;
}

// ===========================
// localStorage fallback
// ===========================
const LOCAL_SERVERS_KEY = 'dd_my_servers';
const DELETED_SERVERS_KEY = 'dd_deleted_servers';

function getLocalServers() {
    try {
        return JSON.parse(localStorage.getItem(LOCAL_SERVERS_KEY) || '[]');
    } catch {
        return [];
    }
}

export function getDeletedServers() {
    try {
        return JSON.parse(localStorage.getItem(DELETED_SERVERS_KEY) || '[]');
    } catch {
        return [];
    }
}

function addToLocalServers(serverId) {
    console.log('[addToLocalServers] Attempting to add:', serverId);
    const list = getLocalServers();
    if (!list.includes(serverId)) {
        console.log('[addToLocalServers] Added to localStorage:', serverId);
        list.push(serverId);
        localStorage.setItem(LOCAL_SERVERS_KEY, JSON.stringify(list));
    } else {
        console.log('[addToLocalServers] Already in localStorage:', serverId);
    }

    // Also remove from deleted list if re-joining
    const deleted = getDeletedServers().filter(id => id !== serverId);
    localStorage.setItem(DELETED_SERVERS_KEY, JSON.stringify(deleted));
}

export function removeFromLocalServers(serverId) {
    console.log('[removeFromLocalServers] Removing:', serverId);
    const list = getLocalServers().filter((id) => id !== serverId);
    localStorage.setItem(LOCAL_SERVERS_KEY, JSON.stringify(list));

    // Add to deleted list to prevent resurrection
    const deleted = getDeletedServers();
    if (!deleted.includes(serverId)) {
        deleted.push(serverId);
        localStorage.setItem(DELETED_SERVERS_KEY, JSON.stringify(deleted));
        console.log('[removeFromLocalServers] Added to blacklist:', serverId);
    }
}

export function clearServerCache() {
    localStorage.removeItem(LOCAL_SERVERS_KEY);
}

// ===========================
// Role Management
// ===========================

/**
 * Create a new role
 */
export function createRole(serverId, name, color, level = 'user') {
    const roleId = uid();
    // Default priority: 1 for user, 50 for mod, 100 for admin
    let priority = 1;
    if (level === 'mod') priority = 50;
    if (level === 'admin') priority = 90;

    gun.get('servers').get(serverId).get('roles').get(roleId).put({
        name,
        color,
        level,
        priority,
        createdAt: Date.now()
    });
    return roleId;
}

/**
 * Update a role
 */
export function updateRole(serverId, roleId, updates) {
    const roleNode = gun.get('servers').get(serverId).get('roles').get(roleId);
    if (updates.name) roleNode.get('name').put(updates.name);
    if (updates.color) roleNode.get('color').put(updates.color);
    if (updates.level) roleNode.get('level').put(updates.level);
    if (updates.priority !== undefined) roleNode.get('priority').put(updates.priority);
}

/**
 * Delete a role
 */
export function deleteRole(serverId, roleId) {
    gun.get('servers').get(serverId).get('roles').get(roleId).put(null);
}

/**
 * Assign a role to a member
 */
export function assignRole(serverId, peerId, roleId) {
    gun.get('servers').get(serverId).get('members').get(peerId).get('roles').get(roleId).put(true);
}

/**
 * Remove a role from a member
 */
export function revokeRole(serverId, peerId, roleId) {
    gun.get('servers').get(serverId).get('members').get(peerId).get('roles').get(roleId).put(null);
}

/**
 * Get all roles for a server
 */
export function getRoles(serverId, callback) {
    const roles = {};
    let active = true;

    gun.get('servers').get(serverId).get('roles').map().on((data, id) => {
        if (!active) return;

        if (data && data.name) {
            roles[id] = { id, ...data };
        } else if (data === null) {
            delete roles[id];
        }

        // Sort by priority DESC
        callback(Object.values(roles).sort((a, b) => (b.priority || 0) - (a.priority || 0)));
    });

    return () => { active = false; };
}

/**
 * Get member's highest role color and permissions
 * Returns { color, isAdmin, isMod, roles: [] }
 */
export async function getMemberPermissions(serverId, peerId) {
    const server = await getServer(serverId);
    const isOwner = server && server.ownerId === peerId;

    return new Promise(resolve => {
        const assignedRoleIds = new Set();
        const allRoles = {};

        // 1. Get all roles definitions
        gun.get('servers').get(serverId).get('roles').map().once((data, id) => {
            if (data && data.name) allRoles[id] = data;
        });

        // 2. Get member's roles
        gun.get('servers').get(serverId).get('members').get(peerId).get('roles').map().once((has, roleId) => {
            if (has) assignedRoleIds.add(roleId);
        });

        // Wait a bit for data to sync
        setTimeout(() => {
            // Calculate permissions
            let color = null;
            let highestPriority = -1;
            let isAdmin = isOwner;
            let isMod = isOwner;
            const memberRoles = [];

            Object.keys(allRoles).forEach(roleId => {
                if (assignedRoleIds.has(roleId)) {
                    const role = { id: roleId, ...allRoles[roleId] };
                    memberRoles.push(role);

                    const prio = role.priority || 0;
                    if (prio > highestPriority) {
                        highestPriority = prio;
                        if (role.color) color = role.color;
                    }
                    if (role.level === 'admin') isAdmin = true;
                    if (role.level === 'mod' || role.level === 'admin') isMod = true;
                }
            });

            resolve({
                color: color || '#a0a7b5', // Default text-secondary
                isAdmin,
                isMod,
                memberRoles: memberRoles.sort((a, b) => (b.priority || 0) - (a.priority || 0))
            });
        }, 500); // Increased timeout slightly
    });
}
