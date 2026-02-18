/**
 * Gnode — Main Application Entry Point
 * Wires together identity, servers, messaging, and voice.
 */

// Polyfill Buffer and process first
import './polyfills.js';

import {
    register, login, logout, checkSession,
    getNickname, setNickname, getPeerId, isLoggedIn,
    getAvatar, setAvatar,
} from './lib/identity.js';
import {
    createServer,
    joinServer,
    getMyServers,
    getChannels,
    createChannel,
    deleteChannel,
    getServer,
    getMembers,
    updateMemberProfile,
    updateServer,
    deleteServer,
    clearServerCache,
    getDeletedServers
} from './lib/servers.js';
import { sendMessage, subscribeToNewMessages, loadMessageHistory } from './lib/messages.js';
import {
    joinVoiceChannel,
    leaveVoiceChannel,
    toggleMute,
    toggleDeafen,
    toggleCamera,
    isCameraOn,
    isInVoice,
    getCurrentChannel,
    getMuteState,
    onPeersChanged,
    onMuteStateChanged,
    onSpeakingChanged,
    onVideoStream,
    watchVoiceMembers,
    cleanupVoiceOnLogout,
    getAudioDevices,
    setAudioInputDevice,
    setAudioOutputDevice
} from './lib/voice.js';
import {
    createRole,
    updateRole,
    deleteRole,
    getRoles,
    assignRole,
    revokeRole,
    getMemberPermissions
} from './lib/servers.js';
import {
    getOpenDMs,
    subscribeToDMNotifications,
    onDMMessages,
    sendDirectMessage
} from './lib/dms.js';
import gun, { isPrivacyMode, addPeer, removePeer, getPeerLists } from './lib/gun.js';

// ===========================
// State
// ===========================
let currentServerId = null;
let currentChannelId = null;
let currentChannelType = null;
let currentInviteCode = null;
let currentConnectUrl = null; // New global for Enhanced Invite Codes
let serverData = []; // [{ serverId, name, inviteCode }]
let unsubMessages = null;
let currentView = 'server'; // 'server' or 'dm'
let openDMs = []; // [{ pub, nickname, avatar }]
let _currentDMOpId = 0;
let _currentTheme = localStorage.getItem('dd_theme') || '';
let _membersCollapsed = localStorage.getItem('dd_members_collapsed') === 'true';

// Apply theme immediately
if (_currentTheme) {
    document.body.setAttribute('data-theme', _currentTheme);
}

function setTheme(theme) {
    _currentTheme = theme;
    if (theme) {
        document.body.setAttribute('data-theme', theme);
        localStorage.setItem('dd_theme', theme);
    } else {
        document.body.removeAttribute('data-theme');
        localStorage.removeItem('dd_theme');
    }
}

function toggleMembersSidebar() {
    _membersCollapsed = !_membersCollapsed;
    localStorage.setItem('dd_members_collapsed', _membersCollapsed);
    updateMembersSidebarVisibility();
}

function updateMembersSidebarVisibility() {
    const sidebar = $('members-sidebar');
    const headerToggleBtn = $('members-toggle-btn');

    if (currentView === 'server' && currentServerId) {
        if (_membersCollapsed) {
            sidebar.style.display = 'none';
            if (headerToggleBtn) headerToggleBtn.style.display = 'flex';
        } else {
            sidebar.style.display = 'flex';
            if (headerToggleBtn) headerToggleBtn.style.display = 'none';
        }
    } else {
        sidebar.style.display = 'none';
        if (headerToggleBtn) headerToggleBtn.style.display = 'none';
    }
}

// ===========================
// DOM References
// ===========================
const $ = (id) => document.getElementById(id);

// ===========================
// Initialization
// ===========================
async function init() {
    console.log('[App] Initializing...');
    try {
        // Check if there's an existing session
        console.log('[App] Checking session...');
        const hasSession = await checkSession();
        console.log('[App] Session check result:', hasSession);

        if (hasSession) {
            console.log('[App] Starting app...');
            startApp();
        } else {
            console.log('[App] No session, showing auth modal');
            showAuthModal();
        }
    } catch (err) {
        console.error('[Gnode] Init error:', err);
        showAuthModal();
    }
}

// Expose for usage
window.showInviteModal = showInviteModal;

// ... existing code ...

async function startApp() {
    console.log('[App] startApp called');
    $('main-app').style.display = 'flex';

    // Display user info
    updateUserBar();

    // Privacy Mode Verification
    if (isPrivacyMode) {
        console.log('[App] Privacy Mode Active - Disabling Voice UI');
        $('voice-area').innerHTML = `
            <div style="padding:20px; text-align:center; color:var(--text-muted);">
                <div style="font-size:24px; margin-bottom:10px;">🛡️</div>
                <h3>Privacy Mode Enabled</h3>
                <p>Voice chat is disabled to protect your IP address.</p>
            </div>
        `;
        $('voice-status-bar').style.display = 'none';

        // Hide control buttons
        const controls = document.querySelectorAll('.voice-controls button');
        controls.forEach(b => b.style.display = 'none');
    }

    // Load servers
    console.log('[App] Refreshing servers...');
    await refreshServers();
    console.log('[App] Servers refreshed');

    // Set up event listeners
    setupEventListeners();
    setupVoiceCallbacks();

    // Subscribe to DM notifications
    subscribeToDMNotifications((senderPub) => {
        console.log('[App] New DM from', senderPub);
        // Refresh DM list if we are in Home view
        if (currentView === 'dm') {
            renderDMList();
        }
        // Note: In a real app we'd show a red badge on the Home button
    });

    console.log('[App] App started successfully');

    // Auto-Publish Tunnel URL
    // Retry a few times because localtunnel might take a moment
    let retries = 5;
    const fetchTunnel = () => {
        console.log('[App] Checking tunnel status...');
        fetch('/api/tunnel-url')
            .then(res => res.json())
            .then(data => {
                if (data.url) {
                    console.log('[App] Found Public Tunnel URL:', data.url);
                    const gunUrl = data.url + '/gun';
                    currentConnectUrl = gunUrl; // Store globally
                    if (gun.user().is) {
                        gun.user().get('profile').get('connectUrl').put(gunUrl);
                    }
                } else {
                    useFallbackRelay();
                }
            })
            .catch(err => {
                console.warn('[App] Tunnel check failed (expected on Mobile/Client):', err);
                useFallbackRelay();
            });
    };

    function useFallbackRelay() {
        // If we are a client (Mobile) without a tunnel, use our connected Relay
        // This allows us to generate meaningful invite codes that point to our Home Server

        // Priority: Custom Peer > Default Main Server > Heroku
        const { custom, default: defaults } = getPeerLists();

        let relay = null;
        if (custom && custom.length > 0) {
            relay = custom[0];
        } else if (defaults && defaults.length > 0) {
            // Use our baked-in default (gnode-main-server)
            relay = defaults[0];
        }

        if (relay) {
            console.log('[App] Using Relay for Invites:', relay);
            currentConnectUrl = relay;
            if (gun.user().is) {
                gun.user().get('profile').get('connectUrl').put(relay);
            }

            // Update UI to reflect we are in Client Mode
            const statusDiv = $('tunnel-status-display'); // We'll add this ID to the UI creation code
            if (statusDiv) {
                statusDiv.innerHTML = `
                    <div style="font-weight:bold;margin-bottom:5px;">Connected Relay:</div>
                    <div style="color:#4caf50;">${relay}</div>
                    <div style="font-size:0.9em;opacity:0.7;">Using shared relay for invites.</div>
                `;
            }
        } else {
            console.log('[App] No Tunnel and No Relay found. Invites will be local-only.');
        }
    }

    // Initial delay to let server start tunnel
    setTimeout(fetchTunnel, 1000);
}


function updateUserBar() {
    const nickname = getNickname();
    const avatar = getAvatar();
    $('user-nickname-display').textContent = nickname;

    const avatarEl = $('user-avatar-display');
    if (avatar) {
        avatarEl.innerHTML = `<img src="${avatar}" alt="" />`;
        avatarEl.style.background = 'none';
    } else {
        avatarEl.textContent = nickname.charAt(0).toUpperCase();
        avatarEl.style.background = '';
    }
}

// ===========================
// Server List
// ===========================
async function refreshServers() {
    serverData = await getMyServers();
    renderServerList();
}

function renderServerList() {
    const list = $('server-list');
    list.innerHTML = '';

    // Final UI Filter against Blacklist
    const deletedIds = getDeletedServers();
    serverData = serverData.filter(s => !deletedIds.includes(s.serverId));

    serverData.forEach((server) => {
        const btn = document.createElement('button');
        btn.className = 'server-icon' + (currentView === 'server' && server.serverId === currentServerId ? ' active' : '');
        btn.title = server.name;

        if (server.icon) {
            btn.innerHTML = `<img src="${server.icon}" alt="${server.name}" style="width:100%;height:100%;border-radius:inherit;object-fit:cover;position:relative;z-index:5;">`;
            btn.style.background = 'none';
        } else {
            btn.innerHTML = `<span>${getInitials(server.name)}</span>`;
            btn.style.background = '';
        }

        btn.addEventListener('click', () => selectServer(server.serverId));
        list.appendChild(btn);
    });

    // Add Home/DM button at top
    const homeBtn = document.createElement('button');
    homeBtn.className = 'server-icon home-icon' + (currentView === 'dm' ? ' active' : '');
    homeBtn.innerHTML = `<span>💬</span>`; // Chat bubble icon
    homeBtn.title = "Direct Messages";
    homeBtn.addEventListener('click', showHome);
    list.insertBefore(homeBtn, list.firstChild);
}

// ===========================
// DMs / Home View
// ===========================
function updateVoiceStatusBarVisibility() {
    const bar = $('voice-status-bar');
    if (isInVoice()) {
        bar.style.display = 'flex';
    } else {
        bar.style.display = 'none';
    }
}

// -- Migration: One-time peer reset to enforce new default --
if (!localStorage.getItem('migration_v1_defaults_reset')) {
    console.log('[Migration] Clearing legacy custom peers to enforce new default.');
    localStorage.removeItem('gnode_custom_peers');
    localStorage.setItem('migration_v1_defaults_reset', 'true');
    // Reload to ensure Gun picks up the clean state
    window.location.reload();
}

async function showHome() {
    currentView = 'dm';
    currentServerId = null;
    currentChannelId = null;

    renderServerList(); // Update active state

    // Hide server stuff
    $('server-header').style.display = 'none';
    // Hide server stuff
    $('server-header').style.display = 'none';
    updateVoiceStatusBarVisibility();

    // Show DM header
    $('server-name-display').textContent = 'Direct Messages';
    $('server-settings-btn').style.display = 'none';
    $('invite-btn').style.display = 'none';

    // Render DM list in channel sidebar
    await renderDMList();

    // Show welcome screen
    $('welcome-screen').style.display = 'flex';
    $('chat-area').style.display = 'none';
    $('voice-area').style.display = 'none';
    $('members-sidebar').style.display = 'none';
    updateMembersSidebarVisibility();
}

let _dmListOpId = 0;

