// Where whole records lie in a zone. Only numbers, so a test can check them.

export type Spot = { left: number; bottom: number; size: number }

/** More kept records than this are not drawn. The numeral still counts them. */
export const DRAWN = 100
/** The first record that is drawn. The oldest ones go in whole rows of five, or every record would move to another column. */
export const firstDrawn = (count: number) => Math.ceil(Math.max(0, count - DRAWN) / 5) * 5
/** A record covers 38 % of the one beside it, so a part of every label shows. */
const STEP = 0.62

/** The kept records climb from the floor of their zone, the oldest first. With more records they get smaller and take more columns. */
export function keptSpots(width: number, height: number, count: number): Spot[] {
  let [columns, size, rise] = [2, 0, 0]
  for (; ; columns++) {
    size = Math.min(width / (1 + STEP * (columns - 1)), height * 0.34)
    // The same for a few records, so the first ones do not move.
    rise = (height - size) / (Math.max(15, count) - 1)
    if (columns === 5 || columns * rise >= (columns === 2 ? 0.46 : 0.6) * size) break
  }
  return Array.from({ length: count }, (_, i) => ({ left: (i % columns) * STEP * size, bottom: i * rise, size }))
}

/** Rows of records that climb from the floor, the newest on top: as big as the room allows, 150 at most. */
export function rowSpots(width: number, height: number, count: number): Spot[] {
  const row = (size: number) => Math.max(1, Math.floor((width - size) / (STEP * size)) + 1)
  let size = Math.min(150, width)
  while (size > 24 && size * (1 + 0.55 * (Math.ceil(count / row(size)) - 1)) > height * 0.72) size -= 2
  return Array.from({ length: count }, (_, i) => ({ left: (i % row(size)) * STEP * size, bottom: Math.floor(i / row(size)) * 0.55 * size, size }))
}
