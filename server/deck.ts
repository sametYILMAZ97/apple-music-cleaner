import { sameArtist, titleKey } from './match.ts'
import type { Song } from './music.ts'
import type { Group, SeedSong } from './seed.ts'

export type Decision = 'keep' | 'remove' | 'later'
export type DecisionRow = { id: number; songId: string; decision: Decision | 'undo'; undoes: number | null }

/** `other` songs are not in the seed file. `kept` brings back songs I already kept. */
export type DeckGroup = Exclude<Group, 'duplicate'> | 'other' | 'kept'
export type DeckFilter = { group?: DeckGroup; artist?: string; genre?: string; sameTitle?: boolean }

const ORDER: DeckGroup[] = ['new', 'check', 'other', 'trusted']

export type Library = ReturnType<typeof indexLibrary>

export function indexLibrary(songs: Song[], seed: SeedSong[]) {
  const byId = new Map(songs.map((s) => [s.id, s]))
  const seedById = new Map(seed.map((s) => [s.id, s]))
  const byTitle = Map.groupBy(songs, (s) => titleKey(s.title))
  return {
    songs,
    byId,
    seedById,
    group: (id: string) => seedById.get(id)?.group ?? 'other',
    /** Songs with the same title, from the seed file and from the live library. */
    related(song: Song): Song[] {
      const fromSeed = (seedById.get(song.id)?.related ?? []).flatMap((id) => byId.get(id) ?? [])
      const found = new Set([...fromSeed, ...(byTitle.get(titleKey(song.title)) ?? [])])
      found.delete(song)
      return [...found]
    },
  }
}

function shuffle<T>(list: T[], random: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/** Every song that may come up, in order. Marked songs and known duplicates never do. */
export function buildDeck(library: Library, verdicts: Map<string, 'keep' | 'remove'>, filter: DeckFilter = {}, random = Math.random): Song[] {
  const wanted = library.songs.filter((s) => {
    const group = library.group(s.id)
    if (group === 'duplicate') return false
    if (verdicts.get(s.id) !== (filter.group === 'kept' ? 'keep' : undefined)) return false
    if (filter.group && filter.group !== 'kept' && group !== filter.group) return false
    if (!filter.group && group === 'reviewed') return false
    if (filter.artist && s.artist !== filter.artist) return false
    if (filter.genre && s.genre !== filter.genre) return false
    return !filter.sameTitle || library.related(s).some((r) => !sameArtist(r.artist, s.artist))
  })
  if (filter.group) return filter.group === 'trusted' ? shuffle(wanted, random) : wanted
  return ORDER.flatMap((group) => {
    const songs = wanted.filter((s) => library.group(s.id) === group)
    return group === 'trusted' ? shuffle(songs, random) : songs
  })
}

/** Replays the log of one session. "Later" songs wait at the end. */
export function replay(songIds: string[], rows: DecisionRow[]) {
  const undone = new Set(rows.map((r) => r.undoes))
  const valid = rows.filter((r) => r.decision !== 'undo' && !undone.has(r.id))
  const last = new Map(valid.map((r) => [r.songId, r]))
  const open = songIds.filter((id) => !last.has(id))
  const later = valid.filter((r) => r.decision === 'later' && last.get(r.songId) === r).map((r) => r.songId)
  /** Kept and removed songs in the order they were thrown. Only the last row of a song counts. */
  const thrown = valid.filter((r) => r.decision !== 'later' && last.get(r.songId) === r)
  const ids = (decision: Decision) => thrown.filter((r) => r.decision === decision).map((r) => r.songId)
  const removedIds = ids('remove')
  return {
    queue: [...open, ...later],
    removed: removedIds.length,
    done: songIds.length - open.length - later.length,
    lastRow: valid.at(-1),
    removedIds,
    keptIds: ids('keep'),
    /** What was decided, in this order. A "later" song gets its place when it comes back, so no mark ever moves. */
    marks: thrown.map((r) => r.decision as 'keep' | 'remove'),
  }
}