async function renderDMList() {
    const list = $('channel-list');

    // Capture operation ID
    const opId = Date.now();
    _dmListOpId = opId;

    // Clear immediately to show "loading" state if desired, or just wait?
    // Better to clear ONLY if we are sure we are the active one, but we must start fresh.
    list.innerHTML = '';

    // Header
    const header = document.createElement('div');
    header.className = 'channel-category-label';
    header.textContent = 'Direct Messages';
    header.style.padding = '16px 8px 8px';
    list.appendChild(header);

    const dms = await getOpenDMs();

    // Check if this operation is still valid
    if (_dmListOpId !== opId) return;

    // Re-clear to be safe from other interleaved writes (though simple append is safer if we just cleared)
    // Actually, since we cleared at the top, if another call ran, it would have cleared our header too.
    // So we just need to ensure we don't append if we are stale.

    // But wait, if Call A clears, then Call B clears, then Call A appends -> Mixed state?
    // No, cause we cleared.
    // Logic:
    // A: Clear
    // B: Clear (wipes A's header)
    // A: Appends (adds to B's header, or just adds to list)
    // B: Appends (adds again)

    // Fix: Clear *AGAIN* before appending? No, that flickers.
    // Fix: The "Clear" at the start is the problem if it happens interleaved.

    // Correct Fix:
    // If we are stale, DO NOTHING.
    // But we already cleared?
    // If A clears, then B clears.
    // A returns. OpId is B. A ignores.
    // B returns. OpId is B. B appends.
    // Correct!

    dms.forEach(dm => {
        const item = document.createElement('button');
        item.className = 'channel-item member-item' + (currentChannelId === dm.pub ? ' active' : '');
        item.innerHTML = `
            <div class="member-avatar" style="width:24px;height:24px;font-size:10px;">${avatarHtml(dm.avatar, dm.nickname)}</div>
            <span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(dm.nickname)}</span>
        `;
        item.addEventListener('click', () => selectDM(dm));
        list.appendChild(item);

        // AUTO-CONNECT: Watch for this friend's connectUrl
        // If they are running a relay (Desktop), we want to connect to it.
        // This allows Android (LTE) -> Desktop (Home) connection.
        gun.user(dm.pub).get('profile').get('connectUrl').on((url) => {
            if (url && url.startsWith('http')) {
                // We need a way to check if we are already connected without reloading
                // For now, we only add it if it's new.
                // addPeer handles duplicate checks internally.
                addPeer(url);
            }
        });
    });
}

async function selectDM(dm) {
    currentChannelId = dm.pub;
    renderDMList(); // Update active

    $('welcome-screen').style.display = 'none';
    $('voice-area').style.display = 'none';
    $('chat-area').style.display = 'flex';

    $('chat-channel-name').textContent = dm.nickname;
    $('chat-input').placeholder = `Message @${dm.nickname}`;
    $('chat-messages').innerHTML = '';

    // Unsubscribe previous
    if (unsubMessages) {
        unsubMessages();
        unsubMessages = null;
    }

    updateMembersSidebarVisibility();

    // Subscribe to new DMs
    // onDMMessages streams messages one by one
    // We must accumulate them so renderMessages (which expects a full list or uses lastRenderedCount correctly) works

    // We'll trust renderMessages to handle the appending optimization based on lastRenderedCount
    // But we need to feed it a growing array, or else it won't see "newly added" messages if we pass single-item arrays

    const dmMessages = [];

    // We maintain a generation ID to cancel any pending/orphaned listeners 
    // that might try to start up AFTER we've navigated away.
    const currentOpId = Date.now();
    _currentDMOpId = currentOpId;

    // Await the new listener setup
    const unsub = await onDMMessages(dm.pub, (msg) => {
        // Only render if still looking at this DM AND this listener is still the active one
        if (currentChannelId === dm.pub && _currentDMOpId === currentOpId) {
            // Deduplicate incoming messages
            const exists = dmMessages.some(m => m.id === msg.id);
            if (!exists) {
                dmMessages.push(msg);
                // Sort by timestamp
                dmMessages.sort((a, b) => a.timestamp - b.timestamp);
                renderMessages(dmMessages);
            }
        }
    });

    // If another selectDM happened while we were awaiting, cancel this immediately
    if (_currentDMOpId !== currentOpId) {
        unsub();
        return;
    }

    unsubMessages = unsub;
}

async function startDM(peerPub) {
    await sendDirectMessage(peerPub, '👋'); // Send initial handshake/wave
    showHome();
}

function getInitials(name) {
    return name
        .split(' ')
        .map((w) => w[0])
        .join('')
        .substring(0, 2)
        .toUpperCase();
}

async function selectServer(serverId) {
    currentServerId = serverId;
    currentChannelId = null;
    currentChannelType = null;
    currentView = 'server';

    // Unsubscribe from any active DMs or Channels
    if (unsubMessages) {
        unsubMessages();
        unsubMessages = null;
    }

    // Update sidebar active state
    renderServerList();

    // Ensure header visible
    $('server-header').style.display = 'flex';

    // Get server info
    const server = await getServer(serverId);
    if (server) {
        $('server-name-display').textContent = server.name;
        currentInviteCode = server.inviteCode;
        $('invite-btn').style.display = 'flex';

        // Show settings button if owner
        const isOwner = server.ownerId === getPeerId();
        $('server-settings-btn').style.display = isOwner ? 'flex' : 'none';
    }

    // Show welcome until channel is selected
    $('welcome-screen').style.display = 'flex';
    $('chat-area').style.display = 'none';
    $('voice-area').style.display = 'none';

    // Load channels
    loadChannels(serverId);

    // Load members sidebar
    // Load members sidebar
    renderMembers(serverId);

    // Ensure voice status bar is updated
    updateVoiceStatusBarVisibility();
}

function loadChannels(serverId) {
    const list = $('channel-list');
    list.innerHTML = '';

    // Text channels header with + button
    let textHeader = document.createElement('div');
    textHeader.className = 'channel-category';
    textHeader.innerHTML = `
        <div class="channel-category-header">
            <div class="channel-category-label">Text Channels</div>
            <button class="btn-add-channel" title="Create Text Channel">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
        </div>`;
    textHeader.querySelector('.btn-add-channel').addEventListener('click', () => {
        openCreateChannelModal(serverId, 'text');
    });
    let textContainer = document.createElement('div');

    // Voice channels header with + button
    let voiceHeader = document.createElement('div');
    voiceHeader.className = 'channel-category';
    voiceHeader.innerHTML = `
        <div class="channel-category-header">
            <div class="channel-category-label">Voice Channels</div>
            <button class="btn-add-channel" title="Create Voice Channel">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
        </div>`;
    voiceHeader.querySelector('.btn-add-channel').addEventListener('click', () => {
        openCreateChannelModal(serverId, 'voice');
    });
    let voiceContainer = document.createElement('div');

    list.appendChild(textHeader);
    textHeader.appendChild(textContainer);
    list.appendChild(voiceHeader);
    voiceHeader.appendChild(voiceContainer);

    getChannels(serverId, (channels) => {
        textContainer.innerHTML = '';
        voiceContainer.innerHTML = '';

        channels.forEach((ch) => {
            const item = document.createElement('button');
            item.className = 'channel-item' + (ch.id === currentChannelId ? ' active' : '');

            const icon = ch.type === 'voice'
                ? '<span class="channel-icon">🔊</span>'
                : '<span class="channel-icon">#</span>';

            item.innerHTML = `${icon}<span>${ch.name}</span><span class="btn-delete-channel" title="Delete Channel">✕</span>`;

            // Channel click — select it
            item.addEventListener('click', (e) => {
                if (e.target.closest('.btn-delete-channel')) return; // handled below
                selectChannel(serverId, ch.id, ch.type, ch.name);
            });

            // Delete button
            item.querySelector('.btn-delete-channel').addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm(`Delete #${ch.name}?`)) {
                    deleteChannel(serverId, ch.id);
                    if (currentChannelId === ch.id) {
                        currentChannelId = null;
                        $('welcome-screen').style.display = 'flex';
                        $('chat-area').style.display = 'none';
                        $('voice-area').style.display = 'none';
                    }
                }
            });

            if (ch.type === 'text') {
                textContainer.appendChild(item);
            } else {
                voiceContainer.appendChild(item);

                // Add voice users container under each voice channel
                const usersDiv = document.createElement('div');
                usersDiv.className = 'voice-channel-users';
                usersDiv.id = `voice-users-${ch.id}`;
                voiceContainer.appendChild(usersDiv);

                // Watch voice presence for this channel
                watchVoiceMembers(serverId, ch.id, (members) => {
                    if (members.length === 0) {
                        usersDiv.innerHTML = '';
                    } else {
                        diffChildList(usersDiv, members, 'voice-channel-user', (m) => {
                            return `
                                <div class="voice-channel-user-avatar">${avatarHtml(m.avatar, m.nickname)}</div>
                                <div class="voice-channel-user-name">
                                    ${escapeHtml(m.nickname)}
                                    ${m.muted ? (m.deafened ? ' <span class="status-icon" title="Deafened">🔇</span>' : ' <span class="status-icon" title="Muted">🎤</span>') : ''}
                                </div>
                            `;
                        });
                    }
                });
            }
        });
    });
}

function selectChannel(serverId, channelId, type, name) {
    // Unsubscribe from previous messages
    if (unsubMessages) {
        unsubMessages();
        unsubMessages = null;
    }

    currentChannelId = channelId;
    currentChannelType = type;

    // Update active state in channel list
    document.querySelectorAll('.channel-item').forEach((el) => el.classList.remove('active'));
    // The clicked item will be re-highlighted on next getChannels callback

    if (type === 'text') {
        showTextChannel(serverId, channelId, name);
    } else {
        showVoiceChannel(serverId, channelId, name);
    }
}

