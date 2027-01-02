const test = require('node:test')
const assert = require('node:assert/strict')
const { youtubeId, streamURL } = require('../core/watch-links.cjs')
const { monitor, detect } = require('../desktop/game-activity.cjs')

test('Watch links isolate a YouTube ID and reject untrusted stream formats', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=abcdefghij_&list=private',
    'https://youtu.be/abcdefghij_?si=private',
    'https://youtube.com/shorts/abcdefghij_',
    'https://youtube-nocookie.com/embed/abcdefghij_',
  ])
    assert.equal(youtubeId(link), 'abcdefghij_')
  for (const link of [
    'https://youtube.com.invalid/watch?v=abcdefghij_',
    'https://youtu.be/abcdef',
    'https://youtube.com@evil.test/watch?v=abcdefghij_',
    'http://youtube.com/watch?v=abcdefghij_',
  ])
    assert.equal(youtubeId(link), undefined)
  const url = 'https://stream.example.test/playlist.m3u8?key=secret'
  assert.equal(streamURL(url, true), url)
  assert.equal(
    streamURL('https://media.test/video.ts'),
    'https://media.test/video.ts',
  )
  for (const url of [
    'http://media.test/live.m3u8',
    'https://user:pass@media.test/live.m3u8',
    'https://127.1/x.m3u8',
    'https://[::1]/x.m3u8',
    'https://media.local/x.m3u8',
    'https://media.test/x.mp4',
    'javascript:alert(1)',
    'file:///x.m3u8',
  ])
    assert.throws(() => streamURL(url, true))
})

test('Detection matches image names only, resends on reconnect and stops immediately on opt out', () => {
  assert.equal(detect('"other.exe","CS2.exe"\n"copy_cs2.exe","623"'), '')
  assert.equal(
    detect('"other.exe","8234"\r\n"CS2.exe","623"'),
    'Counter-Strike 2',
  )
  const sent = []
  const client = {
    status: 'Connected',
    async request(...args) {
      sent.push(args)
    },
  }
  let done
  const m = monitor(
    [client],
    () => {},
    (cb) => {
      done = cb
    },
  )
  m.enable(false)
  assert.equal(done, undefined)
  m.enable(true)
  done('Dota 2')
  m.refresh(client)
  assert.deepEqual(sent, [['gameActivity', { game: 'Dota 2' }]])
  client.status = 'Disconnected'
  m.refresh(client)
  client.status = 'Connected'
  m.refresh(client)
  assert.equal(sent.length, 2)
  m.enable(false)
  done('Rust')
  assert.equal(m.current(), '')
  assert.deepEqual(sent.at(-1), ['gameActivity', { game: '' }])
})
