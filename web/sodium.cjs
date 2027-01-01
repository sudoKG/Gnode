// Match the output-buffer interface used by core/crypto with browser libsodium.
const sodium = require('libsodium-wrappers-sumo')
module.exports = {
  crypto_hash_sha256(out, data) {
    out.set(sodium.crypto_hash_sha256(data))
  },
  crypto_generichash(out, data) {
    out.set(sodium.crypto_generichash(out.length, data))
  },
  crypto_sign_seed_keypair(pub, priv, seed) {
    const pair = sodium.crypto_sign_seed_keypair(seed)
    pub.set(pair.publicKey)
    priv.set(pair.privateKey)
  },
  crypto_sign_ed25519_pk_to_curve25519(out, key) {
    out.set(sodium.crypto_sign_ed25519_pk_to_curve25519(key))
  },
  crypto_sign_ed25519_sk_to_curve25519(out, key) {
    out.set(sodium.crypto_sign_ed25519_sk_to_curve25519(key))
  },
  crypto_secretbox_easy(out, data, nonce, key) {
    out.set(sodium.crypto_secretbox_easy(data, nonce, key))
  },
  crypto_secretbox_open_easy(out, data, nonce, key) {
    out.set(sodium.crypto_secretbox_open_easy(data, nonce, key))
    return true
  },
  crypto_sign_detached(out, data, key) {
    out.set(sodium.crypto_sign_detached(data, key))
  },
  crypto_sign_verify_detached(signature, data, key) {
    return sodium.crypto_sign_verify_detached(signature, data, key)
  },
  crypto_box_seal(out, data, key) {
    out.set(sodium.crypto_box_seal(data, key))
  },
  crypto_box_seal_open(out, data, pk, sk) {
    out.set(sodium.crypto_box_seal_open(data, pk, sk))
    return true
  },
}