function showTextChannel(serverId, channelId, name) {
    $('welcome-screen').style.display = 'none';
    $('voice-area').style.display = 'none';
    $('chat-area').style.display = 'flex';

    $('chat-channel-name').textContent = name;
    $('chat-input').placeholder = `Message #${name}`;
    $('chat-messages').innerHTML = '';

    // Subscribe to NEW messages
    unsubMessages = subscribeToNewMessages(serverId, channelId, (msg) => {
        renderMessages([msg]); // Render single new message
    });

    // Load initial history
    loadMessageHistory(serverId, channelId).then((messages) => {
        renderMessages(messages);
        // Scroll to bottom after initial load
        const container = $('chat-messages');
        container.scrollTop = container.scrollHeight;
    });

    // Infinite Scroll Implementation
    const chatContainer = $('chat-messages');
    let loadingHistory = false;

    // Remove old listener if any (quick hack: cloning removes listeners)
    // Better: we could store the listener function reference, but this is simpler for now
    // actually cloning node breaks strict ref equality for other things, let's just be careful.
    // Since showTextChannel re-creates the view state, we can just attach a new onscroll.
    // But we need to make sure we don't stack them if we re-enter the same channel?
    // showTextChannel is called when switching channels, which clears innerHTML, so it's fine?
    // No, chat-messages container is reused. We MUST clear the old scroll (or just overwrite onscroll property).

    chatContainer.onscroll = async () => {
        if (loadingHistory) return;
        if (chatContainer.scrollTop === 0) {
            // User hit the top
            const firstMsg = chatContainer.querySelector('.message');
            if (!firstMsg || !firstMsg.dataset.timestamp) return;

            loadingHistory = true;
            const oldestTime = parseInt(firstMsg.dataset.timestamp);

            // Save scroll height to restore position
            const oldHeight = chatContainer.scrollHeight;

            const olderMessages = await loadMessageHistory(serverId, channelId, oldestTime);

            if (olderMessages.length > 0) {
                // Prepend messages
                // renderMessages appends by default, we need a way to prepend
                // or just manually prepend using our render logic.
                // Let's modify renderMessages or just do it here manually to be safe.
                // Re-using renderMessages is tricky if it sorts/appends. 
                // Let's rely on renderMessages "insert if missing" logic but we need them at the TOP.

                // My renderMessages implementation uses documentFragment and relies on `existingElements`.
                // If I pass them to renderMessages, it might append them.
                // Let's verify renderMessages logic. 
                // It does: `fragment.appendChild(div)` -> reorders if existing, appends if new.
                // So it will put them at the BOTTOM if I use it as is?
                // Wait, existing logic: `messages.forEach... fragment.appendChild`.
                // If I pass [old1, old2], it appends them to fragment, then `container.appendChild(fragment)`.
                // Yes, it appends.

                // I need a `prependMessages` function or modify `renderMessages` to accept a target/direction.
                // For now, let's just implement a quick prepender here or helper.

                const fragment = document.createDocumentFragment();
                olderMessages.reverse().forEach(msg => { // Reverse so we prepend newest-of-old first? No.
                    // olderMessages are sorted oldest->newest.
                    // We want to prepend them such that they appear at top.
                    // [Oldest, ..., NewestBeforeCurrent]
                    // We should prepend NewestBeforeCurrent, then ... then Oldest? 
                    // No, `prepend` puts it at the very top.
                    // So we should prepend items in reverse order (Newest -> Oldest) so Oldest ends up at top.
                    // Or just prepend a DocumentFragment containing them in correct order.
                    // Yes: Fragment [Oldest, ..., Newest] -> prepend(Fragment).

                    const div = createMessageElement(msg);
                    fragment.appendChild(div);
                });

                chatContainer.insertBefore(fragment, chatContainer.firstChild);

                // Restore scroll position
                // The new scroll top should be: newScrollHeight - oldScrollHeight
                chatContainer.scrollTop = chatContainer.scrollHeight - oldHeight;
            }

            loadingHistory = false;
        }
    };
}
// Helper to create message element (extracted from renderMessages logic for reuse)
function createMessageElement(msg) {
    const div = document.createElement('div');
    div.className = 'message';
    div.dataset.id = msg.id;
    div.dataset.timestamp = msg.timestamp; // Important for pagination
    div.dataset.authorId = msg.authorId; // For profile click

    const time = formatTime(msg.timestamp);

    let imageHtml = '';
    if (msg.image) {
        imageHtml = `<div class="message-image-container"><img src="${msg.image}" class="message-image" alt="attachment" loading="lazy" /></div>`;
    }

    div.innerHTML = `
    <div class="message-avatar">${avatarHtml(msg.authorAvatar, msg.author)}</div>
    <div class="message-body">
      <div class="message-header">
        <span class="message-author">${escapeHtml(msg.author)}</span>
        <span class="message-time">${time}</span>
      </div>
      <div class="message-text">${escapeHtml(msg.text)}</div>
      ${imageHtml}
    </div>
  `;

    // Apply role color if in a server
    // We do this async to avoid blocking rendering
    if (typeof currentServerId !== 'undefined' && currentServerId) {
        getMemberPermissions(currentServerId, msg.authorId).then(perms => {
            if (perms && perms.color) {
                const authorSpan = div.querySelector('.message-author');
                if (authorSpan) authorSpan.style.color = perms.color;
            }
        });
    }

    return div;
}

function showVoiceChannel(serverId, channelId, name) {
    $('welcome-screen').style.display = 'none';
    $('chat-area').style.display = 'none';
    $('voice-area').style.display = 'flex';

    $('voice-channel-title').textContent = name;

    // Watch voice members via Gun.js presence
    const voicePeers = $('voice-peers');
    voicePeers.innerHTML = '<p class="empty-state">No one is here yet</p>';

    watchVoiceMembers(serverId, channelId, (members) => {
        if (members.length === 0) {
            voicePeers.innerHTML = '<p class="empty-state">No one is here yet</p>';
        } else {
            // Remove empty-state if present
            const emptyState = voicePeers.querySelector('.empty-state');
            if (emptyState) emptyState.remove();

            diffChildList(voicePeers, members, 'voice-peer-card', (m) => {
                const isMe = m.peerId === getPeerId();
                // We need to return an HTML string, but diffChildList creates the element.
                // Wait, diffChildList usually takes a createCallback that returns a node or string?
                // Let's check diffChildList definition if possible, but based on usage:
                // It seems to expect a string of innerHTML or similar? 
                // Ah, looking at `renderMembers` (line 877), it uses a similar pattern.
                // The third argument is 'class-name'. 
                // The helper might not support setting attributes easily if it just creates a div with that class.
                // Let's look at `diffChildList` implementation if we can, or we can wrap the content in a div that has the ID?
                // OR we can rely on the fact that `diffChildList` might set data attributes if we pass them?
                // Unlikely.
                // BEST BET: The `diffChildList` likely iterates and updates. 
                // If I can't change the wrapper attributes easily, I might need to hack it or update `diffChildList`.
                // Let's look at `diffChildList` in `app.js` or `src/lib/ui.js`? 
                // It is likely in `app.js` or imported.

                return `
                    <div class="voice-peer-avatar">${avatarHtml(m.avatar, m.nickname)}</div>
                    <div class="voice-peer-name">
                        ${escapeHtml(m.nickname)}${isMe ? ' (You)' : ''}
                        ${m.muted ? (m.deafened ? ' <span class="status-icon-large" title="Deafened">🔇</span>' : ' <span class="status-icon-large" title="Muted">🎤</span>') : ''}
                    </div>
                `;
            });

            // Post-process to add IDs
            voicePeers.querySelectorAll('.voice-peer-card').forEach((card, i) => {
                // This is risky if order changes or diffChildList re-orders smart.
                // We should check if we can match them. 
                // Actually, `diffChildList` might key off something?
                // Let's assume members[i] corresponds to the DOM order if fully re-rendered, 
                // BUT diffChildList aims to preserve elements. 
                // We should try to find the member that matches this card content? 
                // OR better: Update `diffChildList` to allow setting ID.
            });

            // Re-attach any active video streams after diff
            reattachVideos();
        }
    });

    const joinBtn = $('voice-join-btn');
    const currentCh = getCurrentChannel();

    if (currentCh === `${serverId}/${channelId}`) {
        joinBtn.textContent = 'Connected';
        joinBtn.disabled = true;
    } else {
        joinBtn.textContent = 'Join Voice';
        joinBtn.disabled = false;
        joinBtn.onclick = () => {
            const doJoin = async () => {
                const origText = joinBtn.textContent;
                joinBtn.disabled = true;
                joinBtn.textContent = 'Connecting...';

                // Timeout wrapper to prevent hanging forever
                // We pass a callback to update UI status
                const joinPromise = joinVoiceChannel(serverId, channelId, (status) => {
                    joinBtn.textContent = status;
                });

                const timeoutPromise = new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('Connection timed out')), 20000)
                );

                try {
                    await Promise.race([joinPromise, timeoutPromise]);
                    joinBtn.textContent = 'Connected';

                    // Show voice status bar
                    $('voice-status-bar').style.display = 'flex';
                    $('voice-channel-name').textContent = name;
                } catch (err) {
                    console.error('[Voice] Join failed:', err);
                    // Extract error message for alert if possible
                    const msg = err.message || 'Connection failed';
                    alert(`Could not join voice: ${msg}`);

                    joinBtn.textContent = 'Retry Voice';
                    joinBtn.disabled = false;
                }
            };

            // Warning Logic
            if (localStorage.getItem('dd_suppress_ip_warning') === 'true') {
                doJoin();
            } else {
                const modal = $('ip-warning-modal');
                const checkbox = $('ip-warning-checkbox');
                const cancelBtn = $('ip-warning-cancel-btn');
                const confirmBtn = $('ip-warning-join-btn');

                // Reset
                checkbox.checked = false;

                // One-time handlers
                cancelBtn.onclick = () => modal.style.display = 'none';

                confirmBtn.onclick = () => {
                    if (checkbox.checked) {
                        localStorage.setItem('dd_suppress_ip_warning', 'true');
                    }
                    modal.style.display = 'none';
                    doJoin();
                };

                modal.style.display = 'flex';
            }
        };
    }
}
// ===========================
// Create Channel Modal
// ===========================
let _createChannelType = 'text';

function openCreateChannelModal(serverId, type) {
    _createChannelType = type;
    const modal = $('create-channel-modal');
    const nameInput = $('channel-name-input');
    const submitBtn = $('create-channel-submit');
    const textTab = $('channel-type-text');
    const voiceTab = $('channel-type-voice');

    nameInput.value = '';
    submitBtn.disabled = true;
    textTab.classList.toggle('active', type === 'text');
    voiceTab.classList.toggle('active', type === 'voice');

    modal.style.display = 'flex';
    setTimeout(() => nameInput.focus(), 100);

    // Type tabs
    textTab.onclick = () => {
        _createChannelType = 'text';
        textTab.classList.add('active');
        voiceTab.classList.remove('active');
    };
    voiceTab.onclick = () => {
        _createChannelType = 'voice';
        voiceTab.classList.add('active');
        textTab.classList.remove('active');
    };

    // Name validation
    nameInput.oninput = () => {
        const name = nameInput.value.trim();
        submitBtn.disabled = name.length === 0;
    };

    // Handle Enter key
    nameInput.onkeydown = (e) => {
        if (e.key === 'Enter' && !submitBtn.disabled) {
            submitBtn.click();
        }
    };

    // Submit
    submitBtn.onclick = () => {
        const name = nameInput.value.trim().toLowerCase().replace(/\s+/g, '-');
        if (!name) return;
        createChannel(serverId, name, _createChannelType);
        modal.style.display = 'none';
    };

    // Cancel
    $('create-channel-cancel').onclick = () => {
        modal.style.display = 'none';
    };

    // Backdrop click
    modal.onclick = (e) => {
        if (e.target === modal) modal.style.display = 'none';
    };
}

// ===========================
// Helpers
// ===========================
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
}

function avatarHtml(avatarUrl, nickname) {
    if (avatarUrl) {
        return `<img src="${avatarUrl}" alt="" />`;
    }
    return (nickname || 'U').charAt(0).toUpperCase();
}

/**
 * Surgical DOM diff for lists keyed by peerId.
 * Instead of replacing innerHTML (which causes flicker), this:
 *   - Updates existing items' inner content if it changed
 *   - Adds new items that don't exist yet
 *   - Removes items that are no longer in the list
 *
 * @param {HTMLElement} container - Parent element
 * @param {Array} items - Array of objects with .peerId
 * @param {string} itemClass - CSS class for each child div
 * @param {Function} renderInner - (item) => innerHTML string for the child
 */
