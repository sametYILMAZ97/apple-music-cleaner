import { existsSync, readFileSync } from 'node:fs'
import type { Song } from './music.ts'

export type Group = 'duplicate' | 'new' | 'check' | 'trusted' | 'reviewed'

export type SeedSong = {
  id: string
  title: string
  artist: string
  album: string | null
  durationSec: number
  year: number | null
  genre: string
  likedOn: ('spotify' | 'youtube')[]
  group: Group
  related: string[]
}

/** The list is optional. Without it every song belongs to the group `other`. */
export function loadSeed(name = 'deck-seed.json'): SeedSong[] {
  const file = new URL(`../${name}`, import.meta.url)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).songs : []
}

export function compare(library: Song[], seed: SeedSong[]) {
  const live = new Map(library.map((s) => [s.id, s]))
  const known = new Set(seed.map((s) => s.id))
  return {
    missing: seed.filter((s) => !live.has(s.id)),
    added: library.filter((s) => !known.has(s.id)),
    changed: seed.filter((s) => {
      const now = live.get(s.id)
      return now && (now.title !== s.title || now.artist !== s.artist || Math.abs(now.durationSec - s.durationSec) > 1)
    }),
  }
}
