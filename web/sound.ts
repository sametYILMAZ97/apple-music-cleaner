import { useSyncExternalStore } from 'react'
import type { Clip } from '../server/db.ts'
import { api, message, onPhone } from './api.ts'

type Source = 'preview' | 'music' | null
type State = { songId: string | null; source: Source; playing: boolean; note: string }

const place = onPhone ? 'on your Mac. The sound comes from there.' : 'on this Mac'
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='

// One element for everything: Safari only allows sound on an element that a click has started.
const audio = new Audio()
let state: State = { songId: null, source: null, playing: false, note: '' }
let turn = 0
/** Music needs a moment to start. */
let starting = false
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

audio.onplay = () => state.source === 'preview' && set({ playing: true })
audio.onpause = () => state.source === 'preview' && set({ playing: false })

export const useSound = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

/** Call this inside a click, before any await. */
export function unlock() {
  audio.src = SILENCE
  audio.play().catch(() => {})
}

export function stop() {
  turn++
  audio.pause()
  if (state.source === 'music') api('music', { action: 'pause' }).catch(() => {})
  set({ songId: null, source: null, playing: false, note: '' })
}

async function playInMusic(songId: string, percent: number, mine: number) {
  starting = true
  set({ source: 'music', note: `Starting in Music${onPhone ? ' on your Mac' : ''}…` })
  try {
    await api('music', { action: 'play', songId, percent })
    if (mine !== turn) return
    starting = false
    set({ playing: true, note: percent ? `Playing in Music ${place}` : `Full song in Music ${place}` })
  } catch (err) {
    if (mine === turn) set({ source: null, note: `No sound: ${message(err)}` })
  }
}

export async function play(song: { id: string; clip?: Clip | null }) {
  stop()
  const mine = turn
  set({ songId: song.id, note: 'Loading…' })
  const clip =
    song.clip ??
    (await api<{ clip: Clip | null }>('clip', { songId: song.id }).then(
      (r) => r.clip,
      () => null,
    ))
  if (mine !== turn) return
  if (!clip?.previewUrl) return playInMusic(song.id, 33, mine)

  set({ source: 'preview', note: clip.status === 'match' ? 'Preview' : 'Preview may be another version' })
  audio.src = clip.previewUrl
  // An offline preview can hang for a long time, so give up early.
  const slow = setTimeout(() => {
    if (mine !== turn || audio.readyState >= 2) return
    void playInMusic(song.id, 33, mine)
    audio.pause()
  }, 4000)
  try {
    await audio.play()
  } catch (err) {
    if (mine !== turn || state.source !== 'preview') return
    if (err instanceof Error && err.name === 'NotAllowedError') set({ note: onPhone ? 'Tap the artwork to play' : 'Press Space or click the artwork to play' })
    else await playInMusic(song.id, 33, mine)
  } finally {
    clearTimeout(slow)
  }
}

export function playFull(songId: string) {
  stop()
  set({ songId })
  void playInMusic(songId, 0, turn)
}

export function toggle(song: { id: string; clip?: Clip | null }) {
  if (state.source === 'preview' && state.songId === song.id) {
    if (audio.paused) audio.play().catch(() => {})
    else audio.pause()
  } else if (state.source === 'music' && state.songId === song.id) {
    // Music would pause after its start, but the app would show that it plays.
    if (starting) return stop()
    const playing = !state.playing
    set({ playing })
    api('music', { action: 'toggle' }).catch((err) => set({ note: message(err) }))
  } else void play(song)
}

export function skip() {
  if (state.source === 'preview') audio.currentTime = Math.min(audio.currentTime + 15, audio.duration || 0)
  else if (state.source === 'music') api('music', { action: 'skip' }).catch((err) => set({ note: message(err) }))
}

addEventListener('pagehide', () => {
  if (state.source === 'music') navigator.sendBeacon('/api/music', JSON.stringify({ action: 'pause' }))
})
