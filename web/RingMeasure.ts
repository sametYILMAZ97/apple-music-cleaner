import { clock } from './measure.ts'

// The places of the ring around the record, worked out from real times. No drawing here, so it can be tested.

/** The size of the numbers on a ring or a scale in px. It grows a little with the window. */
export const tickSize = (windowWidth: number) => Math.min(15, Math.max(12, windowWidth * 0.008))

/** How far the parts stand from the edge of the record, for numbers of 12 px. All of it grows with the numbers. */
const ARC = 13
const LINE = 25
const ROOM = 84
/** Numbers from one hour on are wider. */
const HOUR = 14
/** The opening at the top is never smaller, in degrees. */
const OPEN = 9

/**
 * The free circle: no letter of the page comes closer to the middle of the record than this.
 * `size` is the width of the record, `tick` the size of the numbers.
 */
export const freeCircle = (size: number, seconds: number, tick: number) => size / 2 + (ROOM + (seconds >= 3600 ? HOUR : 0)) * (tick / 12)

/** A number every, a middle mark every, a small mark every: in seconds. */
const STEPS = [
  [5, 5, 1],
  [10, 5, 1],
  [30, 5, 1],
  [60, 15, 5],
  [120, 30, 10],
  [300, 60, 30],
  [600, 300, 60],
  [900, 300, 60],
  [1800, 600, 300],
  [3600, 1800, 600],
]

export type RingMark = { at: number; size: 'big' | 'mid' | 'small' }
export type RingNumber = { at: number; text: string; x: number; y: number; width: number }

/** Everything on the ring of one song that does not change while it plays. `seconds`: the length of what plays. */
export function ringOf(seconds: number, size: number, tick: number) {
  const k = tick / 12
  const char = 0.585 * tick
  const r = size / 2
  const arc = r + ARC * k
  const line = r + LINE * k
  const side = Math.ceil(2 * freeCircle(size, seconds, tick)) + 8
  const c = side / 2
  // The opening is as wide as the two numbers beside it need, with 12 px between them.
  const open = Math.max(OPEN, ((((clock(0).length + clock(seconds).length) / 2) * char + 12) / (line + 21 * k)) * (180 / Math.PI))
  /** The angle of a time, clockwise. 0:00 stands right of the opening, the end left of it. */
  const angle = (at: number) => ((-90 + open / 2 + (Math.min(seconds, Math.max(0, at)) / seconds) * (360 - open)) * Math.PI) / 180
  const point = (a: number, q: number): [x: number, y: number] => [c + Math.cos(a) * q, c + Math.sin(a) * q]
  /** How many px of the line one second takes. */
  const px = (((360 - open) / 360) * 2 * Math.PI * line) / seconds

  const number = (at: number): RingNumber => {
    const a = angle(at)
    const text = clock(at)
    // At the sides a number stands further out, and a longer one even more.
    const [x, y] = point(a, line + 21 * k + Math.abs(Math.cos(a)) * (8 * k + Math.max(0, text.length - 4) * char * 0.5))
    return { at, text, x, y, width: text.length * char }
  }
  // The step of the numbers is the first at which two of them are 130 px apart. Marks closer than 4 px are left out.
  const [big, mid, small] = STEPS.find(([step]) => step * px >= 130) ?? STEPS[STEPS.length - 1]
  const least = small * px >= 4 ? small : mid * px >= 4 ? mid : big
  const marks: RingMark[] = []
  const numbers: RingNumber[] = [number(0)]
  for (let at = 0; at < seconds; at += least) {
    const kind = at % big === 0 ? 'big' : at % mid === 0 ? 'mid' : 'small'
    marks.push({ at, size: kind })
    // A number too close to the end gives way to it.
    if (kind === 'big' && at && (seconds - at) * px > 46 * k) numbers.push(number(at))
  }
  marks.push({ at: seconds, size: 'big' })
  numbers.push(number(seconds))
  return { k, r, arc, line, side, marks, numbers, angle, point }
}
export type RingPlan = ReturnType<typeof ringOf>

/** The small plate with the time at the end of the hand, and the numbers that do not lie under it. */
export function plateOf({ k, line, angle, point, numbers }: RingPlan, at: number, tick: number) {
  const a = angle(at)
  const text = clock(at)
  const width = text.length * 0.63 * tick + 12
  const height = 22 * k
  const [x, y] = point(a, line + 19 * k + Math.abs(Math.cos(a)) * 8 * k)
  const free = numbers.filter((n) => Math.abs(n.x - x) >= width / 2 + Math.max(20 * k, n.width / 2 + 4) || Math.abs(n.y - y) >= 20 * k)
  return { text, x, y, width, height, numbers: free }
}
