const sodium = require('sodium-native')
const { randomBytes, scryptSync } = require('node:crypto')
// Browser Buffer supports base64 but may lack Node's base64url spelling.
const encode = Buffer.isEncoding('base64url')
  ? (data) => Buffer.from(data).toString('base64url')
  : (data) =>
      Buffer.from(data)
        .toString('base64')
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '')
const decode = (s) => Buffer.from(s, 'base64')
const bytes = (o) => Buffer.from(JSON.stringify(o))
const token = () => encode(randomBytes(18))
function check(condition, reason = 'Invalid request') {
  if (!condition) throw Error(reason)
}
function isKey(key) {
  return (
    typeof key === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(key) &&
    encode(decode(key)) === key
  )
}
function keys(seed) {
  const publicKey = Buffer.alloc(32),
    secretKey = Buffer.alloc(64)
  sodium.crypto_sign_seed_keypair(publicKey, secretKey, decode(seed))
  return { publicKey, secretKey }
}
const id = (seed) => encode(keys(seed).publicKey)
const newSeed = () => encode(randomBytes(32))
function curve(user) {
  check(isKey(user))
  const k = Buffer.alloc(32)
  sodium.crypto_sign_ed25519_pk_to_curve25519(k, decode(user))
  return k
}
function lock(key, data) {
  const nonce = randomBytes(24),
    out = Buffer.alloc(data.length + 16)
  sodium.crypto_secretbox_easy(out, data, nonce, key)
  return Buffer.concat([nonce, out])
}
function unlock(key, data) {
  check(data.length >= 40, 'Invalid encrypted data')
  const out = Buffer.alloc(data.length - 40)
  check(
    sodium.crypto_secretbox_open_easy(
      out,
      data.subarray(24),
      data.subarray(0, 24),
      key,
    ),
    'Incorrect password or damaged data',
  )
  return out
}
function backupKey(password) {
  check(
    typeof password === 'string' && password.length >= 10,
    'Choose at least 10 characters',
  )
  const salt = randomBytes(16)
  return { salt: encode(salt), key: encode(derive(password, salt)) }
}
function protectWithKey(data, { salt, key }) {
  return Buffer.concat([
    Buffer.from('GND1'),
    decode(salt),
    lock(decode(key), bytes(data)),
  ])
}
function protect(data, password) {
  return protectWithKey(data, backupKey(password))
}
function restore(data, password) {
  check(data.subarray(0, 4).toString() === 'GND1', 'Invalid backup')
  return JSON.parse(
    unlock(derive(password, data.subarray(4, 20)), data.subarray(20)),
  )
}
function derive(password, salt) {
  return scryptSync(password, salt, 32, {
    N: 65536,
    r: 8,
    p: 1,
    maxmem: 128 * 1024 * 1024,
  })
}
function sign(seed, value) {
  const sig = Buffer.alloc(64)
  sodium.crypto_sign_detached(sig, bytes(value), keys(seed).secretKey)
  return encode(sig)
}
function verify(user, value, sig) {
  return (
    isKey(user) &&
    typeof sig === 'string' &&
    sig.length === 86 &&
    sodium.crypto_sign_verify_detached(decode(sig), bytes(value), decode(user))
  )
}
// Separate, domain-specific permission to forward only this text to future
// members. Keep the signature inside the ciphertext, even for short messages.
function excerpt(network, room, original, revision, text) {
  return ['gnode-channel-excerpt-v1', network, room, original, revision, text]
}
function seal(
  seed,
  network,
  room,
  kind,
  ref,
  recipients,
  content,
  shareText = false,
  clock,
) {
  const k = randomBytes(32)
  const boxes = Object.fromEntries(
    recipients.map((user) => {
      const box = Buffer.alloc(80)
      sodium.crypto_box_seal(box, k, curve(user))
      return [user, encode(box)]
    }),
  )
  const uid = token()
  if (shareText) {
    check(kind === 'message' || kind === 'edit')
    const original = kind === 'message' ? uid : ref
    content = {
      ...content,
      excerpt: sign(seed, excerpt(network, room, original, uid, content.text)),
    }
  }
  const data = {
    v: 1,
    network,
    room,
    kind,
    ...(kind === 'message' && Number.isSafeInteger(content?.expires)
      ? { expires: content.expires }
      : {}),
    ref: ref || '',
    author: id(seed),
    uid,
    ...(shareText ? { shareText: true } : {}),
    ...(clock && { clock }),
    boxes,
    body: encode(lock(k, bytes(content))),
  }
  return { data, sig: sign(seed, data) }
}
function open(seed, network, { data, sig }) {
  const me = id(seed)
  check(
    data.v === 1 && data.network === network && verify(data.author, data, sig),
    'Invalid signature',
  )
  const priv = Buffer.alloc(32),
    k = Buffer.alloc(32)
  sodium.crypto_sign_ed25519_sk_to_curve25519(priv, keys(seed).secretKey)
  const box = decode(data.boxes[me])
  check(
    box.length === 80 && sodium.crypto_box_seal_open(k, box, curve(me), priv),
    'No access',
  )
  return JSON.parse(unlock(k, decode(data.body)))
}
module.exports = {
  encode,
  decode,
  bytes,
  token,
  check,
  isKey,
  keys,
  id,
  newSeed,
  lock,
  unlock,
  protect,
  protectWithKey,
  backupKey,
  restore,
  sign,
  verify,
  seal,
  excerpt,
  open,
}