function diffChildList(container, items, itemClass, renderInner) {
    const existingById = new Map();
    // Collect existing children by peerId
    for (const child of container.children) {
        const pid = child.dataset?.peerId;
        if (pid) existingById.set(pid, child);
    }

    const incomingIds = new Set(items.map((m) => m.peerId));

    // Remove children no longer in the list
    for (const [pid, el] of existingById) {
        if (!incomingIds.has(pid)) {
            el.remove();
        }
    }

    // Add or update each item
    items.forEach((m) => {
        const existing = existingById.get(m.peerId);
        const newInner = renderInner(m);

        if (existing) {
            // Only update inner content if it actually changed (skip video elements)
            // Compare just the non-video parts
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = newInner;
            const newText = tempDiv.textContent;
            // Get text of existing, ignoring video
            const existingClone = existing.cloneNode(true);
            const vid = existingClone.querySelector('.voice-peer-video');
            if (vid) vid.remove();
            const existingText = existingClone.textContent;

            if (newText.trim() !== existingText.trim()) {
                // Preserve video element if present
                const video = existing.querySelector('.voice-peer-video');
                const hasVideoClass = existing.classList.contains('has-video');
                existing.innerHTML = newInner;
                if (video) {
                    existing.insertBefore(video, existing.firstChild);
                    existing.classList.add('has-video');
                }
            }
        } else {
            // Create new element
            const div = document.createElement('div');
            div.className = itemClass;
            div.dataset.peerId = m.peerId;
            div.innerHTML = newInner;
            container.appendChild(div);
        }
    });
}

// ===========================
// Members Sidebar (Right)
// ===========================
function renderMembers(serverId) {
    const sidebar = $('members-sidebar');
    const list = $('members-list');

    // Rely on the unified visibility function
    updateMembersSidebarVisibility();

    list.innerHTML = '<p class="empty-state">Loading...</p>';

    getMembers(serverId, (members) => {
        if (members.length === 0) {
            list.innerHTML = '<p class="empty-state">No members</p>';
        } else {
            // Remove empty-state / loading if present
            const emptyState = list.querySelector('.empty-state');
            if (emptyState) emptyState.remove();

            // Lazy Load / Virtualization Placeholder:
            // For now, limit rendering to 100 members to prevent DOM overload in large servers.
            const visibleMembers = members.slice(0, 100);

            diffChildList(list, visibleMembers, 'member-item', (m) => {
                const isMe = m.peerId === getPeerId();
                const btnHtml = !isMe ? `<button class="btn-icon-small btn-dm" title="Message" data-peer-id="${m.peerId}">💬</button>` : '';

                return `
                    <div class="member-avatar">${avatarHtml(m.avatar, m.nickname)}</div>
                    <div class="member-name">${escapeHtml(m.nickname)}${isMe ? ' (You)' : ''}</div>
                    ${btnHtml}
                `;
            });

            // Update colors async
            list.querySelectorAll('.member-item').forEach(el => {
                const pid = el.dataset.peerId;
                if (!pid) return;

                getMemberPermissions(serverId, pid).then(perms => {
                    if (perms && perms.color) {
                        const nameEl = el.querySelector('.member-name');
                        if (nameEl) nameEl.style.color = perms.color;
                    }
                });
            });

            // Re-attach event listeners for DM buttons
            list.querySelectorAll('.btn-dm').forEach(btn => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    console.log('Starting DM with', btn.dataset.peerId);
                    startDM(btn.dataset.peerId);
                };
            });
        }
    });
}

// ===========================
// Message Rendering
// ===========================
// ===========================
// Message Rendering
// ===========================
let _pendingImage = null;

function renderMessages(messages) {
    const container = $('chat-messages');
    const wasAtBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight < 60;

    // Map existing elements by ID
    const existingElements = new Map();
    Array.from(container.children).forEach(el => {
        if (el.dataset.id) existingElements.set(el.dataset.id, el);
    });

    // Create a fragment for better performance
    const fragment = document.createDocumentFragment();

    messages.forEach(msg => {
        let div = existingElements.get(msg.id);

        if (!div) {
            div = createMessageElement(msg);
        } else {
            // Optional: Update content if needed (e.g. for edits), currently not implemented
        }

        // Append to fragment (moves it if already in DOM, effectively reordering)
        fragment.appendChild(div);
    });

    container.appendChild(fragment);

    // Scroll to bottom if we were already there
    if (wasAtBottom) {
        container.scrollTop = container.scrollHeight;
    }
}

function formatTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();

    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return isToday ? `Today at ${time}` : `${d.toLocaleDateString()} ${time}`;
}


// ===========================
// Voice Callbacks
// ===========================
function setupVoiceCallbacks() {
    // We no longer render from onPeersChanged — watchVoiceMembers handles it
    // with proper nicknames. This just logs for debugging.
    onPeersChanged((peers) => {
        console.log(`[Voice] Peers changed: ${peers.length} connected`);
    });

    onMuteStateChanged(({ muted, deafened }) => {
        const muteBtn = $('voice-mute-btn');
        const deafenBtn = $('voice-deafen-btn');

        muteBtn.classList.toggle('active', muted);
        deafenBtn.classList.toggle('active', deafened);
    });

    // Speaking indicator — toggle .speaking class on voice peer avatars
    onSpeakingChanged((peerId, speaking) => {
        // Main voice area cards
        const cards = document.querySelectorAll('.voice-peer-card');
        cards.forEach((card) => {
            if (card.dataset.peerId === peerId) {
                card.querySelector('.voice-peer-avatar')?.classList.toggle('speaking', speaking);
            }
        });

        // Sidebar mini voice user avatars
        const miniCards = document.querySelectorAll('.voice-channel-user');
        miniCards.forEach((card) => {
            if (card.dataset.peerId === peerId) {
                card.querySelector('.voice-channel-user-avatar')?.classList.toggle('speaking', speaking);
            }
        });
    });

    // Video stream — store in map and render
    onVideoStream((peerId, stream) => {
        if (stream) {
            _activeVideoStreams.set(peerId, stream);
        } else {
            _activeVideoStreams.delete(peerId);
        }
        reattachVideos();
    });
}

// Active video streams that need to survive re-renders
const _activeVideoStreams = new Map();

function reattachVideos() {
    const cards = document.querySelectorAll('.voice-peer-card');
    cards.forEach((card) => {
        const peerId = card.dataset.peerId;
        const stream = _activeVideoStreams.get(peerId);

        // Remove stale video if stream is gone
        const existingVideo = card.querySelector('.voice-peer-video');
        if (!stream) {
            if (existingVideo) {
                existingVideo.srcObject = null;
                existingVideo.remove();
                card.classList.remove('has-video');
            }
            return;
        }

        // Check if the video track is still live
        const videoTracks = stream.getVideoTracks();
        if (videoTracks.length === 0 || videoTracks[0].readyState === 'ended') {
            _activeVideoStreams.delete(peerId);
            if (existingVideo) {
                existingVideo.srcObject = null;
                existingVideo.remove();
                card.classList.remove('has-video');
            }
            return;
        }

        // Already has a working video — skip
        if (existingVideo && existingVideo.srcObject === stream) return;

        // Remove old video if any
        if (existingVideo) {
            existingVideo.srcObject = null;
            existingVideo.remove();
        }

        // Create and insert video element
        const video = document.createElement('video');
        video.className = 'voice-peer-video';
        video.autoplay = true;
        video.playsInline = true;
        video.muted = (peerId === getPeerId());
        video.srcObject = stream;
        card.insertBefore(video, card.firstChild);
        card.classList.add('has-video');
    });
}

