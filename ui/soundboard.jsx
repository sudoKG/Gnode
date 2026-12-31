import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Waves,
  CircleHelp,
  Hand,
  Wind,
  Bird,
  Hammer,
  TrendingDown,
  Disc3,
  Drum,
  Zap,
  Headphones,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  Users,
  Music2,
  Mic,
  Play,
} from 'lucide-react'
import { Avatar, notice, safe } from './shared'
import { ToolWindow, Toggle } from './tool-window'
import './soundboard.css'

import boing from '../assets/board/boing.wav'
import huh from '../assets/board/huh.wav'
import splat from '../assets/board/splat.wav'
import toot from '../assets/board/toot.wav'
import squawk from '../assets/board/squawk.wav'
import thud from '../assets/board/thud.wav'
import slide from '../assets/board/slide.wav'
import scratch from '../assets/board/scratch.wav'
import drum from '../assets/board/drum.wav'
import pew from '../assets/board/pew.wav'

export const effects = [
  { id: 'boing', name: 'Boing', src: boing, icon: Waves, color: '#65ddff' },
  { id: 'huh', name: 'Huh?', src: huh, icon: CircleHelp, color: '#ba9aff' },
  { id: 'splat', name: 'Smack', src: splat, icon: Hand, color: '#72edc0' },
  { id: 'toot', name: 'Toot', src: toot, icon: Wind, color: '#ffad83' },
  { id: 'squawk', name: 'Squawk', src: squawk, icon: Bird, color: '#ff96cd' },
  { id: 'thud', name: 'Bonk', src: thud, icon: Hammer, color: '#ffd680' },
  {
    id: 'slide',
    name: 'Whoops',
    src: slide,
    icon: TrendingDown,
    color: '#82adff',
  },
  {
    id: 'scratch',
    name: 'Scratch',
    src: scratch,
    icon: Disc3,
    color: '#8de7e4',
  },
  { id: 'drum', name: 'Ba dum', src: drum, icon: Drum, color: '#ff998d' },
  { id: 'pew', name: 'Pew!', src: pew, icon: Zap, color: '#c3eb77' },
]

export function playClip(clip, output, volume, onStop, report = false) {
  const audio = new Audio(
    clip.src.replace(/^data:audio\/wave;/, 'data:audio/wav;'),
  )
  audio.volume = volume
  if (output && audio.setSinkId) audio.setSinkId(output).catch(() => {})
  const timer = setTimeout(() => {
    audio.pause()
    finish()
  }, 4500)
  const finish = () => {
    clearTimeout(timer)
    audio.onpause = audio.onended = null
    onStop?.(audio)
  }
  audio.onpause = audio.onended = finish
  audio.play().catch((e) => {
    finish()
    if (report && e.name !== 'AbortError')
      notice('Unable to preview this sound.')
  })
  return audio
}

function VoiceLevels({ peers, people, level, setLevel, mic }) {
  const [suppression, setSuppression] = useState(
    mic?.getSettings().noiseSuppression,
  )
  const [busy, setBusy] = useState(false)
  const toggle = safe(async () => {
    setBusy(true)
    try {
      await mic.applyConstraints({
        ...mic.getConstraints(),
        noiseSuppression: !suppression,
      })
      setSuppression(mic.getSettings().noiseSuppression)
    } finally {
      setBusy(false)
    }
  })
  return (
    <div className="sbMix">
      {mic &&
        navigator.mediaDevices?.getSupportedConstraints?.()
          .noiseSuppression && (
          <Toggle checked={!!suppression} disabled={busy} onChange={toggle}>
            <Mic /> Noise suppression
          </Toggle>
        )}
      {peers.length ? (
        <>
          <p>Adjust how loud each person sounds to you.</p>
          {peers.map((id) => (
            <label className="sbPerson" key={id}>
              <Avatar user={people[id]} size={36} />
              <strong>{people[id].name}</strong>
              <output>{Math.round(level(id) * 100)}%</output>
              <input
                type="range"
                aria-label={'Volume for ' + people[id].name}
                min="0"
                max="1"
                step=".05"
                value={level(id)}
                onChange={(e) => setLevel(id)(+e.target.value)}
              />
            </label>
          ))}
        </>
      ) : (
        <div className="sbEmpty">
          <Users />
          <strong>Just you for now</strong>
          <p>Volume controls appear when someone joins.</p>
        </div>
      )}
    </div>
  )
}

