const { bytes, encode } = require('./crypto.cjs')
exports.digest = (event) => {
  const hash = Buffer.alloc(32)
  require('sodium-native').crypto_hash_sha256(hash, bytes(event))
  return encode(hash)
}