// ===========================
// Event Listeners
// ===========================
function setupEventListeners() {
    // Logout
    $('logout-btn').addEventListener('click', (e) => {
        e.stopPropagation(); // Don't trigger user-bar click
        cleanupVoiceOnLogout();
        logout();
        clearServerCache(); // Clear local server list
        $('main-app').style.display = 'none';
        window.location.reload();
    });

    // User settings — click user bar (but not logout button)
    $('user-bar').addEventListener('click', (e) => {
        if (e.target.closest('#logout-btn')) return;
        openUserSettings();
    });

    // Send message
    $('chat-send-btn').addEventListener('click', handleSendMessage);
    $('chat-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleSendMessage();
    });

    // Members Toggle (Header Button - Expand)
    const membersToggle = $('members-toggle-btn');
    if (membersToggle) {
        membersToggle.addEventListener('click', toggleMembersSidebar);
    }

    // Members Close (Sidebar Button - Collapse)
    const membersClose = $('members-close-btn');
    if (membersClose) {
        membersClose.addEventListener('click', toggleMembersSidebar);
    }

    // File Attachment
    const fileInput = $('chat-file-input');
    $('chat-attach-btn').addEventListener('click', () => {
        fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            alert('Image too large (max 5MB)');
            fileInput.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                // Resize/Compress
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                const MAX_HEIGHT = 800;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                const dataUri = canvas.toDataURL('image/jpeg', 0.85);

                // Show preview
                _pendingImage = dataUri;
                const previewImg = $('preview-img');
                const previewContainer = $('chat-upload-preview');
                previewImg.src = dataUri;
                previewContainer.style.display = 'flex';
                $('chat-input').focus();
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });

    // Remove pending image
    $('preview-remove-btn').addEventListener('click', clearPendingUpload);


    // Window Controls
    if (window.electronAPI) {
        $('win-min').addEventListener('click', () => window.electronAPI.minimize());
        $('win-max').addEventListener('click', () => window.electronAPI.maximize());
        $('win-close').addEventListener('click', () => window.electronAPI.close());
    }

    // Add server popup
    $('add-server-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const popup = $('add-server-popup');
        const btn = $('add-server-btn');
        const rect = btn.getBoundingClientRect();

        // Default position (to the right of the button)
        popup.style.left = rect.right + 12 + 'px';
        popup.style.display = 'block'; // Show first to measure height

        // Smart vertical positioning
        const popupHeight = popup.offsetHeight;
        const windowHeight = window.innerHeight;

        // If popup would go off-screen bottom, align bottom with button bottom
        if (rect.top + popupHeight > windowHeight - 10) {
            popup.style.top = (rect.bottom - popupHeight) + 'px';
        } else {
            // Otherwise align top with button top
            popup.style.top = rect.top + 'px';
        }
    });

    document.addEventListener('click', () => {
        $('add-server-popup').style.display = 'none';
    });

    $('add-server-popup').addEventListener('click', (e) => e.stopPropagation());

    // Mobile Menu Logic
    const toggleMobileMenu = () => {
        document.body.classList.toggle('mobile-menu-open');
    };

    // Buttons
    const mobBtn = $('mobile-menu-btn');
    if (mobBtn) mobBtn.addEventListener('click', toggleMobileMenu);

    const mobBtnWelcome = $('mobile-menu-btn-welcome');
    if (mobBtnWelcome) mobBtnWelcome.addEventListener('click', toggleMobileMenu);

    // Overlay
    const overlay = $('mobile-menu-overlay');
    if (overlay) overlay.addEventListener('click', () => {
        document.body.classList.remove('mobile-menu-open');
    });

    // Close menu when a server is selected
    // (We'll hook into selectServer logic or just add a listener to the server list?)
    // Easier to add it to the server icons creation, or just broad delegation.
    $('server-list').addEventListener('click', (e) => {
        if (e.target.closest('.server-icon')) {
            // Keep menu open? No, typically on Discord mobile, changing server keeps sidebar open.
            // But changing channel closes it.
        }
    });

    // Close menu when a channel is selected
    $('channel-list').addEventListener('click', (e) => {
        if (e.target.closest('.channel-item')) {
            document.body.classList.remove('mobile-menu-open');
        }
    });

    // Create server
    $('popup-create-btn').addEventListener('click', () => {
        $('add-server-popup').style.display = 'none';
        showCreateServerModal();
    });

    // Join server
    $('popup-join-btn').addEventListener('click', () => {
        $('add-server-popup').style.display = 'none';
        showJoinServerModal();
    });

    // Invite button
    $('invite-btn').addEventListener('click', () => {
        if (currentInviteCode) {
            showInviteModal(currentInviteCode);
        }
    });

    // Server settings button
    $('server-settings-btn').addEventListener('click', async () => {
        const server = await getServer(currentServerId);
        const perms = await getMemberPermissions(currentServerId, getPeerId());

        // Allow if Owner OR Admin
        if (server && (server.ownerId === getPeerId() || perms.isAdmin)) {
            openServerSettings(server, perms.isAdmin);
        }
    });

    // Voice controls
    $('voice-mute-btn').addEventListener('click', () => toggleMute());
    $('voice-deafen-btn').addEventListener('click', () => toggleDeafen());
    $('voice-camera-btn').addEventListener('click', async () => {
        const on = await toggleCamera();
        $('voice-camera-btn').classList.toggle('camera-active', on);
    });
    $('voice-disconnect-btn').addEventListener('click', () => {
        leaveVoiceChannel();
        $('voice-status-bar').style.display = 'none';
        $('voice-camera-btn').classList.remove('camera-active');
        _activeVideoStreams.clear();

        // Reset voice area if currently viewing it
        if (currentChannelType === 'voice') {
            const joinBtn = $('voice-join-btn');
            joinBtn.textContent = 'Join Voice';
            joinBtn.disabled = false;
        }

        const voicePeers = $('voice-peers');
        voicePeers.innerHTML = '<p class="empty-state">No one else is here yet</p>';
    });

    // Create server modal
    const csInput = $('server-name-input');
    const csSubmit = $('create-server-submit');
    const csCancel = $('create-server-cancel');

    csInput.addEventListener('input', () => {
        csSubmit.disabled = csInput.value.trim().length < 2;
    });

    csSubmit.addEventListener('click', async () => {
        const name = csInput.value.trim();
        if (name.length < 2) return;

        const { serverId, inviteCode } = createServer(name);
        $('create-server-modal').style.display = 'none';
        csInput.value = '';
        csSubmit.disabled = true;

        await refreshServers();
        selectServer(serverId);

        // Show invite modal
        showInviteModal(inviteCode);
    });

    csCancel.addEventListener('click', () => {
        $('create-server-modal').style.display = 'none';
        csInput.value = '';
        csSubmit.disabled = true;
    });

    csInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !csSubmit.disabled) csSubmit.click();
    });

    // Join server modal
    const jsInput = $('invite-code-input');
    const jsSubmit = $('join-server-submit');
    const jsCancel = $('join-server-cancel');
    const jsError = $('join-error');

    jsInput.addEventListener('input', () => {
        jsSubmit.disabled = jsInput.value.trim().length < 4;
        jsError.style.display = 'none';
    });

    jsSubmit.addEventListener('click', async () => {
        const code = jsInput.value.trim();
        if (code.length < 4) return;

        jsSubmit.textContent = 'Joining...';
        jsSubmit.disabled = true;

        const result = await joinServer(code);
        if (result) {
            $('join-server-modal').style.display = 'none';
            jsInput.value = '';
            jsSubmit.textContent = 'Join';
            jsSubmit.disabled = true;
            jsError.style.display = 'none';

            await refreshServers();
            selectServer(result.serverId);
        } else {
            jsError.textContent = 'Invalid invite code. Please try again.';
            jsError.style.display = 'block';
            jsSubmit.textContent = 'Join';
            jsSubmit.disabled = false;
        }
    });

    jsCancel.addEventListener('click', () => {
        $('join-server-modal').style.display = 'none';
        jsInput.value = '';
        jsSubmit.disabled = true;
        jsError.style.display = 'none';
    });

    jsInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !jsSubmit.disabled) jsSubmit.click();
    });

    // Invite modal
    $('copy-invite-btn').addEventListener('click', () => {
        const code = $('invite-code-text').textContent;
        navigator.clipboard.writeText(code).then(() => {
            $('copied-feedback').style.display = 'block';
            setTimeout(() => {
                $('copied-feedback').style.display = 'none';
            }, 2000);
        });
    });

    $('invite-modal-close').addEventListener('click', () => {
        $('invite-modal').style.display = 'none';
    });

    // Close modals on overlay click
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.style.display = 'none';
            }
        });
    });

    // Close modals on Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-overlay').forEach((overlay) => {
                overlay.style.display = 'none';
            });
            $('add-server-popup').style.display = 'none';
        }
    });
}

// ===========================
// User Settings
// ===========================
let _pendingAvatar = null;
let _pendingAvatarColor = null;

function openUserSettings() {
    const modal = $('user-settings-modal');
    const nicknameInput = $('settings-nickname');
    const preview = $('settings-avatar-preview');
    const removeBtn = $('avatar-remove-btn');

    const currentNickname = getNickname();
    const currentAvatar = getAvatar();

    nicknameInput.value = currentNickname;
    _pendingAvatar = currentAvatar || null;
    _pendingAvatarColor = null;

    // Render avatar preview
    renderAvatarPreview(preview, currentNickname, currentAvatar);
    removeBtn.style.display = currentAvatar ? 'inline-block' : 'none';

    // Color picker
    const colorPicker = $('avatar-color-picker');
    colorPicker.querySelectorAll('.avatar-color-option').forEach((btn) => {
        btn.classList.remove('active');
        btn.onclick = () => {
            colorPicker.querySelectorAll('.avatar-color-option').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            _pendingAvatar = null;
            _pendingAvatarColor = btn.dataset.color;
            preview.innerHTML = nicknameInput.value.trim().charAt(0).toUpperCase() || 'U';
            preview.style.background = btn.dataset.color;
            removeBtn.style.display = 'none';
        };
    });

    // File upload
    const fileInput = $('avatar-upload');
    fileInput.value = '';
    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            alert('Image must be under 2MB');
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            // Resize to 128x128
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 128;
                canvas.height = 128;
                const ctx = canvas.getContext('2d');

                // Center crop
                const size = Math.min(img.width, img.height);
                const sx = (img.width - size) / 2;
                const sy = (img.height - size) / 2;
                ctx.drawImage(img, sx, sy, size, size, 0, 0, 128, 128);

                const dataUri = canvas.toDataURL('image/jpeg', 0.8);
                _pendingAvatar = dataUri;
                _pendingAvatarColor = null;

                preview.innerHTML = `<img src="${dataUri}" alt="" />`;
                preview.style.background = 'none';
                removeBtn.style.display = 'inline-block';

                // Deselect color
                colorPicker.querySelectorAll('.avatar-color-option').forEach((b) => b.classList.remove('active'));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    };

    // Remove avatar
    removeBtn.onclick = () => {
        _pendingAvatar = null;
        _pendingAvatarColor = null;
        renderAvatarPreview(preview, nicknameInput.value.trim(), '');
        removeBtn.style.display = 'none';
        colorPicker.querySelectorAll('.avatar-color-option').forEach((b) => b.classList.remove('active'));
    };

    // Update preview initial when nickname changes
    nicknameInput.oninput = () => {
        if (!_pendingAvatar) {
            const initial = nicknameInput.value.trim().charAt(0).toUpperCase() || 'U';
            preview.textContent = initial;
        }
    };

    // Save
    $('settings-save').onclick = () => {
        const newName = nicknameInput.value.trim();
        if (newName) {
            setNickname(newName);
        }
        setAvatar(_pendingAvatar || '');
        updateUserBar();
        // Sync profile to all joined servers' member lists
        updateMemberProfile();
        modal.style.display = 'none';
    };

    // Cancel
    $('settings-cancel').onclick = () => {
        modal.style.display = 'none';
    };

    // Backdrop
    modal.onclick = (e) => {
        if (e.target === modal) modal.style.display = 'none';
    };

    modal.style.display = 'flex';
    setTimeout(() => nicknameInput.focus(), 100);

    // Tab switching
    // Tab switching helper
    // Tab switching helper
    // Tab switching
    const tabs = [$('tab-profile'), $('tab-network'), $('tab-voice-video'), $('tab-privacy'), $('tab-appearance')];
    const panels = [$('settings-profile-panel'), $('settings-network-panel'), $('settings-voice-panel'), $('settings-privacy-panel'), $('settings-appearance-panel')];

    function activateTab(index) {
        tabs.forEach((t, i) => {
            if (t) t.classList.toggle('active', i === index);
        });
        panels.forEach((p, i) => {
            if (p) p.style.display = i === index ? 'block' : 'none';
        });

        // Specific actions
        if (index === 0) $('settings-save').style.display = 'block'; // Profile
        else $('settings-save').style.display = 'none';

        if (index === 1) renderNetworkSettings(); // Network

        // Appearance
        if (index === 4) {
            const current = _currentTheme || '';
            document.querySelectorAll('.theme-option').forEach(btn => {
                if (btn.dataset.theme === current) {
                    btn.style.borderColor = 'var(--text-primary)';
                }
            });
        }
    }

    tabs.forEach((t, i) => {
        if (t) t.onclick = () => activateTab(i);
    });

    activateTab(0); // Default to profile
}

// Network Settings Logic


