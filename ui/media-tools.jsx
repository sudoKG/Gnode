import { useEffect, useRef, useState } from 'react'
import media from '../core/call-media.cjs'
import { notice } from './shared'
import './media-tools.css'

export function useMix({ me, prefs, mobile, api, saveMedia }) {
  const paired = window.gnode?.web && !window.gnode.member
  const key = 'gnode.mix.' + me
  const [mix, change] = useState(() => {
    let stored = prefs.callMedia
    if (paired)
      try {
        stored = JSON.parse(localStorage.getItem(key))
      } catch {}
    return {
      levels: media.volumes(stored?.levels),
      movieVolume: media.movieVolume(stored?.movieVolume),
      quality: media.quality(
        {
          width: mobile || paired ? stored?.quality?.width : prefs.width,
          fps: mobile || paired ? stored?.quality?.fps : prefs.fps,
          kbps: stored?.quality?.kbps,
        },
        !!mobile,
      ),
    }
  })
  const pending = useRef(null)
  const save = useRef()
  save.current = async (value) => {
    if (paired) {
      localStorage.setItem(key, JSON.stringify(value))
      return
    }
    if (mobile) return saveMedia(value)
    await api('prefs', {
      callMedia: value,
      width: String(value.quality.width),
      fps: String(value.quality.fps),
    })
  }
  useEffect(() => {
    if (!pending.current) return
    const flush = () => {
      if (!pending.current) return
      pending.current = null
      save
        .current(mix)
        .catch(() => notice('Could not remember call preferences'))
    }
    const timer = setTimeout(flush, 350)
    return () => clearTimeout(timer)
  }, [mix])
  useEffect(
    () => () => {
      if (pending.current) save.current(pending.current).catch(() => {})
    },
    [],
  )
  const latest = useRef(mix)
  function update(next) {
    pending.current = latest.current = { ...latest.current, ...next }
    change(latest.current)
  }
  const setLevel = (id) => (v) =>
    update({ levels: media.volumes({ ...latest.current.levels, [id]: v }) })
  return {
    ...mix,
    setLevel,
    setMovieVolume: (movieVolume) => update({ movieVolume }),
    setQuality: (quality) => update({ quality }),
  }
}

export function QualityControls({ quality, setQuality, mobile }) {
  return (
    <div className="gnQuality">
      {[
        [
          'width',
          mobile ? 'Long edge' : 'Resolution',
          mobile ? [480, 720, 960] : [854, 1280, 1920, 2560, 3840],
        ],
        ['fps', 'Frame rate', mobile ? [4, 6, 8] : [10, 15, 30, 60]],
        [
          'kbps',
          'Per viewer',
          mobile
            ? [350, 750, 1500, 3000]
            : [350, 750, 1500, 3000, 6000, 10000, 16000],
        ],
      ].map(([key, label, options]) => (
        <label key={key}>
          {label}
          <select
            aria-label={'Share ' + label.toLowerCase()}
            value={quality[key]}
            onChange={(e) => setQuality({ ...quality, [key]: +e.target.value })}
          >
            {options.map((n) => (
              <option key={n} value={n}>
                {key === 'width'
                  ? mobile
                    ? n + ' px'
                    : Math.round((n * 9) / 16) + 'p'
                  : key === 'fps'
                    ? n + ' fps'
                    : n >= 1000
                      ? n / 1000 + ' Mbps'
                      : n + ' kbps'}
              </option>
            ))}
          </select>
        </label>
      ))}
      <small>
        Maximum per viewer. Actual quality depends on capture and connection
        speed.{mobile ? ' Android shares up to 960 px at 8 fps.' : ''}
      </small>
    </div>
  )
}

export function MediaTools({
  panel,
  quality,
  setQuality,
  mobile,
  peers,
  level,
  setLevel,
  people,
  mode,
  changeMode,
  filter,
  toggleFilter,
  busy,
  camera,
}) {
  const picker = useRef()
  const preview = useRef()
  useEffect(() => {
    if (preview.current) preview.current.srcObject = camera || null
  }, [camera, panel])
  return (
    <>
      {panel === 'mic' && (
        <section className="gnSection">
          <h4>Voice isolation</h4>
          <label>
            <input
              type="checkbox"
              checked={filter}
              disabled={busy || !window.AudioWorkletNode}
              onChange={(e) => toggleFilter(e.target.checked)}
            />
            Reduce background noise with RNNoise
          </label>
          <p>
            Runs on this device for this call. Best for speech. Leave it off for
            music.
          </p>
        </section>
      )}
      {panel === 'camera' && (
        <section className="gnSection">
          <h4>Camera background</h4>
          {camera && (
            <video
              autoPlay
              muted
              playsInline
              className="gnMediaPreview"
              ref={preview}
            />
          )}
          <div className="gnScenes">
            {Object.entries({
              none: 'Original',
              blur: 'Blur',
              aurora: 'Aurora',
              photo: 'Choose photo',
            }).map(([id, title]) => (
              <button
                type="button"
                key={id}
                aria-pressed={mode === id}
                disabled={busy}
                onClick={() =>
                  id === 'photo' ? picker.current.click() : changeMode(id)
                }
              >
                <i data-scene={id} />
                {title}
              </button>
            ))}
          </div>
          <input
            hidden
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files[0]
              e.target.value = ''
              if (file) changeMode('photo', file)
            }}
          />
          <p>
            {busy
              ? 'Preparing media…'
              : camera
                ? 'Live preview · changes apply immediately.'
                : 'Choose a look before turning on your camera.'}{' '}
            Effects last for this call. Edges may reveal parts of your room.
          </p>
        </section>
      )}
      {panel === 'people' && (
        <section className="gnSection">
          <h4>Participant volume</h4>
          <p>
            {peers.length
              ? 'Saved on this device for each person.'
              : 'Join a call with someone to adjust their volume.'}
          </p>
          {peers.map((id) => (
            <label key={id} className="gnPeerMix">
              <span>{people[id]?.name}</span>
              <input
                aria-label={'Playback volume for ' + people[id]?.name}
                type="range"
                min="0"
                max="1"
                step=".05"
                value={level(id)}
                onChange={(e) => setLevel(id)(+e.target.value)}
              />
              <output>{Math.round(level(id) * 100)}%</output>
            </label>
          ))}
        </section>
      )}
      {panel === 'screen' && (
        <section className="gnSection">
          <h4>Screen share quality</h4>
          <QualityControls {...{ quality, setQuality, mobile }} />
        </section>
      )}
    </>
  )
}
