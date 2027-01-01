import { zoomIn } from './physics.ts'

// The scale of a measuring box: one mark is one song. Only numbers, so a test can check them.

/** What lies in a box: how many songs, how high the highest thing is, and how far the heap went down through the floor. In real pixels. */
export type Level = { count: number; top: number; sunk: number }
/** Where the line stands above the floor, and the height of one song. `line` is null in an empty box. */
export type Measured = { line: number | null; step: number; sunk: number }

/** The line stands so far above the highest thing. */
const OVER = 5
/** Two numbers of the scale are at least so far apart. */
const APART = 52

/** The records of a heap are as large on the start page as on the swipe page in the same window. 26 px are the padding and the edges of the panel there. */
export const boxZoom = (windowWidth: number) => zoomIn(Math.max(184, Math.min(296, windowWidth * 0.156)) - 26)

/** The step comes from the real height of the heap. So the line always stands exactly at the count, and the floor at the songs that are already below. */
export function measured(height: number, { count, top, sunk }: Level): Measured {
  if (!count) return { line: null, step: Math.max(6, height / 60), sunk: 0 }
  return { line: top + OVER, step: (top + OVER + sunk) / count, sunk }
}

export type Mark = { n: number; y: number; long: number }

/**
 * The marks and the numbers of a scale, `y` from the upper edge of the box.
 * Numbers stand above the line. When none has room there, the ones below it show: each one then needs a small light plate, because the heap is behind it.
 */
export function scaleOf(height: number, { line, step, sunk }: Measured) {
  const every = step >= 4 ? 1 : step >= 1.2 ? 5 : 10
  const numbers = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((n) => n * step >= APART) ?? 10_000
  const marks: Mark[] = []
  const above: Mark[] = []
  const below: Mark[] = []
  const top = line === null ? height : height - line
  for (let n = Math.max(1, Math.ceil(sunk / step / every)) * every; ; n += every) {
    const y = height + sunk - n * step
    if (y < 6) break
    const mark = { n, y, long: n % numbers === 0 ? 15 : n % 5 === 0 ? 10 : 6 }
    marks.push(mark)
    if (n % numbers || y <= 14) continue
    if (line === null || y < top - 20) {
      if (y < height - 8) above.push(mark)
    } else if (y > top + 16 && y < height - 14) below.push(mark)
  }
  return { marks, numbers: above.length ? above : below, plates: !above.length && below.length > 0 }
}
