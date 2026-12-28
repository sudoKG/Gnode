// Only an explicit null means no expiry. Missing or malformed dates fail closed.
function activeInvite(entry, now = Date.now()) {
  return !!(
    entry &&
    entry.uses > 0 &&
    (entry.expires === null ||
      (Number.isSafeInteger(entry.expires) && entry.expires > now))
  )
}
module.exports = { activeInvite }
