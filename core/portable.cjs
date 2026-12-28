const { entropyToMnemonic, mnemonicToEntropy } = require('@scure/bip39')
const { wordlist } = require('@scure/bip39/wordlists/english')
const { check, isKey, decode, encode } = require('./crypto.cjs')
const { profile } = require('./rules.cjs')
const maxBytes = 32 * 1024 * 1024
const format = 'gnode-account-v1'
// Encode the existing signing seed directly. A BIP39 wallet's derived seed
// would change every existing public ID.
function words(seed) {
  check(isKey(seed), 'Account unavailable')
  return entropyToMnemonic(decode(seed), wordlist)
}
function fromWords(input, name) {
  const phrase = String(input).trim().toLowerCase().split(/\s+/).join(' ')
  check(
    phrase.split(' ').length === 24 && phrase.length < 256,
    'Enter all 24 Gnode words in order.',
  )
  let seed
  try {
    seed = encode(mnemonicToEntropy(phrase, wordlist))
  } catch {
    throw Error('Check the spelling and order of your 24 words.')
  }
  return {
    format,
    account: {
      v: 1,
      seed,
      profile: profile({ name }),
      revision: 0,
      routes: [],
      communityLeft: true,
    },
    records: [],
    phrase: true,
  }
}

// Only portable preferences. Never transfer device IDs, relay credentials,
// startup flags, session or automatic-backup keys.
function settings(p = {}) {
  const prefs = {}
  for (const k of ['theme', 'accent', 'size', 'messageTone', 'mentionTone'])
    if (typeof p[k] === 'string' && /^[\w-]{1,24}$/.test(p[k])) prefs[k] = p[k]
  for (const k of [
    'compact',
    'reduced',
    'voiceSounds',
    'checkUpdates',
    'directFriends',
    'raw',
    'alerts',
    'dmAlerts',
    'discreet',
  ])
    if (typeof p[k] === 'boolean') prefs[k] = p[k]
  const modes = ['all', 'mentions', 'off']
  if (modes.includes(p.channelAlerts)) prefs.channelAlerts = p.channelAlerts
  if (p.networkAlerts)
    prefs.networkAlerts = Object.fromEntries(
      Object.entries(p.networkAlerts).filter(
        ([key, mode]) => isKey(key) && modes.includes(mode),
      ),
    )
  if (Array.isArray(p.muted))
    prefs.muted = p.muted.filter((x) => typeof x === 'string' && x.length < 150)
  if (Array.isArray(p.blocked)) prefs.blocked = p.blocked.filter(isKey)
  return prefs
}

module.exports = { maxBytes, format, words, fromWords, settings }
