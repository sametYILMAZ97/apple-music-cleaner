import { clock } from './measure.ts'

// The places on the stage of the swipe page, worked out from its size. No drawing here, so it can be tested.

/** Under this width of the window the page has one column. */
export const COLUMN = 1024

/**
 * The width of the record in the middle of a stage of `width` x `height` px. In a small window it leaves more room for the facts.
 * `tick`: the size of the numbers on the ring. Larger ones need more room above and below.
 */
export const recordSize = (width: number, height: number, tick: number) =>
  Math.floor(Math.max(260, Math.min(height - 128 * Math.max(1, (0.9 * tick) / 12), width * (width < 900 ? 0.51 : 0.545), 760)))

/** The corners stand so far away from the edge of the stage. */
export const insetOf = (windowWidth: number) => Math.min(28, Math.max(16, windowWidth * 0.015))

/** A stage, and the circle in its middle that no letter may enter. */
export type Stage = { width: number; height: number; inset: number; clear: number }

/** How wide a thing in a corner may be when its inner edge is `y` px away from the upper or lower edge of the stage. */
export function roomAt({ width, height, inset, clear }: Stage, y: number) {
  const up = Math.max(0, height / 2 - y)
  return width / 2 - inset - (up >= clear ? 0 : Math.sqrt(clear * clear - up * up))
}

/** One column: the room the ring needs around the record, so no number and no time plate leaves the stage. Longer times are wider. */
const ABOVE = 56
const beside = (seconds: number) => 40 + clock(seconds).length * 7
/** With less than this the ring gives way, or the record would be too small to throw. */
const LEAST = 120
/**
 * The width of the record in one column, in a free place of `width` x `height` px. `ring`: there is room for the ring.
 * `most`: what the width alone allows, so nothing gives way for a height that would not help.
 */
export function columnRecord(width: number, height: number, seconds: number) {
  const most = Math.floor(width - 2 * beside(seconds))
  const size = Math.floor(Math.min(most, height - 2 * ABOVE))
  if (size >= LEAST) return { size, most, ring: true }
  return { size: Math.max(0, Math.floor(Math.min(most, height - 8))), most, ring: false }
}
