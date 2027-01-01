import { share } from './measure.ts'

// What the page of a deletion shows, worked out from real counts. No drawing here, so it can be tested.

/**
 * The count of the library after a deletion, or null when it is not known.
 * The app counts after every 25 songs and at the end. When it stopped after more songs than that, the last count is old.
 */
export const countNow = (run: { status: string; countBefore: number | null; countAfter: number | null }, deleted: number) =>
  run.status === 'stopped' && run.countBefore !== null && run.countAfter !== null && run.countBefore - run.countAfter !== deleted ? null : run.countAfter

const STEPS = [1, 5, 10, 50, 100, 500, 1000, 5000, 10_000, 50_000]
/** The least room between two numbers of the scale. */
const ROOM = 48
/** A number closer than this to one of the two counts gives way to it. */
const NEAR = 96

type LibraryMark = { at: number; x: number; kind: 'lost' | 'number' | 'small' }

/**
 * The scale from the count before to the count now, `width` px wide. It counts down from left to right, like the deletion.
 * It has one tall mark for each song the library lost. When they are too close they join to a band.
 * Null when the library lost nothing.
 */
export function libraryScale(before: number, after: number, width: number) {
  const lost = before - after
  if (lost <= 0 || width <= 0) return null
  const range = (step: number) => {
    // 30 % more at each end, so the two counts do not stand at the edge. A library has no count below 0.
    const more = Math.max(step, Math.ceil(lost * 0.3))
    const from = Math.ceil((before + more) / step) * step
    const to = Math.max(0, Math.floor((after - more) / step) * step)
    return { step, from, to, px: width / (from - to) }
  }
  const fits = STEPS.filter((s) => s >= lost / 6).map(range)
  const { step, from, to, px } = fits.find((r) => r.step * r.px >= ROOM) ?? fits[fits.length - 1] ?? range(STEPS[STEPS.length - 1])
  const x = (count: number) => (from - count) * px

  const marks: LibraryMark[] = []
  const numbers: { at: number; x: number }[] = []
  // Small marks need 4 px each. In a big scale only every fifth is drawn, then only the numbers.
  const every = [1, 5, 50].find((n) => n * px >= 4 && step % n === 0) ?? step
  for (let at = from; at >= to; at -= every) {
    if (at > before || at <= after) marks.push({ at, x: x(at), kind: at % step === 0 ? 'number' : 'small' })
    if (at % step === 0 && Math.min(Math.abs(at - before), Math.abs(at - after)) * px > NEAR && x(at) > 24 && width - x(at) > 24) numbers.push({ at, x: x(at) })
  }
  const band = px < 2
  if (!band) for (let at = before; at > after; at--) marks.push({ at, x: x(at), kind: 'lost' })
  return {
    marks,
    numbers,
    /** Instead of the tall marks: where the band starts, and how wide it is. */
    band: band ? { x: x(before), width: lost * px } : null,
    /** The width of a tall mark. */
    thick: Math.max(1, Math.min(3, px - 1)),
    before: x(before),
    after: x(after),
  }
}

export type SongState = 'deleted' | 'skipped' | 'now' | 'left'

/** One mark for each song of a deletion, in order. With less than 5 px for a mark, one stands for `per` songs. */
export const songMarks = (states: readonly SongState[], width: number): { marks: SongState[]; per: number } => share(states, width, 5, 'left')