function renderNetworkSettings() {
    const list = $('network-host-list');
    if (!list) return;
    list.innerHTML = '';

    // Unified Tunnel/Connection Status UI
    const tunnelDiv = document.createElement('div');
    tunnelDiv.id = 'tunnel-status-display';
    tunnelDiv.style.padding = '10px';
    tunnelDiv.style.background = 'rgba(255,255,255,0.05)';
    tunnelDiv.style.borderRadius = '8px';
    tunnelDiv.style.marginBottom = '20px';

    const isHost = !!window.electronAPI;
    const activeUrl = currentConnectUrl && currentConnectUrl.includes('loca.lt') ? currentConnectUrl : null;

    // Peer Stats
    const peerCount = Object.keys(gun._.opt.peers || {}).length;
    const peerStatusHtml = `<div style="font-size:0.8em;opacity:0.6;margin-top:4px;">Connected Relays: ${peerCount}</div>`;

    if (activeUrl) {
        tunnelDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:5px;">Public Server Status</div>
            <div style="display:flex;align-items:center;gap:8px;">
                <div style="color:#4caf50;font-weight:bold;">${isHost ? 'HOSTING' : 'CONNECTED'}</div>
                <div style="width:8px;height:8px;background:#4caf50;border-radius:50%;box-shadow:0 0 5px #4caf50;"></div>
            </div>
            <div style="font-size:0.9em;color:#aaa;margin-top:4px;word-break:break-all;">
                <a href="${activeUrl}" target="_blank" style="color:#4caf50;">${activeUrl}</a>
            </div>
            ${peerStatusHtml}
            ${!isHost ? `
            <button id="test-connection-btn" class="btn-secondary btn-small" style="margin-top:8px;width:100%;">Test Connection</button>
            <div id="connection-test-result" style="font-size:0.8em;margin-top:4px;display:none;"></div>
            ` : ''}
        `;
    } else {
        tunnelDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:5px;">Public Server Status</div>
            <div style="color:#ff9800;">${isHost ? 'STARTING...' : 'CONNECTING...'}</div>
            <div style="font-size:0.9em;opacity:0.7;">Initialising connection...</div>
            ${peerStatusHtml}
        `;
    }
    list.appendChild(tunnelDiv);

    // Test Connection Logic (Mobile Only)
    if (activeUrl && !isHost) {
        const testBtn = tunnelDiv.querySelector('#test-connection-btn');
        const testRes = tunnelDiv.querySelector('#connection-test-result');
        testBtn.onclick = async () => {
            testBtn.disabled = true;
            testBtn.innerText = 'Testing...';
            testRes.style.display = 'block';
            testRes.innerText = 'Pinging server...';
            testRes.style.color = '#aaa';

            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 15000);

                const response = await fetch(activeUrl, {
                    method: 'GET',
                    signal: controller.signal,
                    headers: { 'Bypass-Tunnel-Reminder': 'true' }
                });
                clearTimeout(timeoutId);

                const text = await response.text();
                if (text.includes('localtunnel') && text.includes('reminder')) {
                    testRes.innerText = '❌ Blocked by Localtunnel Warning Page. Click the link above to open in browser & bypass.';
                    testRes.style.color = '#ff5252';
                } else if (response.ok || response.status === 404) {
                    testRes.innerText = '✅ Server Reachable! (Status: ' + response.status + ')';
                    testRes.style.color = '#4caf50';
                } else {
                    testRes.innerText = '⚠️ Server Error: ' + response.status;
                    testRes.style.color = '#ff9800';
                }
            } catch (err) {
                console.error(err);
                if (err.name === 'AbortError') {
                    testRes.innerText = '❌ Timed Out (15s). Server is slow or blocked. Try opening the link above in your browser.';
                } else {
                    testRes.innerText = '❌ Unreachable. ' + err.name + ': ' + err.message;
                }
                testRes.style.color = '#ff5252';
            } finally {
                testBtn.disabled = false;
                testBtn.innerText = 'Test Connection';
            }
        };
    }

    // Refresh Peer Stats Interval
    const peerInterval = setInterval(() => {
        if (!document.getElementById('tunnel-status-display')) {
            clearInterval(peerInterval);
            return;
        }
        const pc = Object.keys(gun._.opt.peers || {}).length;
        // Updating innerHTML is messy if user is interacting, usually we target an element.
        // But since it's just a stat line, we can try to find it.
        // For now, only update on full re-render or let it be static until refresh.
    }, 5000);


    // P2P Mesh UI
    const configDiv = document.createElement('div');
    configDiv.style.marginBottom = '20px';
    configDiv.style.padding = '10px';
    configDiv.style.background = 'rgba(255,255,255,0.05)';
    configDiv.style.borderRadius = '8px';
    configDiv.innerHTML = `
        <div style="font-weight:bold;margin-bottom:8px;">Global Mesh Network 🌐</div>
        <div style="font-size:0.8em;opacity:0.7;margin-bottom:8px;">
            You are connected to the decentralized swarm. No servers required.
        </div>
        
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <div style="font-size:0.9em;font-weight:bold;">Room:</div>
            <div style="font-family:monospace;background:#222;padding:4px 8px;border-radius:4px;font-size:0.9em;">
                ${localStorage.getItem('gnode_room_id') || 'gnode-global-v1'}
            </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div style="font-size:0.9em;">Peers:</div>
            <div id="mesh-peer-count" style="color:#aaa;font-weight:bold;">0 Peers Connected</div>
        </div>

        <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:12px;">
            <div style="font-size:0.8em;margin-bottom:4px;">Switch Room (Private Chat):</div>
            <div style="display:flex;gap:8px;">
                <input type="text" id="mesh-room-input" placeholder="Enter Room Name" style="padding:6px;border-radius:4px;border:1px solid #444;background:#111;color:#fff;flex:1;">
                <button id="mesh-join-btn" class="btn-primary" style="width:auto;padding:6px 12px;">Join</button>
            </div>
        </div>
    `;

    // Only append if we have a list container (Settings View)
    if (list) {
        list.appendChild(configDiv);

        const joinBtn = configDiv.querySelector('#mesh-join-btn');
        const input = configDiv.querySelector('#mesh-room-input');

        if (joinBtn) {
            joinBtn.onclick = () => {
                const room = input.value.trim();
                if (room) {
                    if (confirm(`Switch network to "${room}"? App will reload.`)) {
                        localStorage.setItem('gnode_room_id', room);
                        window.location.reload();
                    }
                }
            };
        }
    }

    const { default: defaults, custom, local } = getPeerLists();

    const renderRow = (url, type) => {
        const div = document.createElement('div');
        div.className = 'role-item';
        div.style.display = 'flex';
        div.style.justifyContent = 'space-between';
        div.style.alignItems = 'center';
        div.style.padding = '8px';
        div.style.marginBottom = '4px';
        div.style.background = 'rgba(255,255,255,0.05)';
        div.style.borderRadius = '4px';

        const label = document.createElement('span');
        label.textContent = url;
        if (type === 'local') label.innerHTML += ' <span style="opacity:0.5; font-size:0.8em;">(Local)</span>';
        if (type === 'default') label.innerHTML += ' <span style="opacity:0.5; font-size:0.8em;">(Default)</span>';

        div.appendChild(label);

        if (type === 'custom') {
            const del = document.createElement('button');
            del.className = 'btn-icon-secondary btn-danger-text';
            del.innerHTML = '✕';
            del.style.padding = '4px 8px';
            del.onclick = () => {
                if (confirm(`Remove peer ${url}?`)) removePeer(url);
            };
            div.appendChild(del);
        }

        list.appendChild(div);
    };

    renderRow(local, 'local');
    custom.forEach(u => renderRow(u, 'custom'));
    defaults.forEach(u => renderRow(u, 'default'));

    const input = $('network-peer-input');
    const addBtn = $('network-add-peer-btn');

    if (addBtn) {
        addBtn.onclick = () => {
            const url = input.value.trim();
            if (!url) return;
            if (!url.startsWith('http')) {
                alert('URL must start with http:// or https://');
                return;
            }
            addPeer(url);
            input.value = '';
        };
    }
}



$('tab-profile').onclick = () => activateTab(0);

$('tab-voice-video').onclick = async () => {
    activateTab(1);
    await loadAudioDevices();
};

$('tab-privacy').onclick = () => activateTab(2);

$('tab-appearance').onclick = () => activateTab(3);

// Theme Selection Logic
document.querySelectorAll('.theme-option').forEach(btn => {
    btn.onclick = () => {
        const theme = btn.dataset.theme;
        setTheme(theme);
        // Visual feedback
        document.querySelectorAll('.theme-option').forEach(b => {
            b.style.border = '2px solid transparent';
            if (b.dataset.theme === 'midnight') b.style.borderColor = '#333';
            if (b.dataset.theme === '') b.style.borderColor = 'var(--accent)';
            if (b.dataset.theme === 'forest') b.style.borderColor = '#2e8b57';
            if (b.dataset.theme === 'sunset') b.style.borderColor = '#ff6b6b';
            if (b.dataset.theme === 'space') b.style.borderColor = '#9b59b6';
            b.style.transform = 'scale(1)';
        });
        btn.style.border = '2px solid var(--accent)';
        btn.style.transform = 'scale(1.05)';
    };
});

// Privacy Toggle Logic
const privacyToggle = $('privacy-mode-toggle');
privacyToggle.checked = isPrivacyMode;
privacyToggle.onchange = () => {
    const newValue = privacyToggle.checked;
    if (confirm(`Change Privacy Mode to ${newValue ? 'ENABLED' : 'DISABLED'}? \n\nApp will restart to apply changes.`)) {
        localStorage.setItem('dd_privacy_mode', newValue);
        location.reload();
    } else {
    }
};

async function loadAudioDevices() {
    const { inputs, outputs } = await getAudioDevices();
    const inputSelect = $('audio-input-select');
    const outputSelect = $('audio-output-select');

    // Clear
    inputSelect.innerHTML = '';
    outputSelect.innerHTML = '';

    // Stored prefs
    const savedInput = localStorage.getItem('dd_audio_input');
    const savedOutput = localStorage.getItem('dd_audio_output');

    // Populate Inputs
    inputs.forEach(device => {
        const opt = document.createElement('option');
        opt.value = device.deviceId;
        opt.text = device.label || `Microphone ${inputSelect.length + 1}`;
        if (savedInput === device.deviceId) opt.selected = true;
        inputSelect.appendChild(opt);
    });

    // Populate Outputs
    outputs.forEach(device => {
        const opt = document.createElement('option');
        opt.value = device.deviceId;
        opt.text = device.label || `Speaker ${outputSelect.length + 1}`;
        if (savedOutput === device.deviceId) opt.selected = true;
        outputSelect.appendChild(opt);
    });

    // Fallback if supported but empty (permissions issue usually resolved by getAudioDevices logic)
    if (outputs.length === 0) {
        const opt = document.createElement('option');
        opt.text = "Default / Not Supported";
        outputSelect.appendChild(opt);
        outputSelect.disabled = true;
    }

    // Listeners
    inputSelect.onchange = async () => {
        const deviceId = inputSelect.value;
        localStorage.setItem('dd_audio_input', deviceId);
        try {
            await setAudioInputDevice(deviceId);
            console.log('Switched input to', deviceId);
        } catch (e) {
            console.error('Failed to switch input', e);
            alert('Could not switch microphone.');
        }
    };

    outputSelect.onchange = async () => {
        const deviceId = outputSelect.value;
        localStorage.setItem('dd_audio_output', deviceId);
        setAudioOutputDevice(deviceId);
    };
}

function renderAvatarPreview(el, nickname, avatarUrl) {
    if (avatarUrl) {
        el.innerHTML = `<img src="${avatarUrl}" alt="" />`;
        el.style.background = 'none';
    } else {
        el.innerHTML = '';
        el.textContent = (nickname || 'U').charAt(0).toUpperCase();
        el.style.background = '';
    }
}

// ===========================
// Server Settings
// ===========================
let _pendingServerIcon = null;

