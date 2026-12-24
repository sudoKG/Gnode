const sodium = require('libsodium-wrappers-sumo')
import { scrypt } from 'scrypt-js'
import {
  newSeed,
  decode,
  encode,
  lock,
  unlock,
  bytes,
  check,
  isKey,
  id,
} from '../core/crypto.cjs'
import { profile } from '../core/rules.cjs'
import { route, COMMUNITY } from '../core/directory.cjs'
import { hints, restored } from './standbys.cjs'
import {
  format,
  words,
  fromWords,
  settings,
  maxBytes,
} from '../core/portable.cjs'

const storage = 'gnode.private.member.v1'
const read = () => localStorage.getItem(storage)
export function saved() {
  try {
    return !!read()
  } catch {
    return false
  }
}
const derive = (password, salt) =>
  scrypt(new TextEncoder().encode(password), salt, 65536, 8, 1, 32)
function encrypt(value, salt, secret) {
  return Buffer.concat([Buffer.from('GND1'), salt, lock(secret, bytes(value))])
}
function download(content, name, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}

// Export only explicit public profile and membership fields. Never serialize
// raw app state, which can contain drafts, connection details or invite codes.
export function exportData(s, messages) {
  const data = {
    exportedAt: new Date().toISOString(),
    account: { id: s.me, profile: profile(s.profile) },
    preferences: settings(s.prefs),
    networks: s.networks.map((n) => ({
      id: n.key,
      name: n.meta?.name || n.label,
    })),
    messages,
  }
  download(
    JSON.stringify(data, null, 2),
    'Gnode-data-' + s.me.slice(0, 8) + '.json',
    'application/json',
  )
}

