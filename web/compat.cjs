exports.randomBytes = (n) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(n)))
exports.setTimeout = (ms, value) =>
  new Promise((resolve) => setTimeout(() => resolve(value), ms))
exports.Media = class {
  prune() {}
  describe(room, to, value) {
    return value
  }
}
exports.allowedPacket = () => false