function openServerSettings(server, isAdmin = false) {
    const modal = $('server-settings-modal');
    $('server-settings-modal').style.display = 'flex';
    const nameInput = $('server-settings-name');
    const preview = $('server-icon-preview');
    const removeBtn = $('server-icon-remove-btn');

    nameInput.value = server.name || '';
    _pendingServerIcon = server.icon || null;

    renderAvatarPreview(preview, server.name, _pendingServerIcon);
    removeBtn.style.display = _pendingServerIcon ? 'inline-block' : 'none';

    // Delete Button Logic
    const deleteBtn = $('server-delete-btn');
    // Only show if Owner or Admin. 
    // In index.html it is visible by default, so we MUST hide it if not authorized.
    // However, the check before calling this function ensures only authorized users get here.
    // But let's be safe.
    if (server.ownerId === getPeerId() || isAdmin) {
        deleteBtn.style.display = 'block';
        deleteBtn.disabled = false;
        deleteBtn.textContent = 'Delete Server';
        deleteBtn.onclick = () => {
            showConfirmModal(
                'Delete Server?',
                `Are you sure you want to delete ${server.name}? This cannot be undone.`,
                async () => {
                    try {
                        console.log('[App] Deleting server:', server);
                        if (!server.serverId) throw new Error('Server ID is missing');

                        await deleteServer(server.serverId);
                        // Force deep reload
                        window.location.href = window.location.href;
                        window.location.reload();
                    } catch (e) {
                        alert('Error deleting server: ' + e.message);
                        window.location.reload();
                    }
                }
            );
        };
    } else {
        deleteBtn.style.display = 'none';
    }

    // Icon upload
    const fileInput = $('server-icon-upload');
    fileInput.value = '';
    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 128;
                canvas.height = 128;
                const ctx = canvas.getContext('2d');

                const size = Math.min(img.width, img.height);
                const sx = (img.width - size) / 2;
                const sy = (img.height - size) / 2;
                ctx.drawImage(img, sx, sy, size, size, 0, 0, 128, 128);

                const dataUri = canvas.toDataURL('image/jpeg', 0.8);
                _pendingServerIcon = dataUri;

                preview.innerHTML = `<img src="${dataUri}" alt="" />`;
                preview.style.background = 'none';
                removeBtn.style.display = 'inline-block';
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    };

    // Remove icon
    removeBtn.onclick = () => {
        _pendingServerIcon = null;
        renderAvatarPreview(preview, nameInput.value, '');
        removeBtn.style.display = 'none';
    };

    // Update preview on name change
    nameInput.oninput = () => {
        if (!_pendingServerIcon) {
            const initial = nameInput.value.trim().charAt(0).toUpperCase() || 'S';
            preview.textContent = initial;
        }
    };

    // Save
    const saveBtn = $('server-settings-save');
    saveBtn.onclick = () => {
        const newName = nameInput.value.trim();
        if (!newName) return;

        updateServer(currentServerId, {
            name: newName,
            icon: _pendingServerIcon || '',
        });

        // Update local UI immediately
        $('server-name-display').textContent = newName;
        // Refresh list to show new icon/name
        setTimeout(refreshServers, 500);

        modal.style.display = 'none';
    };

    // Cancel
    const cancelBtn = $('server-settings-cancel');
    cancelBtn.onclick = () => {
        modal.style.display = 'none';
    };

    modal.onclick = (e) => {
        if (e.target === modal) modal.style.display = 'none';
    };

    modal.style.display = 'flex';

    // Role Management
    const tabOverview = $('server-tab-overview');
    const tabRoles = $('server-tab-roles');
    const tabMembers = $('server-tab-members');

    const panelOverview = $('server-overview-panel');
    const panelRoles = $('server-roles-panel');
    const panelMembers = $('server-members-panel');

    function switchTab(tab) {
        // Reset
        [tabOverview, tabRoles, tabMembers].forEach(t => t.classList.remove('active'));
        [panelOverview, panelRoles, panelMembers].forEach(p => p.style.display = 'none');

        tab.classList.add('active');
        if (tab === tabOverview) panelOverview.style.display = 'block';
        if (tab === tabRoles) {
            panelRoles.style.display = 'block';
            renderRolesList(currentServerId);
        }
        if (tab === tabMembers) {
            panelMembers.style.display = 'block';
            renderSettingsMembersList(currentServerId);
        }
    }

    tabOverview.onclick = () => switchTab(tabOverview);
    tabRoles.onclick = () => switchTab(tabRoles);
    tabMembers.onclick = () => switchTab(tabMembers);

    // Default to Overview tab when opening
    switchTab(tabOverview);

    $('create-role-btn').onclick = () => {
        openRoleEditor(currentServerId, null);
    };

    $('server-roles-close').onclick = () => {
        modal.style.display = 'none';
    };

    $('server-members-close').onclick = () => {
        modal.style.display = 'none';
    };
}

function renderSettingsMembersList(serverId) {
    const list = $('settings-members-list');
    list.innerHTML = '<div class="spinner"></div>';

    getMembers(serverId, (members) => {
        list.innerHTML = '';
        if (members.length === 0) {
            list.innerHTML = '<p class="empty-state">No members found.</p>';
            return;
        }

        members.forEach(m => {
            const item = document.createElement('div');
            item.className = 'role-item'; // Reuse styling

            const isMe = m.peerId === getPeerId();

            item.innerHTML = `
                <div class="role-info">
                    <div class="member-avatar">${avatarHtml(m.avatar, m.nickname)}</div>
                    <span class="role-name">${escapeHtml(m.nickname)}</span>
                    ${isMe ? '<span class="role-level-badge user">YOU</span>' : ''}
                </div>
                <div class="role-actions">
                    <button class="btn-secondary btn-small manage-roles-btn">Manage Roles</button>
                </div>
            `;

            item.querySelector('.manage-roles-btn').onclick = () => openMemberRoleManager(serverId, m);
            list.appendChild(item);
        });
    });
}

// ===============================
// User Profile Modal
// ===============================

const userProfileModal = $('user-profile-modal');
$('profile-close-btn').onclick = () => userProfileModal.style.display = 'none';
userProfileModal.onclick = (e) => {
    if (e.target === userProfileModal) userProfileModal.style.display = 'none';
};

async function openUserProfile(peerId, serverId) {
    userProfileModal.style.display = 'flex';

    const avatarEl = $('profile-avatar-display');
    const nickEl = $('profile-nickname-display');
    const idEl = $('profile-id-display');
    const rolesList = $('profile-roles-list');

    // Reset
    avatarEl.innerHTML = '';
    nickEl.textContent = 'Loading...';

    // Truncate ID for display
    const shortId = peerId.length > 20
        ? `${peerId.slice(0, 10)}...${peerId.slice(-8)}`
        : peerId;

    idEl.textContent = shortId;
    idEl.title = 'Click to copy User ID';
    idEl.style.cursor = 'pointer';
    idEl.onclick = () => {
        navigator.clipboard.writeText(peerId);
        const original = idEl.textContent;
        idEl.textContent = 'Copied!';
        setTimeout(() => idEl.textContent = original, 1500);
    };

    rolesList.innerHTML = '<div class="spinner"></div>';

    // 1. Get basic info (Nickname/Avatar)
    // If it's me
    if (peerId === getPeerId()) {
        nickEl.textContent = getNickname();
        avatarEl.innerHTML = avatarHtml(getAvatar(), getNickname());
    } else {
        // Try to find in cache or member list
        // For now we might not have a direct "getPeerInfo" without server context, 
        // but if we are clicking them, we likely have their data rendered somewhere.
        // We will fallback to a generic lookup or the data passed in if we refactor.
        // ACTUAL IMPLEMENTATION: We'll rely on the server member list if available.

        let found = false;
        if (serverId) {
            // This is a bit inefficient looking through DOM or memory, 
            // but we can try to get it from the graph if we had a direct method.
            // For this iteration, we will rely on what we can fetch from the server members path.
            gun.get('servers').get(serverId).get('members').get(peerId).once(data => {
                if (data) {
                    nickEl.textContent = data.nickname || 'Unknown';
                    avatarEl.innerHTML = avatarHtml(data.avatar, data.nickname);
                    found = true;
                }
            });
        }

        if (!found) {
            // Fallback if network is slow or not found immediately (will update when gun callback fires)
            nickEl.textContent = 'Unknown User';
            avatarEl.innerHTML = avatarHtml('', '?');
        }
    }

    // 2. Get Roles
    rolesList.innerHTML = ''; // clear spinner

    if (serverId) {
        const perms = await getMemberPermissions(serverId, peerId);

        if (perms.memberRoles && perms.memberRoles.length > 0) {
            perms.memberRoles.forEach(role => {
                const badge = document.createElement('div');
                badge.className = 'profile-role-badge';
                badge.innerHTML = `
                    <span class="profile-role-dot" style="background:${role.color}"></span>
                    <span>${escapeHtml(role.name)}</span>
                `;
                rolesList.appendChild(badge);
            });
        } else {
            rolesList.innerHTML = '<p class="hint-text" style="font-size:13px;">No roles assigned</p>';
        }
    } else {
        rolesList.innerHTML = '<p class="hint-text" style="font-size:13px;">Not in a server context</p>';
    }
}


// Expose to window for click handlers if needed or bind dynamically
window.openUserProfile = openUserProfile;

// Add global click delegation for user elements
document.addEventListener('click', (e) => {
    // 1. Chat Message Avatar/Name
    const msgAuthor = e.target.closest('.message-author') || e.target.closest('.message-avatar');
    if (msgAuthor) {
        const msgEl = msgAuthor.closest('.message');
        if (msgEl && currentServerId) {
            const authorId = msgEl.dataset.authorId;
            if (authorId) openUserProfile(authorId, currentServerId);
        }
    }

    // 2. Member List Item
    const memberItem = e.target.closest('.member-item');
    if (memberItem && currentServerId) {
        // We added onclick to the button, but not the whole row.
        // Let's ignore the button clicks
        if (e.target.closest('button')) return;

        const peerId = memberItem.dataset.peerId;
        if (peerId) openUserProfile(peerId, currentServerId);
    }

    // 3. Voice Card
    const voiceCard = e.target.closest('.voice-peer-card');
    if (voiceCard && currentServerId) {
        // Voice peers logic might be tricky if we don't have the ID.
        // renderVoiceUsers function needs to put data-peer-id on the card.
        const peerId = voiceCard.dataset.peerId;
        if (peerId) openUserProfile(peerId, currentServerId);
    }
});

function openMemberRoleManager(serverId, member) {
    const modal = $('member-roles-modal');
    const list = $('member-roles-list');
    $('member-roles-subtitle').textContent = `Manage roles for ${member.nickname}`;

    list.innerHTML = '<div class="spinner"></div>';

    // Get all roles
    getRoles(serverId, (roles) => {
        // Get member's current roles
        getMemberPermissions(serverId, member.peerId).then(perms => {
            list.innerHTML = '';

            if (roles.length === 0) {
                list.innerHTML = '<p class="empty-state">No roles defined in this server.</p>';
                return;
            }

            // Create a set of IDs the user has
            const memberRoleIds = new Set(perms.memberRoles.map(r => r.id));

            roles.forEach(role => {
                const item = document.createElement('label');
                item.className = 'role-checkbox-item';

                const isChecked = memberRoleIds.has(role.id);

                item.innerHTML = `
                    <input type="checkbox" ${isChecked ? 'checked' : ''}>
                    <div class="role-checkbox-label">
                        <span class="role-color-dot" style="background:${role.color}"></span>
                        <span>${escapeHtml(role.name)}</span>
                        <span class="role-level-badge ${role.level}">${role.level.toUpperCase()}</span>
                    </div>
                `;

                const checkbox = item.querySelector('input');
                checkbox.onchange = () => {
                    if (checkbox.checked) {
                        assignRole(serverId, member.peerId, role.id);
                    } else {
                        revokeRole(serverId, member.peerId, role.id);
                    }
                    // Refresh perms cache / UI?
                    // Since Gun is realtime, other clients update automatically.
                    // But we might want to update local 'perms' var if we needed it again.
                };

                list.appendChild(item);
            });
        });
    });

    $('member-roles-done').onclick = () => modal.style.display = 'none';
    modal.style.display = 'flex';
}

