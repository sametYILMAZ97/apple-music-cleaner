import { seeded } from './physics.ts'

// Where the whole records lie in their box. Only numbers, so a test can check them.

/** `left` and `bottom` of a record, from the lower left corner of the box. */
export type Spot = { left: number; bottom: number }

/** The size of the records changes only at these counts, and not with each throw. */
const PLANS = [15, 25, 40, 60, 100, 150]
/** The walls and the floor are so far away. */
const WALL = 2
const FLOOR = 1
/** A new record only looks at the ones that are not deeper than this, in sizes of a record. Else thousands of them would be slow. */
const DEEP = 3.5

/** The size of the records, when there are so many. */
export function keptSize(width: number, height: number, count: number) {
  const plan = PLANS.find((n) => n >= count) ?? PLANS[PLANS.length - 1]
  return Math.max(26, Math.min(width * 0.39, Math.sqrt((0.8 * height * width) / (1.3 * plan))))
}

/** The last pile, so one more record does not count all of them again. */
let last = { width: 0, size: 0, spots: [] as Spot[], random: () => 0 }

/**
 * The pile of whole records, the oldest first. Each one lies on two others, on one and a wall, or on the floor. They touch and never cover each other.
 * A new record never moves the others. `sunk`: so far the pile went down through the floor, because it was higher than its box allows.
 */
export function keptPile(width: number, height: number, count: number) {
  const size = keptSize(width, height, count)
  if (last.width !== width || last.size !== size) last = { width, size, spots: [], random: seeded('kept') }
  const { spots, random } = last
  const [first, end] = [WALL, width - size - WALL]
  while (spots.length < count) {
    const top = spots.reduce((high, s) => Math.max(high, s.bottom), 0)
    const near = spots.filter((s) => s.bottom > top - DEEP * size)
    const floor = top < DEEP * size
    const places: Spot[] = floor ? [{ left: first, bottom: FLOOR }] : []
    for (const a of near) {
      const up = a.bottom - FLOOR
      // On the floor beside it.
      if (floor && up < size) for (const way of [-1, 1]) places.push({ left: a.left + way * Math.sqrt(size ** 2 - up ** 2), bottom: FLOOR })
      // On it and at a wall.
      for (const left of [first, end]) if (Math.abs(left - a.left) < size) places.push({ left, bottom: a.bottom + Math.sqrt(size ** 2 - (left - a.left) ** 2) })
      // On it and on its neighbour.
      for (const b of near) {
        const [x, y] = [b.left - a.left, b.bottom - a.bottom]
        const far = Math.hypot(x, y)
        if (x <= 0 || far >= 2 * size) continue
        const over = Math.sqrt(size ** 2 - far ** 2 / 4)
        const left = (a.left + b.left) / 2 - (y / far) * over
        if (left > a.left && left < b.left) places.push({ left, bottom: (a.bottom + b.bottom) / 2 + (x / far) * over })
      }
    }
    const free = places.filter((p) => p.left >= first - 0.1 && p.left <= Math.max(first, end) + 0.1 && near.every((n) => Math.hypot(n.left - p.left, n.bottom - p.bottom) >= size - 0.05))
    const lowest = Math.min(...free.map((p) => p.bottom))
    // Not always the lowest place, or they would lie in straight rows.
    const low = free.filter((p) => p.bottom < lowest + size * 0.45)
    spots.push(low[Math.floor(random() * low.length)])
  }
  const own = spots.slice(0, count)
  const peak = own.reduce((top, s) => Math.max(top, s.bottom + size), 0)
  const sunk = Math.max(0, peak - (height - Math.max(34, height * 0.12)))
  return { size, sunk, spots: sunk ? own.map((s) => ({ left: s.left, bottom: s.bottom - sunk })) : own }
}
