import { share } from './measure.ts'

// What the page of a deletion shows, worked out from real counts. No drawing here, so it can be tested.

/**
 * The count of the library after a deletion, or null when it is not known.
 * The app counts after every 25 songs and at the end. When it stopped after more songs than that, the last count is old.
 */
export const countNow = (run: { status: string; countBefore: number | null; countAfter: number | null }, deleted: number) =>
  run.status === 'stopped' && run.countBefore !== null && run.countAfter !== null && run.countBefore - run.countAfter !== deleted ? null : run.countAfter

/** So long a record falls, breaks and comes to rest, in ms. */
const FALL = 1800
/** How long the words of a deletion stay after its end, in ms. Else its last record breaks over the words of the result. `fell`: when the last song went, 0 when that was before the page opened. */
export const staysFor = (fell: number, now: number) => Math.max(0, fell + FALL - now)

/** The heap stays this far below the words: the room for it, and then the place of the words above its real top. */
const AIR = 30
const GAP = 34
/** With less room than this for the heap, the words get smaller. */
const LEAST = 84

/**
 * The red field is `height` px high inside, and its words need `words` px.
 * `high`: the heap may get this high, and never more than 45 % of the field. `tight`: the words are too large.
 * `tall(top)`: the height of the words over a heap of `top` px. They never get less than they need.
 */
export function fieldRoom(height: number, words: number) {
  const free = height - words - AIR
  return {
    high: Math.max(0, Math.floor(Math.min(height * 0.45, free))),
    tight: free < LEAST,
    tall: (top: number) => Math.max(words, Math.floor(height - top - GAP)),
  }
}

/**
 * The height of the rows in view, so they share the `left` px below them. `high`: how high they are now.
 * The low ones grow first, a row with much text is high enough. None grows by more than `most`.
 */
export function shared(high: readonly number[], left: number, most: number) {
  const low = Math.min(...high)
  let row = low
  while (row < low + most && high.reduce((sum, h) => sum + Math.max(0, row + 1 - h), 0) <= left) row++
  return row
}

export type SongState = 'deleted' | 'skipped' | 'now' | 'left'

/** One mark for each song of a deletion, in order. With less than 5 px for a mark, one stands for `per` songs. */
export const songMarks = (states: readonly SongState[], width: number): { marks: SongState[]; per: number } => share(states, width, 5, 'left')
