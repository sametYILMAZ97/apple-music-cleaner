// The numbers of the library map. No drawing here, so it can be tested.

/** The size of a square and its gap, in px. The biggest that fits wins. */
const PITCHES = [8, 7, 6, 5, 4]
/** How many songs one square stands for. */
const PER = [1, 2, 5, 10, 25, 50, 100]

type Squares = { per: number; pitch: number; cols: number; rows: number; parts: number[] }

/**
 * One square for each song of `counts` (the groups, in their order), in a map `width` px wide that may be `room` px high.
 * One square for one song is worth more height: with the smallest squares the map may be 1.5 times as high.
 * A library that does not fit even then gets one square for 2 or more songs. A group with songs always keeps a square.
 */
export function squares(counts: readonly number[], width: number, room: number): Squares {
  let plan: Squares = { per: 1, pitch: 4, cols: 1, rows: 0, parts: counts.map(() => 0) }
  for (const per of PER) {
    const parts = counts.map((n) => (n ? Math.max(1, Math.round(n / per)) : 0))
    const all = parts.reduce((sum, n) => sum + n, 0)
    for (const pitch of PITCHES) {
      // The last square of a row needs no gap after it.
      const cols = Math.max(1, Math.floor((width + 1) / pitch))
      plan = { per, pitch, cols, rows: Math.ceil(all / cols), parts }
      if (plan.rows * pitch <= (per === 1 && pitch === 4 ? room * 1.5 : room)) return plan
    }
  }
  return plan
}

/** Rounded, because it is an estimate. */
export function time(seconds: number) {
  const min = Math.round(seconds / 60)
  return min < 1 ? 'Less than 1 min' : min < 90 ? `About ${min} min` : `About ${Math.round(min / 60)} h`
}
