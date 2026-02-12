/**
 * User identity — Gun.js SEA authentication.
 * Users register with email + password. Their data (servers, nickname)
 * is stored in their encrypted Gun user graph and persists across sessions.
 */
import gun from './gun.js';

const user = gun.user().recall({ sessionStorage: false });

let _cachedProfile = null;

// ===========================
// Authentication
// ===========================

/**
 * Register a new user with email and password.
 * Also stores their display nickname in their profile.
 * Returns a promise: { ok: true } or { ok: false, error: string }
 */
export function register(email, password, nickname) {
    return new Promise((resolve) => {
        user.create(email, password, (ack) => {
            if (ack.err) {
                resolve({ ok: false, error: ack.err });
                return;
            }
            // Auto-login after registration
            user.auth(email, password, (authAck) => {
                if (authAck.err) {
                    resolve({ ok: false, error: authAck.err });
                    return;
                }
                // Save profile
                const profile = {
                    nickname: nickname.trim(),
                    email: email.trim(),
                    avatar: '',
                    createdAt: Date.now(),
                };
                user.get('profile').put(profile);
                _cachedProfile = { ...profile, peerId: user.is.pub };

                // Manual persistence fallback
                if (user._ && user._.sea) {
                    localStorage.setItem('decentcord_auth', JSON.stringify(user._.sea));
                }

                resolve({ ok: true });
            });
        });
    });
}

/**
 * Login with email and password.
 * Returns a promise: { ok: true } or { ok: false, error: string }
 */
export function login(email, password) {
    return new Promise((resolve) => {
        user.auth(email, password, (ack) => {
            if (ack.err) {
                resolve({ ok: false, error: ack.err });
                return;
            }
            // Load profile
            user.get('profile').once((data) => {
                if (data) {
                    _cachedProfile = {
                        nickname: data.nickname || email.split('@')[0],
                        email: data.email || email,
                        avatar: data.avatar || '',
                        createdAt: data.createdAt,
                        peerId: user.is.pub,
                    };
                } else {
                    _cachedProfile = {
                        nickname: email.split('@')[0],
                        email: email,
                        avatar: '',
                        createdAt: Date.now(),
                        peerId: user.is.pub,
                    };
                    user.get('profile').put(_cachedProfile);
                }

                // Manual persistence fallback
                if (user._ && user._.sea) {
                    localStorage.setItem('decentcord_auth', JSON.stringify(user._.sea));
                }

                resolve({ ok: true });
            });
        });
    });
}

/**
 * Logout the current user.
 */
export function logout() {
    user.leave();
    _cachedProfile = null;
    sessionStorage.clear();
    localStorage.removeItem('decentcord_auth');
}

/**
 * Check if user is currently logged in.
 */
export function isLoggedIn() {
    return !!user.is;
}

/**
 * Wait for session recall to complete, then check login.
 * Returns a promise that resolves with true/false.
 */
export function checkSession() {
    return new Promise((resolve) => {
        // 1. Try manual restore first (more reliable in Electron/Mixed envs)
        const storedAuth = localStorage.getItem('decentcord_auth');
        if (!user.is && storedAuth) {
            try {
                const pair = JSON.parse(storedAuth);
                user.auth(pair, (ack) => {
                    if (!ack.err) {
                        // Auth successful, proceed to load profile
                        loadProfile(resolve);
                    } else {
                        // Invalid keys?
                        localStorage.removeItem('decentcord_auth');
                        resolve(false);
                    }
                });
                return; // Wait for auth callback
            } catch (e) {
                console.error('Auth parse error', e);
                localStorage.removeItem('decentcord_auth');
            }
        }

        // 2. Fallback to Gun recall
        setTimeout(() => {
            if (user.is) {
                loadProfile(resolve);
            } else {
                resolve(false);
            }
        }, 800);
    });
}

function loadProfile(resolve) {
    // Session exists, load profile
    let resolved = false;

    // Fallback timeout in case .once() hangs
    const timer = setTimeout(() => {
        if (!resolved) {
            resolved = true;
            // If we timed out loading profile, just assume empty/default but logged in
            console.warn('[DecentCord] Profile load timed out, using defaults');
            _cachedProfile = {
                nickname: 'User',
                email: '',
                avatar: '',
                createdAt: Date.now(),
                peerId: user.is.pub,
            };
            resolve(true);
        }
    }, 2000);

    user.get('profile').once((data) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);

        if (data) {
            _cachedProfile = {
                nickname: data.nickname || 'User',
                email: data.email || '',
                avatar: data.avatar || '',
                createdAt: data.createdAt,
                peerId: user.is.pub,
            };
        } else {
            _cachedProfile = {
                nickname: 'User',
                email: '',
                avatar: '',
                createdAt: Date.now(),
                peerId: user.is.pub,
            };
        }
        resolve(true);
    });
}

// ===========================
// Profile getters
// ===========================

export function getPeerId() {
    return user.is ? user.is.pub : 'anonymous';
}

export function getNickname() {
    return _cachedProfile ? _cachedProfile.nickname : 'User';
}

export function getEmail() {
    return _cachedProfile ? _cachedProfile.email : '';
}

export function setNickname(name) {
    if (_cachedProfile) {
        _cachedProfile.nickname = name.trim();
        user.get('profile').get('nickname').put(name.trim());
    }
}

export function getAvatar() {
    return _cachedProfile ? _cachedProfile.avatar : '';
}

export function setAvatar(dataUri) {
    if (_cachedProfile) {
        _cachedProfile.avatar = dataUri || '';
        user.get('profile').get('avatar').put(dataUri || '');
    }
}

/**
 * Get the Gun user instance (for storing user-specific data)
 */
export function getUserNode() {
    return user;
}

// Legacy compatibility
export function initIdentity() { }
export function needsSetup() { return !isLoggedIn(); }
