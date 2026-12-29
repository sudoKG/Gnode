const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { lock, unlock, bytes, check } = require('../core/crypto.cjs')

function hash(name) {
  return createHash('sha256').update(name).digest('hex')
}

// Android's embedded runtime predates node:sqlite. One authenticated file per
// event keeps a new arrival independent of the size of the existing history.
class MobileStore {
  constructor(root, key) {
    this.root = root
    this.key = key
    this.index = new Map()
    fs.mkdirSync(root, { recursive: true, mode: 0o700 })
    this.rollbackImport()
  }
  // Recovery imports only populate a new account. Record the touched scopes
  // first so a power loss cannot leave a half-restored account visible.
  rollbackImport() {
    const job = this.get('importJournal')
    if (!job) return
    for (const scope of job.scopes) this.clear(scope)
    for (const [key, previous] of job.items) {
      if (previous === null) this.del(key)
      else this.set(key, previous)
    }
    this.del('importJournal')
  }
  import({ items, events }) {
    const scopes = [...new Set(events.map(([key]) => key))]
    for (const scope of scopes)
      check(
        !this.table(scope).records.size,
        'Recovery would replace local history',
      )
    this.set('importJournal', {
      scopes,
      items: items.map(([key]) => [key, this.get(key) ?? null]),
    })
    try {
      for (const row of events) this.append(...row)
      for (const [key, value] of items) this.set(key, value)
      this.del('importJournal')
    } catch (e) {
      this.rollbackImport()
      throw e
    }
  }
  write(file, name, value) {
    const data = lock(this.key, bytes([name, value]))
    const tmp = file + '.new'
    const fd = fs.openSync(tmp, 'w', 0o600)
    try {
      fs.writeFileSync(fd, data)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, file)
    return data.length
  }
  read(file, name) {
    const [label, value] = JSON.parse(unlock(this.key, fs.readFileSync(file)))
    check(label === name, 'Mismatched local record')
    return value
  }
  slot(k) {
    return path.join(this.root, 'v-' + hash(k))
  }
  get(k) {
    const f = this.slot(k)
    return fs.existsSync(f) ? this.read(f, k) : undefined
  }
  set(k, v) {
    this.write(this.slot(k), k, v)
  }
  del(k) {
    fs.rmSync(this.slot(k), { force: true })
  }
  size(scope) {
    const t = this.table(scope)
    if (t.bytes !== undefined) return t.bytes
    let n = 0
    for (const row of t.records.values()) n += fs.statSync(row.file).size
    t.bytes = n
    return n
  }
  usage() {
    let bytes = 0,
      events = 0
    for (const entry of fs.readdirSync(this.root, { withFileTypes: true })) {
      const file = path.join(this.root, entry.name)
      if (entry.isFile()) bytes += fs.statSync(file).size
      else if (entry.isDirectory() && entry.name.startsWith('e-')) {
        for (const row of fs.readdirSync(file)) {
          bytes += fs.statSync(path.join(file, row)).size
          events++
        }
      }
    }
    return { bytes, events }
  }
  table(scope) {
    if (this.index.has(scope)) return this.index.get(scope)
    const dir = path.join(this.root, 'e-' + hash(scope))
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const t = { dir, last: 0, records: new Map() }
    for (const file of fs.readdirSync(dir).sort()) {
      if (!/^\d{16}-[a-f0-9]{64}$/.test(file)) continue
      const seq = Number(file.slice(0, 16))
      t.last = seq
      t.records.set(file.slice(17), { seq, file: path.join(dir, file) })
    }
    this.index.set(scope, t)
    return t
  }
  append(scope, uid, value, minSeq = 0) {
    const t = this.table(scope),
      key = hash(uid)
    if (t.records.has(key)) return false
    const seq = (t.last = Math.max(t.last + 1, minSeq))
    const file = path.join(t.dir, String(seq).padStart(16, '0') + '-' + key)
    const length = this.write(file, scope + ':' + seq + ':' + key, value)
    if (t.bytes !== undefined) t.bytes += length
    t.records.set(key, { seq, file })
    return true
  }
  event(scope, uid) {
    const key = hash(uid),
      record = this.table(scope).records.get(key)
    if (record) return this.row(scope, key, record)
  }
  row(scope, key, { seq, file }) {
    return { ...this.read(file, scope + ':' + seq + ':' + key), seq }
  }
  *rows(scope, after = 0) {
    for (const [key, record] of this.table(scope).records)
      if (record.seq > after) yield this.row(scope, key, record)
  }
  remove(scope, uid) {
    const t = this.table(scope),
      key = hash(uid),
      record = t.records.get(key)
    if (record) {
      fs.unlinkSync(record.file)
      t.records.delete(key)
      t.bytes = undefined
    }
  }
  clear(scope) {
    const t = this.table(scope)
    for (const { file } of t.records.values()) fs.unlinkSync(file)
    t.records.clear()
    t.bytes = 0
  }
}
module.exports = MobileStore
