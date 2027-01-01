import type { Mark } from '../server/app.ts'

// Counts and times as text, and what the rulers show, worked out from real numbers. No drawing here, so it can be tested.

const two = (n: number) => String(n).padStart(2, '0')

/** "1,105". */
export const number = (n: number) => n.toLocaleString('en')
/** "song" or "songs". */
export const songWord = (n: number) => (n === 1 ? 'song' : 'songs')
/** "1 song", "1,105 songs". */
export const songs = (n: number) => `${number(n)} ${songWord(n)}`

/** Seconds as m:ss. From one hour: h:mm:ss. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

export type Place = 'keep' | 'remove' | 'now' | 'come'

/** The least width of one place on the ruler of a round. */
const PLACE = 4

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
 * When a place would be narrower than 4 px, one place stands for `per` songs, see `share`.
 */
export function roundPlaces(marks: readonly Mark[], width: number): { places: Place[]; per: number } {
  const decided = marks.filter((m) => m !== null) as Place[]
  const songs: Place[] = [...decided, ...marks.slice(decided.length).map((_, i): Place => (i ? 'come' : 'now'))]
  const { marks: places, per } = share(songs, width, PLACE, 'come')
  return { places, per }
}

/** The step of a count ruler: 5 px for a record. */
const STEP = 5

/**
 * The marks of a count ruler, from the floor up: one for each of `count` records.
 * `room` is the height they may take. When they would pass it, the step gets smaller, and then only every fifth or tenth mark is drawn.
 * A number stands at every 10, 20, 50 or 100: the first step at which two numbers are 28 px apart.
 */
export function countMarks(count: number, room: number, from = 12) {
  if (count < 1 || room <= from) return []
  const step = Math.min(STEP, (room - from) / count)
  // A round with the whole library may remove thousands.
  const every = step >= STEP / 2 ? 1 : step >= STEP / 4 ? 5 : step >= STEP / 20 ? 10 : 100
  const numbers = [10, 20, 50, 100, 200, 500, 1000, 2000].find((n) => n * step >= 28) ?? 5000
  const marks: { n: number; y: number; size: '' | 'five' | 'ten'; number: boolean }[] = []
  for (let n = every; n <= count; n += every) marks.push({ n, y: from + (n - 1) * step, size: n % 10 === 0 ? 'ten' : n % 5 === 0 ? 'five' : '', number: n % numbers === 0 })
  return marks
}

/** A number every, a middle mark every, a small mark every: in seconds. */
const TIME_STEPS = [
  [5, 5, 1],
  [10, 5, 1],
  [30, 15, 5],
  [60, 30, 15],
  [120, 60, 30],
  [300, 60, 30],
  [600, 300, 60],
  [900, 300, 60],
  [1800, 600, 300],
]

type TimeMark = { at: number; size: 'big' | 'mid' | 'small'; text?: string; edge?: 'first' | 'last' }

/**
 * The marks and numbers of the time scale of a song of `seconds`, drawn `width` px wide.
 * The step of the numbers is the first at which two numbers are at least 56 px apart. Marks closer than 3 px are left out.
 * A number too close to 0:00 or to the end gives way to them.
 */
export function timeMarks(seconds: number, width: number): TimeMark[] {
  if (!(seconds > 0) || !(width > 0)) return []
  const px = width / seconds
  const [big, mid, small] = TIME_STEPS.find(([number]) => number * px >= 56) ?? TIME_STEPS[TIME_STEPS.length - 1]
  const least = small * px >= 3 ? small : mid * px >= 3 ? mid : big
  const marks: TimeMark[] = [{ at: 0, size: 'big', text: clock(0), edge: 'first' }]
  for (let at = least; at < seconds; at += least) {
    const number = at % big === 0 && at * px >= 40 && (seconds - at) * px >= 52
    marks.push({ at, size: at % big === 0 ? 'big' : at % mid === 0 ? 'mid' : 'small', ...(number && { text: clock(at) }) })
  }
  marks.push({ at: seconds, size: 'big', text: clock(seconds), edge: 'last' })
  return marks
}
