const { DatabaseSync } = require('node:sqlite')
const { lock, unlock, bytes, check } = require('./crypto.cjs')
class Store {
  constructor(path, key) {
    this.key = key
    this.db = new DatabaseSync(path)
    this.db.exec(
      'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;',
    )
    const version = this.db.prepare('PRAGMA user_version').get().user_version
    check(version <= 1, 'Newer database version')
    if (version === 0)
      this.db.exec(`BEGIN;
 CREATE TABLE IF NOT EXISTS items (k TEXT PRIMARY KEY, value BLOB);
 CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT, uid TEXT, value BLOB, UNIQUE(scope,uid));
 CREATE INDEX IF NOT EXISTS by_room ON events(scope,seq);
 PRAGMA user_version=1; COMMIT;`)
  }
  pack(v) {
    return lock(this.key, bytes(v))
  }
  unpack(v) {
    return v && JSON.parse(unlock(this.key, Buffer.from(v)))
  }
  get(k) {
    return this.unpack(
      this.db.prepare('SELECT value FROM items WHERE k=?').get(k)?.value,
    )
  }
  set(k, v) {
    this.db
      .prepare('INSERT OR REPLACE INTO items VALUES (?,?)')
      .run(k, this.pack(v))
  }
  del(k) {
    this.db.prepare('DELETE FROM items WHERE k=?').run(k)
  }
  append(scope, uid, value, minSeq = 0) {
    // A restored primary must not issue event numbers below its peers' cursors.
    if (minSeq) {
      return this.db
        .prepare(
          "INSERT OR IGNORE INTO events(seq,scope,uid,value) VALUES(MAX(?,COALESCE((SELECT seq+1 FROM sqlite_sequence WHERE name='events'),1)),?,?,?)",
        )
        .run(minSeq, scope, uid, this.pack(value)).changes
    }
    return this.db
      .prepare('INSERT OR IGNORE INTO events(scope,uid,value) VALUES(?,?,?)')
      .run(scope, uid, this.pack(value)).changes
  }
  event(scope, uid) {
    const row = this.db
      .prepare('SELECT seq,value FROM events WHERE scope=? AND uid=?')
      .get(scope, uid)
    return row && { ...this.unpack(row.value), seq: row.seq }
  }
  *rows(scope, after = 0) {
    for (const row of this.db
      .prepare(
        'SELECT seq,value FROM events WHERE scope=? AND seq>? ORDER BY seq',
      )
      .iterate(scope, after))
      yield { ...this.unpack(row.value), seq: row.seq }
  }
  remove(scope, uid) {
    this.db
      .prepare('DELETE FROM events WHERE scope=? AND uid=?')
      .run(scope, uid)
  }
  size(scope) {
    return this.db
      .prepare(
        'SELECT COALESCE(SUM(length(value)),0) AS n FROM events WHERE scope=?',
      )
      .get(scope).n
  }
  clear(scope) {
    this.db.prepare('DELETE FROM events WHERE scope=?').run(scope)
  }
  export() {
    return {
      items: this.db
        .prepare('SELECT * FROM items')
        .all()
        .map((x) => [x.k, this.unpack(x.value)]),
      events: this.db
        .prepare('SELECT * FROM events ORDER BY seq')
        .all()
        .map((x) => [x.scope, x.uid, this.unpack(x.value)]),
    }
  }
  atomic(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  import(snapshot) {
    this.db.exec('BEGIN')
    try {
      for (const [k, v] of snapshot.items) this.set(k, v)
      for (const args of snapshot.events) this.append(...args)
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  close() {
    this.db.close()
  }
}
module.exports = Store
