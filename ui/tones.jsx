import { Volume2 } from 'lucide-react'
import bubble from '../assets/tones/bubble.wav'
import orbit from '../assets/tones/orbit.wav'
import pixel from '../assets/tones/pixel.wav'
import prism from '../assets/tones/prism.wav'
import sprout from '../assets/tones/sprout.wav'
import join from '../assets/tones/voice-join.wav'
import leave from '../assets/tones/voice-leave.wav'

// esbuild can label WAV data URLs audio/wave, which Chromium rejects.
function wav(clip) {
  return new Audio(clip.replace(/^data:audio\/wave;/, 'data:audio/wav;'))
}

// Call cues use the call's speaker and don't compete with the message cooldown.
export async function playVoiceCue(kind, output, self) {
  const sound = wav(kind === 'join' ? join : leave)
  sound.volume = self ? 1 : 0.72
  try {
    if (output && sound.setSinkId) await sound.setSinkId(output)
    await sound.play()
  } catch {
    // A missing device or blocked autoplay must not interrupt a call.
  }
}
export const clips = { bubble, orbit, sprout, pixel, prism }
let player,
  last = 0
export function playTone(name, preview = false) {
  const now = Date.now()
  if (!preview && (now - last < 850 || !Object.hasOwn(clips, name))) return
  player?.pause()
  if (!Object.hasOwn(clips, name)) return
  last = now
  player = wav(clips[name])
  player.play().catch(() => {})
}
export function Tones({ value, change }) {
  return (
    <fieldset
      style={{
        border: '1px solid var(--line)',
        borderRadius: 12,
        padding: 12,
        minWidth: 0,
      }}
    >
      <legend>Notification sounds</legend>
      {['messageTone', 'mentionTone'].map((key, i) => {
        const tone = value[key] ?? (i ? 'prism' : 'bubble')
        const label = i ? 'Mentions' : 'Messages'
        return (
          <div
            key={key}
            style={{
              display: 'flex',
              alignItems: 'end',
              gap: 10,
              margin: '6px 0',
            }}
          >
            <label style={{ flex: 1 }}>
              {label}
              <select
                aria-label={label + ' sound'}
                style={{ width: '100%' }}
                value={tone}
                onChange={(e) => {
                  change(key, e.target.value)
                  playTone(e.target.value, true)
                }}
              >
                {Object.keys(clips).map((k) => (
                  <option key={k} value={k}>
                    {k[0].toUpperCase() + k.slice(1)}
                  </option>
                ))}
                <option value="off">Off</option>
              </select>
            </label>
            <button
              type="button"
              aria-label={'Preview ' + label.toLowerCase()}
              disabled={tone === 'off'}
              onClick={() => playTone(tone, true)}
            >
              <Volume2 size={18} />
              Play
            </button>
          </div>
        )
      })}
    </fieldset>
  )
}
