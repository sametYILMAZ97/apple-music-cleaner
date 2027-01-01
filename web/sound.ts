import { useSyncExternalStore } from 'react'
import type { Clip } from '../server/db.ts'
import type { Place } from '../server/music.ts'
import { api, message, onPhone } from './api.ts'

type Source = 'preview' | 'music' | null
/**
 * `full`: the whole song from its start, not from one third. `failed`: the note is an error.
 * `placed`: the place in the song is known, so `place()` answers. Without it show no place, no pointer and no band.
 */
type State = { songId: string | null; source: Source; playing: boolean; note: string; full: boolean; failed: boolean; placed: boolean }

const mac = onPhone ? 'on your Mac. The sound comes from there.' : 'on this Mac'
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='
const NOTHING: State = { songId: null, source: null, playing: false, note: '', full: false, failed: false, placed: false }

// One element for everything: Safari only allows sound on an element that a click has started.
const audio = new Audio()
let state = NOTHING
let turn = 0
/** What the note says when there is no error and nothing to ask of him. */
let usual = ''
/** Music needs a moment to start. */
let starting = false
/** The last answer of Music: where the song was, and when I got it. */
let reading: (Place & { at: number }) | null = null
/** Counts the questions to Music. An answer to an old question is not used. */
let asked = 0
let timer: ReturnType<typeof setTimeout> | undefined
/** The parts of the song that were heard, as [from, to] in seconds. */
let parts: [number, number][] = []
let heardAt = 0
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  // Music answers every second. Only a real change draws the page again.
  if (Object.entries(next).every(([key, value]) => state[key as keyof State] === value)) return
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

/** A preview has a place once the browser knows its length. */
const previewPlaced = () => state.source === 'preview' && audio.duration > 0 && Number.isFinite(audio.duration)

// The browser may have asked for a click first. Once it plays, that note is old.
audio.onplay = () => state.source === 'preview' && set({ playing: true, placed: previewPlaced(), note: usual })
audio.onpause = () => state.source === 'preview' && set({ playing: false })
audio.ondurationchange = () => !audio.paused && previewPlaced() && set({ placed: true })
audio.ontimeupdate = () => state.source === 'preview' && state.placed && hear(audio.currentTime)

export const current = () => state

export const useSound = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    current,
  )

/**
 * Where the sound is now and how long it is, in seconds. Null while that is not known: show no place then, never a guess.
 * Not a part of the state: read it for every frame while `placed` is true.
 */
export function place(): { seconds: number; length: number } | null {
  if (!state.placed) return null
  if (state.source === 'preview') return { seconds: audio.currentTime, length: audio.duration }
  if (!reading) return null
  // Between two answers of Music the song runs on with the clock.
  const seconds = reading.seconds + (state.playing ? (performance.now() - reading.at) / 1000 : 0)
  return { seconds: Math.min(seconds, reading.length), length: reading.length }
}

/** The parts of the song that were heard, as [from, to] in seconds. The last one ends where the sound is now. */
export function heard(): [number, number][] {
  const now = place()
  return parts.map(([from, to], i) => [from, now && i === parts.length - 1 && now.seconds < to + 2.5 ? Math.max(to, now.seconds) : to])
}

/** Adds a place to the heard parts. A jump starts a new part: 15 s forward, or a seek in Music itself. */
function hear(seconds: number) {
  const last = parts.at(-1)
  // A pause is no reason to believe a jump.
  const passed = Math.min((performance.now() - heardAt) / 1000, 3)
  heardAt = performance.now()
  if (last && seconds > last[1] - 0.5 && seconds < last[1] + passed + 1.5) last[1] = Math.max(last[1], seconds)
  else parts.push([seconds, seconds])
}

/** Asks Music where the song is: now, and then once a second while it plays there. */
async function follow(mine: number) {
  clearTimeout(timer)
  const ask = ++asked
  const found = await api<{ place: Place | null }>('music', { action: 'position' }).then(
    (r) => r.place,
    () => undefined,
  )
  if (mine !== turn || ask !== asked || state.source !== 'music') return
  // Music does not play this song any more: it ended, or something else started there.
  if (found === null) {
    reading = null
    parts = []
    return set({ ...NOTHING, songId: state.songId })
  }
  if (found?.songId === state.songId) {
    reading = { ...found, at: performance.now() }
    hear(found.seconds)
    // He can pause in Music itself.
    set({ placed: true, playing: found.playing })
  } else {
    // No answer is no place. A clock would be wrong as soon as he seeks in Music.
    reading = null
    set({ placed: false })
  }
  if (state.playing) timer = setTimeout(() => void follow(mine), 1000)
}

/** Call this inside a click, before any await. */
export function unlock() {
  audio.src = SILENCE
  audio.play().catch(() => {})
}

export function stop() {
  turn++
  clearTimeout(timer)
  audio.pause()
  if (state.source === 'music') api('music', { action: 'pause' }).catch(() => {})
  reading = null
  parts = []
  set(NOTHING)
}

async function playInMusic(songId: string, percent: number, mine: number) {
  starting = true
  usual = `Starting in Music${onPhone ? ' on your Mac' : ''}…`
  set({ source: 'music', full: !percent, placed: false, note: usual })
  try {
    await api('music', { action: 'play', songId, percent })
    if (mine !== turn) return
    starting = false
    usual = percent ? `Playing in Music ${mac}` : `Full song in Music ${mac}`
    set({ playing: true, note: usual, failed: false })
    void follow(mine)
  } catch (err) {
    if (mine === turn) set({ source: null, failed: true, note: `No sound: ${message(err)}` })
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

  usual = clip.status === 'match' ? 'Preview' : 'Preview may be another version'
  set({ source: 'preview', note: usual })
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
    if (err instanceof Error && err.name === 'NotAllowedError') set({ note: onPhone ? 'Tap the record to play' : 'Press Space or click the record to play' })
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

/** After a command to Music: its answer is the truth, also when the command failed. */
function command(action: 'toggle' | 'skip') {
  const mine = turn
  // An answer that is on its way is about the time before this command.
  asked++
  clearTimeout(timer)
  api('music', { action })
    .then(
      // It works again, so an old error goes.
      () => mine === turn && set({ note: usual, failed: false }),
      (err) => mine === turn && set({ note: message(err), failed: true }),
    )
    .then(() => {
      // While Music still starts the song, there is no place to ask for.
      if (mine === turn && !starting) void follow(mine)
    })
}

export function toggle(song: { id: string; clip?: Clip | null }) {
  if (state.source === 'preview' && state.songId === song.id) {
    if (audio.paused) audio.play().catch(() => {})
    else audio.pause()
  } else if (state.source === 'music' && state.songId === song.id) {
    // Music would pause after its start, but the app would show that it plays.
    if (starting) return stop()
    set({ playing: !state.playing })
    command('toggle')
  } else void play(song)
}

export function skip() {
  if (state.source === 'preview') audio.currentTime = Math.min(audio.currentTime + 15, audio.duration || 0)
  else if (state.source === 'music') command('skip')
}

addEventListener('pagehide', () => {
  if (state.source === 'music') navigator.sendBeacon('/api/music', JSON.stringify({ action: 'pause' }))
})