let _rolesUnsubscribe = null;

function renderRolesList(serverId) {
    const list = $('roles-list');
    list.innerHTML = '<div class="spinner"></div>';

    // Unsubscribe from previous updates if any
    if (_rolesUnsubscribe) {
        _rolesUnsubscribe();
        _rolesUnsubscribe = null;
    }

    _rolesUnsubscribe = getRoles(serverId, (roles) => {
        list.innerHTML = '';
        if (roles.length === 0) {
            list.innerHTML = '<p class="empty-state">No roles found.</p>';
            return;
        }

        roles.forEach((role, index) => {
            const item = document.createElement('div');
            item.className = 'role-item';
            item.style.borderColor = role.color;
            item.innerHTML = `
                <div class="role-info">
                    <span class="role-color-dot" style="background:${role.color}"></span>
                    <span class="role-name">${role.name}</span>
                    <span class="role-level-badge ${role.level}">${role.level.toUpperCase()}</span>
                </div>
                <div class="role-actions">
                    <button class="btn-icon-secondary up-btn" title="Move Up">↑</button>
                    <button class="btn-icon-secondary down-btn" title="Move Down">↓</button>
                    <button class="btn-icon-secondary edit-btn" title="Edit">✎</button>
                </div>
            `;

            // Edit
            item.querySelector('.edit-btn').onclick = () => openRoleEditor(serverId, role);

            // Reorder (simple priority swap for now)
            const upBtn = item.querySelector('.up-btn');
            const downBtn = item.querySelector('.down-btn');

            if (index === 0) upBtn.disabled = true;
            if (index === roles.length - 1) downBtn.disabled = true;

            upBtn.onclick = () => {
                const prevRole = roles[index - 1];
                // Swap priorities
                const p1 = role.priority || 0;
                const p2 = prevRole.priority || 0;
                // If same, bump one
                let newP1 = p2 + 1;
                let newP2 = p2;
                // Using a simpler logic: just swap their values if distinct, else bump
                // Real app should utilize a generic reorder helper
                updateRole(serverId, role.id, { priority: p2 + 1 });
                updateRole(serverId, prevRole.id, { priority: p1 - 1 });
                // Rerender happens via callback update usually, but we force refresh
                setTimeout(() => renderRolesList(serverId), 200);
            };

            downBtn.onclick = () => {
                const nextRole = roles[index + 1];
                const p1 = role.priority || 0;
                const p2 = nextRole.priority || 0;
                updateRole(serverId, role.id, { priority: p2 - 1 });
                updateRole(serverId, nextRole.id, { priority: p1 + 1 });
                setTimeout(() => renderRolesList(serverId), 200);
            };

            list.appendChild(item);
        });
    });
}

let _pendingRoleColor = '#99AAB5';

function openRoleEditor(serverId, role) {
    const modal = $('role-edit-modal');
    const nameInput = $('role-name-input');
    const customColor = $('role-custom-color');
    const deleteBtn = $('role-delete-btn');

    // Reset state
    nameInput.value = role ? role.name : '';
    _pendingRoleColor = role ? role.color : '#99AAB5';
    customColor.value = _pendingRoleColor;

    // Permissions
    const level = role ? role.level : 'user';
    document.querySelector(`input[name="role-perm"][value="${level}"]`).checked = true;

    // Color Picker
    const picker = $('role-color-picker');
    picker.querySelectorAll('.avatar-color-option').forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.color === _pendingRoleColor) btn.classList.add('active');

        btn.onclick = () => {
            picker.querySelectorAll('.avatar-color-option').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            _pendingRoleColor = btn.dataset.color;
            customColor.value = _pendingRoleColor;
        };
    });

    customColor.oninput = () => {
        _pendingRoleColor = customColor.value;
        picker.querySelectorAll('.avatar-color-option').forEach(b => b.classList.remove('active'));
    };

    // Actions
    deleteBtn.style.display = role ? 'block' : 'none';
    deleteBtn.onclick = () => {
        if (confirm('Delete this role?')) {
            deleteRole(serverId, role.id);
            modal.style.display = 'none';
            renderRolesList(serverId);
        }
    };

    $('role-save-btn').onclick = () => {
        const name = nameInput.value.trim();
        if (!name) return alert('Role name required');

        const level = document.querySelector('input[name="role-perm"]:checked').value;

        if (role) {
            updateRole(serverId, role.id, { name, color: _pendingRoleColor, level });
        } else {
            createRole(serverId, name, _pendingRoleColor, level);
        }

        modal.style.display = 'none';
        renderRolesList(serverId);
    };

    $('role-cancel-btn').onclick = () => modal.style.display = 'none';

    modal.style.display = 'flex';
}

// ===========================
// Actions
// ===========================
async function handleSendMessage() {
    const input = $('chat-input');
    const text = input.value.trim();

    if (!text && !_pendingImage) return;

    if (currentView === 'dm') {
        if (!currentChannelId) return; // No DM selected
        try {
            await sendDirectMessage(currentChannelId, text, _pendingImage);
        } catch (err) {
            alert('Failed to send DM: ' + err.message);
        }
    } else {
        if (!currentChannelId) return;
        sendMessage(currentServerId, currentChannelId, text, _pendingImage);
    }

    input.value = '';
    clearPendingUpload();
    input.focus();
}

function clearPendingUpload() {
    _pendingImage = null;
    $('chat-upload-preview').style.display = 'none';
    $('preview-img').src = '';
    $('chat-file-input').value = '';
}

// ===========================
// Auth Modal
// ===========================
function showAuthModal() {
    // Ensure all main areas are hidden
    $('main-app').style.display = 'none';

    const modal = $('auth-modal');
    modal.style.display = 'flex';

    // State
    const loginBtn = $('login-submit');
    const registerBtn = $('register-submit');
    const loginEmail = $('login-email');
    const loginPass = $('login-password');
    const regNick = $('register-nickname');
    const regEmail = $('register-email');
    const regPass = $('register-password');

    // Tabs
    $('tab-login').onclick = () => {
        $('tab-login').classList.add('active');
        $('tab-register').classList.remove('active');
        $('login-form').style.display = 'block';
        $('register-form').style.display = 'none';
    };

    $('tab-register').onclick = () => {
        $('tab-register').classList.add('active');
        $('tab-login').classList.remove('active');
        $('register-form').style.display = 'block';
        $('login-form').style.display = 'none';
    };

    // Validation (enable buttons)
    const validateLogin = () => {
        loginBtn.disabled = !loginEmail.value.trim() || !loginPass.value.trim();
    };
    loginEmail.oninput = validateLogin;
    loginPass.oninput = validateLogin;

    const validateReg = () => {
        registerBtn.disabled = !regNick.value.trim() || !regEmail.value.trim() || !regPass.value.trim();
    };
    regNick.oninput = validateReg;
    regEmail.oninput = validateReg;
    regPass.oninput = validateReg;

    // Enter Key Support
    const handleLoginEnter = (e) => {
        if (e.key === 'Enter' && !loginBtn.disabled) loginBtn.click();
    };
    loginEmail.onkeydown = handleLoginEnter;
    loginPass.onkeydown = handleLoginEnter;

    const handleRegEnter = (e) => {
        if (e.key === 'Enter' && !registerBtn.disabled) registerBtn.click();
    };
    regNick.onkeydown = handleRegEnter;
    regEmail.onkeydown = handleRegEnter;
    regPass.onkeydown = handleRegEnter;

    // Login Action
    loginBtn.onclick = async () => {
        const email = loginEmail.value.trim();
        const pass = loginPass.value.trim();

        loginBtn.disabled = true;
        loginBtn.textContent = 'Logging in...';
        $('login-error').style.display = 'none';

        try {
            const res = await login(email, pass);
            if (res.ok) {
                modal.style.display = 'none';
                init();
            } else {
                $('login-error').textContent = res.error || 'Login failed';
                $('login-error').style.display = 'block';
                loginBtn.disabled = false;
                loginBtn.textContent = 'Login';
            }
        } catch (err) {
            console.error(err);
            $('login-error').textContent = err.message;
            $('login-error').style.display = 'block';
            loginBtn.disabled = false;
            loginBtn.textContent = 'Login';
        }
    };

    // Register Action
    registerBtn.onclick = async () => {
        const nick = regNick.value.trim();
        const email = regEmail.value.trim();
        const pass = regPass.value.trim();

        registerBtn.disabled = true;
        registerBtn.textContent = 'Creating Account...';
        $('register-error').style.display = 'none';

        try {
            const res = await register(email, pass, nick);
            if (res.ok) {
                modal.style.display = 'none';
                init();
            } else {
                $('register-error').textContent = res.error || 'Registration failed';
                $('register-error').style.display = 'block';
                registerBtn.disabled = false;
                registerBtn.textContent = 'Create Account';
            }
        } catch (err) {
            console.error(err);
            $('register-error').textContent = err.message;
            $('register-error').style.display = 'block';
            registerBtn.disabled = false;
            registerBtn.textContent = 'Create Account';
        }
    };
}



function showCreateServerModal() {
    const input = $('server-name-input');
    const submit = $('create-server-submit');

    // Reset state explicitly
    input.value = '';
    input.disabled = false;
    submit.disabled = true;

    $('create-server-modal').style.display = 'flex';

    // Aggressive focus strategy
    input.focus();
    setTimeout(() => {
        input.focus();
        console.log('[CreateServer] Focused:', document.activeElement);
    }, 200);
}

function showJoinServerModal() {
    $('join-server-modal').style.display = 'flex';
    setTimeout(() => $('invite-code-input').focus(), 100);
}

function showInviteModal(code) {
    // Enhanced Invite Code: Append @URL if available
    let displayCode = code;
    if (currentConnectUrl) {
        displayCode = `${code}@${currentConnectUrl}`;
    }
    $('invite-code-text').textContent = displayCode;
    $('copied-feedback').style.display = 'none';
    $('invite-modal').style.display = 'flex';
}

// ===========================
// Start
// ===========================
init();

// ===========================
// Generic Confirm Modal
// ===========================
function showConfirmModal(title, message, onConfirm) {
    const modal = $('confirm-modal');
    if (!modal) return alert('Confirm modal missing in HTML');

    $('confirm-title').textContent = title || 'Are you sure?';
    $('confirm-message').textContent = message || 'This cannot be undone.';

    // Reset buttons
    const okBtn = $('confirm-ok-btn');
    const cancelBtn = $('confirm-cancel-btn');

    // Clone to remove old listeners
    const newOk = okBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newOk, okBtn);

    const newCancel = cancelBtn.cloneNode(true);
    cancelBtn.parentNode.replaceChild(newCancel, cancelBtn);

    newCancel.onclick = () => {
        modal.style.display = 'none';
    };

    newOk.onclick = async () => {
        newOk.disabled = true;
        newOk.textContent = 'Processing...';
        await onConfirm();
        modal.style.display = 'none';
        newOk.disabled = false;
        newOk.textContent = 'Delete';
    };

    modal.style.display = 'flex';
}
