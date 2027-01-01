import type { Mark } from '../server/app.ts'

// Counts and times as text, and what the rulers show, worked out from real numbers. No drawing here, so it can be tested.

const two = (n: number) => String(n).padStart(2, '0')

/** "1,105". */
export const number = (n: number) => n.toLocaleString('en')
/** "song" or "songs". */
export const songWord = (n: number) => (n === 1 ? 'song' : 'songs')
/** "1 song", "1,105 songs". */
export const songs = (n: number) => `${number(n)} ${songWord(n)}`

/** A word of one or two letters stays with the next word: "a sun" never breaks there. For titles. */
export const bind = (text: string) => text.replace(/(^|\s)(\S{1,2})\s/g, '$1$2\u00a0')

/** Seconds as m:ss. From one hour: h:mm:ss. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

export type Place = 'keep' | 'remove' | 'now' | 'come'

/**
 * One mark for each song, in order. When a mark would be narrower than `least` px, one stands for `per` songs.
 * The marks then share the songs fairly: each one shows the kind that is most behind. With only the majority of its own songs, a kind that is rare everywhere would never show.
 * The song of `now` never gets lost in a group, and after it come only songs of the kind `rest`.
 */
export function share<T extends string>(songs: readonly (T | 'now')[], width: number, least: number, rest: T): { marks: (T | 'now')[]; per: number } {
  const per = [1, 2, 5, 10, 20, 50, 100].find((n) => !width || width / Math.ceil(songs.length / n) >= least) ?? 1000
  if (per === 1) return { marks: [...songs], per }
  const marks: (T | 'now')[] = []
  /** How many songs of each kind no mark stands for yet. */
  const open = new Map<T | 'now', number>()
  for (let i = 0; i < songs.length; i += per) {
    const part = songs.slice(i, i + per)
    if (part.includes('now') || part[0] === rest) {
      marks.push(part.includes('now') ? 'now' : rest)
      continue
    }
    for (const kind of part) open.set(kind, (open.get(kind) ?? 0) + 1)
    const [most] = [...open].reduce((a, b) => (b[1] > a[1] ? b : a))
    open.set(most, open.get(most)! - per)
    marks.push(most)
  }
  return { marks, per }
}

/**
 * The places of the ruler of a round, from the left: the decided songs in their order, the song of now, the songs to come.
 * A song set to "later" is not decided, so it moves to the end.
 * When a place would be narrower than `least` px, one place stands for 10 songs (or 100) and shows the decision most of them got.
 * The song of now never gets lost in a group.
 */
export function roundPlaces(marks: readonly Mark[], width: number, least = 4): { places: Place[]; per: number } {
  const decided = marks.filter((m) => m !== null)
  const songs: Place[] = [...decided, ...marks.slice(decided.length).map((_, i): Place => (i ? 'come' : 'now'))]
  const per = [1, 10, 100].find((n) => !width || width / Math.ceil(songs.length / n) >= least) ?? 1000
  if (per === 1) return { places: songs, per }
  const places: Place[] = []
  for (let i = 0; i < songs.length; i += per) {
    const part = songs.slice(i, i + per)
    const kept = part.filter((p) => p === 'keep').length
    const removed = part.filter((p) => p === 'remove').length
    // With as many of both, the first one counts.
    places.push(part.includes('now') ? 'now' : part[0] === 'come' ? 'come' : kept === removed ? part[0] : kept > removed ? 'keep' : 'remove')
  }
  return { places, per }
}

/** The ruler of the library: one mark for every 6 px, never more marks than songs. `done` of them are black: the share that is checked. One song that is checked shows, and so does one that is left. */
export function libraryMarks(done: number, total: number, width: number) {
  const count = Math.min(total, Math.floor(width / 6))
  return { count, done: done > 0 && count > 0 ? Math.min(done < total ? count - 1 : count, Math.max(1, Math.round((done / total) * count))) : 0 }
}

/** How full each of the 20 places of a level bar is, from 0 to 1. */
export const levelPlaces = (value: number, of: number) => Array.from({ length: 20 }, (_, i) => Math.min(1, Math.max(0, (of > 0 ? value / of : 0) * 20 - i)))
