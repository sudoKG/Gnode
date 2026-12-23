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
const storage = 'gnode.private.member.v1'
const read = () => localStorage.getItem(storage)
export function saved() {
  try {
    return !!read()
  } catch {
    return false
  }
}
export async function account({ name, password, file, join, create }) {
  await sodium.ready
  check(password.length >= 10, 'Use at least ten characters.')
  const initial = read()
  if ((create || file) && initial)
    throw Error(
      'This browser already has an account. Unlock it or use another browser profile.',
    )
  let salt, data
  if (create) salt = crypto.getRandomValues(new Uint8Array(16))
  else {
    if (file && file.size > 1000000)
      throw Error('Choose the account file from Gnode Web.')
    data = file ? Buffer.from(await file.arrayBuffer()) : decode(initial)
    check(data.subarray(0, 4).toString() === 'GND1', 'Invalid account file.')
    salt = data.subarray(4, 20)
  }
  const secret = await scrypt(
    new TextEncoder().encode(password),
    salt,
    65536,
    8,
    1,
    32,
  )
  let identity,
    routes = [],
    prefs = {},
    communityLeft = !join
  if (create) {
    identity = {
      seed: newSeed(),
      revision: Date.now(),
      profile: profile({ name }),
    }
    if (join) routes.push(route(COMMUNITY, true))
  } else {
    try {
      const snapshot = JSON.parse(unlock(secret, data.subarray(20)))
      const map = new Map(snapshot.items)
      check(map.get('webMember') === 1)
      const a = map.get('identity')
      check(isKey(a.seed))
      identity = {
        seed: a.seed,
        profile: profile(a.profile),
        revision: a.revision,
      }
      routes = map.get('networks').map((n) => n.route)
      check(routes.length <= 32 && routes.every((r) => isKey(r.key)))
      communityLeft = !!map.get('communityLeft')
      prefs = map.get('webPrefs') || {}
    } catch {
      throw Error('Check your password and Gnode Web account file.')
    }
  }
  let previous = initial
  const info = {
    identity,
    routes,
    prefs,
    communityLeft,
    save() {
      if (previous !== read())
        throw Error('Account changed in another tab. Reload to continue.')
      const items = [
        ['webMember', 1],
        ['identity', identity],
        ['webPrefs', info.prefs],
        ['communityLeft', info.communityLeft],
        ['networks', routes.map((route) => ({ route, internet: true }))],
      ]
      const sealed = Buffer.concat([
        Buffer.from('GND1'),
        salt,
        lock(secret, bytes({ items, events: [] })),
      ])
      const record = encode(sealed)
      localStorage.setItem(storage, record)
      previous = record
      return sealed
    },
    backup() {
      const url = URL.createObjectURL(
        new Blob([info.save()], { type: 'application/octet-stream' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = 'Gnode-Web-' + id(identity.seed).slice(0, 8) + '.gnode'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 15000)
    },
  }
  if (create || file) info.save()
  return info
}
