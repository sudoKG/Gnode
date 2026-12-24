const test = require('node:test')
const assert = require('node:assert/strict')
const VoiceCues = require('../core/voice-cues.cjs')

function listener() {
  const played = []
  const cues = new VoiceCues((direction, output, self) =>
    played.push([direction, output, self]),
  )
  function sync(members = {}, prefs = {}, deaf = false, status = 'Connected') {
    const net = {
      status,
      meta: {
        members: Object.fromEntries(
          Object.entries(members).map(([id, voice]) => [id, { voice }]),
        ),
      },
    }
    cues.sync(net, 'me', 'room', { output: 'headset', ...prefs }, deaf)
  }
  return { cues, played, sync }
}
test('voice cues count confirmed membership, exclude unrelated rooms and collapse simultaneous arrivals', () => {
  const { cues, played, sync } = listener()
  sync({ one: 'room' })
  assert.deepEqual(played, [])
  sync({ me: 'room', one: 'room' })
  sync({ me: 'room', one: 'room', two: 'elsewhere' })
  sync({ one: 'room', me: 'room', two: 'room', three: 'room' })
  sync({ one: 'room', two: 'elsewhere', me: 'room' })
  sync({ one: 'room' })
  cues.finish()
  cues.finish()
  assert.deepEqual(played, [
    ['join', 'headset', true],
    ['join', 'headset', false],
    ['leave', 'headset', false],
    ['leave', 'headset', true],
  ])
})
test('failed joins, deafen, blocked members and disabled voice sounds stay silent', () => {
  const { cues, played, sync } = listener()
  sync({ one: 'room' })
  cues.finish()
  sync({ me: 'room' }, { voiceSounds: false })
  sync({ me: 'room', one: 'room' }, {}, true)
  sync({ me: 'room', one: 'room' })
  sync({ me: 'room', one: 'room', two: 'room' }, { blocked: ['two'] })
  sync({ me: 'room', one: 'room' }, { blocked: ['two'] })
  sync({ me: 'room' }, { voiceSounds: false })
  cues.finish()
  assert.deepEqual(played, [])
})
test('host handoff and roster recovery do not repeat voice cues', () => {
  const { cues, played, sync } = listener()
  sync({ me: 'room', one: 'room' })
  sync({}, {}, false, 'Offline')
  sync({ one: 'room' })
  sync({ me: 'room' })
  sync({ me: 'room', one: 'room' })
  sync({ me: 'room', one: 'room', two: 'room' })
  assert.deepEqual(played, [
    ['join', 'headset', true],
    ['join', 'headset', false],
  ])
})