export function Soundboard({
  close,
  library,
  sounds,
  enable,
  previewOnly,
  setPreviewOnly,
  boardVolume,
  setBoardVolume,
  mute,
  deaf,
  ready,
  output,
  send,
  ...mix
}) {
  const [levels, setLevels] = useState(false)
  const [sample, setSample] = useState(null)
  const [sent, setSent] = useState(null)
  const preview = useRef()
  useEffect(() => {
    if (!sent) return
    const timer = setTimeout(() => setSent(null), 220)
    return () => clearTimeout(timer)
  }, [sent])
  useEffect(() => {
    return () => {
      preview.current?.pause()
      preview.current = null
    }
  }, [previewOnly, levels, sounds, deaf])
  useEffect(() => {
    setSample(null)
  }, [previewOnly, levels, sounds, deaf])
  useEffect(() => {
    if (preview.current) preview.current.volume = boardVolume / 100
  }, [boardVolume])
  const blocked = deaf
    ? 'Undeafen to use the soundboard.'
    : !sounds
      ? 'Enable sounds to use the soundboard.'
      : previewOnly
        ? boardVolume === 0
          ? 'Raise the volume to preview.'
          : ''
        : !ready
          ? 'Waiting for the call to connect…'
          : mute
            ? 'Unmute to play for the call.'
            : ''
  function play(clip) {
    if (blocked) return
    if (previewOnly) {
      preview.current?.pause()
      setSample(clip.id)
      preview.current = playClip(
        clip,
        output,
        boardVolume / 100,
        (audio) => {
          if (preview.current === audio) setSample(null)
        },
        true,
      )
    } else if (send(clip.id)) {
      setSent(clip)
    }
  }
  const group = (title, list) =>
    list.length > 0 && (
      <div className="sbGroup">
        <h4>{title}</h4>
        <div className="sbPads">
          {list.map((clip) => {
            const Icon = clip.icon || Music2
            const active = (previewOnly ? sample : sent?.id) === clip.id
            return (
              <button
                key={clip.id}
                type="button"
                className="sbPad"
                style={{ '--tone': clip.color || '#8abaff' }}
                title={
                  (previewOnly ? 'Preview · ' : 'Play for the call · ') +
                  clip.name
                }
                disabled={!!blocked}
                data-active={active}
                onClick={() => play(clip)}
              >
                <span className="sbDisc">
                  {active ? <AudioLines /> : <Icon />}
                </span>
                <span className="sbLabel">{clip.name}</span>
                <Play aria-hidden="true" className="sbPlay" />
              </button>
            )
          })}
        </div>
      </div>
    )
  const Speaker = sounds ? Volume2 : VolumeX
  const muteLabel = sounds ? 'Mute sounds' : 'Enable sounds'
  return (
    <ToolWindow
      kind="boardTools"
      title="Soundboard"
      icon={AudioLines}
      close={close}
      actions={
        <button
          className="gnBare"
          aria-label={muteLabel}
          title={muteLabel}
          aria-pressed={!sounds}
          onClick={() => enable(!sounds)}
        >
          <Speaker />
        </button>
      }
    >
      <div className="sbTabs">
        <button aria-pressed={!levels} onClick={() => setLevels(false)}>
          <AudioLines />
          Sounds
        </button>
        <button aria-pressed={levels} onClick={() => setLevels(true)}>
          <SlidersHorizontal />
          Voice levels
        </button>
      </div>
      <div className="sbScroll" key={levels}>
        {levels ? (
          <VoiceLevels {...mix} />
        ) : (
          <>
            <div className="sbMode">
              <Toggle
                checked={previewOnly}
                onChange={(e) => setPreviewOnly(e.target.checked)}
              >
                <Headphones />
                Preview only
              </Toggle>
              <p role="status">
                {blocked ||
                  (previewOnly
                    ? 'Only you hear these sounds.'
                    : 'Everyone in the call can hear these sounds.')}
              </p>
            </div>
            {group('Sound effects', effects)}
            {group('Network sounds', library)}
          </>
        )}
      </div>
      {!levels && (
        <div className="sbFooter">
          <label htmlFor="soundboardVolume">
            <Speaker />
            Volume
          </label>
          <input
            id="soundboardVolume"
            aria-label="Soundboard volume"
            type="range"
            min="0"
            max="100"
            value={boardVolume}
            disabled={!sounds}
            onChange={(e) => setBoardVolume(+e.target.value)}
          />
          <output>{sounds ? boardVolume + '%' : 'Off'}</output>
        </div>
      )}
    </ToolWindow>
  )
}