function readPortable(snapshot) {
  const a = snapshot.account
  check(
    a?.v === 1 &&
      isKey(a.seed) &&
      Array.isArray(a.routes) &&
      a.routes.length <= 32,
  )
  check(
    Number.isSafeInteger(a.revision) &&
      a.revision >= 0 &&
      a.revision <= Date.now() + 300000,
  )
  check(
    new Set(a.routes.map((r) => r.key)).size === a.routes.length &&
      a.routes.every((r) => isKey(r.key)),
  )
  // Only Internet Networks can use the browser connection service. Never
  // import private addresses, hosting credentials or device-specific records.
  return {
    identity: {
      seed: a.seed,
      profile: profile(a.profile),
      revision: a.revision,
    },
    routes: a.routes
      .filter((r) => r.publicDht === true && r.internet === true)
      .map((r) => ({
        key: r.key,
        hosts: [],
        publicDht: true,
        internet: true,
        webHosts: restored(snapshot, r),
      })),
    communityLeft: !!a.communityLeft,
    prefs: settings(snapshot.prefs),
  }
}
export async function account({ name, password, file, join, create, phrase }) {
  await sodium.ready
  check(
    typeof password === 'string' && password.length >= 10,
    'Use at least ten characters.',
  )
  const initial = read()
  if ((create || file || phrase !== undefined) && initial)
    throw Error(
      'This browser already has an account. Unlock it or use another browser profile.',
    )
  let salt, data
  if (create || phrase !== undefined)
    salt = crypto.getRandomValues(new Uint8Array(16))
  else {
    if (file)
      check(
        file.size > 0 && file.size <= maxBytes,
        'Choose a .gnode account file up to 32 MiB.',
      )
    data = file ? Buffer.from(await file.arrayBuffer()) : decode(initial)
    check(data.subarray(0, 4).toString() === 'GND1', 'Invalid account file.')
    salt = data.subarray(4, 20)
  }
  const secret = await derive(password, salt)
  let identity,
    routes = [],
    prefs = {},
    communityLeft = !join,
    confirmed = false,
    last = 0
  if (phrase !== undefined) {
    const a = fromWords(phrase, name).account
    identity = { seed: a.seed, profile: a.profile, revision: 0 }
    communityLeft = true
  } else if (create) {
    identity = {
      seed: newSeed(),
      revision: Date.now(),
      profile: profile({ name }),
    }
    if (join) routes.push(route(COMMUNITY, true))
  } else {
    try {
      const snapshot = JSON.parse(unlock(secret, data.subarray(20)))
      if (file && snapshot.format === format) {
        ;({ identity, routes, prefs, communityLeft } = readPortable(snapshot))
      } else {
        const map = new Map(snapshot.items)
        check(map.get('webMember') === 1)
        const a = map.get('identity')
        check(isKey(a.seed))
        identity = {
          seed: a.seed,
          profile: profile(a.profile),
          revision: a.revision || 0,
        }
        routes = map.get('networks').map((n) => n.route)
        check(routes.length <= 32 && routes.every((r) => isKey(r.key)))
        communityLeft = !!map.get('communityLeft')
        prefs = map.get('webPrefs') || {}
        if (!file) {
          confirmed = map.get('phraseConfirmed') === true
          last = map.get('lastBackup') || 0
        }
      }
    } catch {
      throw Error(
        'Check your password and account file. Full desktop device backups must be opened on desktop.',
      )
    }
  }
  let previous = initial
  const current = () =>
    check(
      previous === read(),
      'Account changed in another tab. Reload to continue.',
    )
  const me = id(identity.seed)
  const status = () => ({ locked: true, confirmed, last })
  const info = {
    identity,
    routes,
    prefs,
    communityLeft,
    save() {
      current()
      const items = [
        ['webMember', 1],
        ['identity', identity],
        ['webPrefs', info.prefs],
        ['communityLeft', info.communityLeft],
        ['networks', routes.map((route) => ({ route, internet: true }))],
        ['phraseConfirmed', confirmed],
        ['lastBackup', last],
      ]
      const record = encode(encrypt({ items, events: [] }, salt, secret))
      localStorage.setItem(storage, record)
      previous = record
    },
    backup() {
      current()
      const joined = routes
        .filter((r) => !r.code && !r.publicJoin)
        .map((r) => ({
          key: r.key,
          webHosts: hints(r.key, r.webHosts),
          hosts: [],
          publicDht: true,
          internet: true,
        }))
      const portable = settings(info.prefs)
      const snapshot = {
        format,
        date: Date.now(),
        account: {
          v: 1,
          ...identity,
          routes: joined,
          communityLeft: !!info.communityLeft,
        },
        records: joined.map(({ key }) => ({ key, rows: [] })),
        prefs: portable,
        // Keep Link desktop and older web readers compatible with the same file.
        items: [
          ['webMember', 1],
          ['identity', identity],
          ['webPrefs', portable],
          ['communityLeft', info.communityLeft],
          ['networks', joined.map((route) => ({ route, internet: true }))],
        ],
        events: [],
      }
      const file = encrypt(snapshot, salt, secret)
      check(file.length <= maxBytes, 'This backup exceeds 32 MiB.')
      download(file, 'Gnode-Web-' + me.slice(0, 8) + '.gnode')
      last = snapshot.date
      info.save()
      return status()
    },
    async recovery(a) {
      if (a.action === 'cancel') return
      current()
      check(a.account === me, 'Reopen Account & recovery.')
      switch (a.action) {
        case 'status':
          return status()
        case 'save':
          return info.backup()
        case 'show': {
          check(
            typeof a.password === 'string' && a.password.length >= 10,
            'Enter your web account password.',
          )
          const key = await derive(a.password, salt)
          try {
            current()
            check(sodium.memcmp(key, secret), 'Incorrect web account password.')
          } finally {
            sodium.memzero(key)
          }
          return { words: words(identity.seed) }
        }
        case 'confirm': {
          const list = words(identity.seed).split(' ')
          check(
            [3, 12, 21].every(
              (i) => a.answers?.[i]?.trim().toLowerCase() === list[i],
            ),
            'Check the three words and try again.',
          )
          confirmed = true
          info.save()
          return status()
        }
        default:
          throw Error('Unavailable in this browser.')
      }
    },
  }
  if (create || file || phrase !== undefined) info.save()
  return info
}
