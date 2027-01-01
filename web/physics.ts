import Matter from 'matter-js'

const { Bodies, Body, Composite, Engine, Events, Sleeping, Vector, Vertices } = Matter

type Point = [number, number]

/** A record in a box breaks into so many pieces. */
export const PIECES = 72
/** The cracks from the hit make so many pieces: not fewer, and not more. Then the largest ones break again. */
const FIRST = [20, 36] as const
/** No piece of the second break is narrower than this share of a middle one: 4 px in a box. */
const LEAST = 0.62
/** The smallest angle between two cracks, in degrees. So no piece is a thin splinter. */
const NARROW = 30
/** The points of a crack between the hit and the edge. A break across starts at one of them. */
const STEPS = 8

const from = ([x, y]: Point, degrees: number, distance: number): Point => {
  const a = (degrees * Math.PI) / 180
  return [x + Math.cos(a) * distance, y + Math.sin(a) * distance]
}

/** Random numbers that are the same for the same text, from 0 to 1. */
export function seeded(text: string) {
  let seed = 2166136261
  for (const c of text) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), seed | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32
  }
}

/** A line across a wedge. `nodes` are the places in `points` where a piece can end. */
type Line = { points: Point[]; nodes: number[] }
/** `outline` is drawn, `solid` falls. In parts of the record size, 0 is its middle. */
type Shape = { outline: Matter.Vector[]; solid: Matter.Vector[]; middle: Matter.Vector }

const areaOf = (shape: Point[]) => Math.abs(shape.reduce((sum, [x, y], i) => sum + x * shape[(i + 1) % shape.length][1] - shape[(i + 1) % shape.length][0] * y, 0)) / 2
/** How large a piece looks: its area, and its length, or a long thin one would stay. */
function largeness(shape: Point[]) {
  let long = 0
  for (const a of shape) for (const b of shape) long = Math.max(long, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)
  return areaOf(shape) + long
}
/** How wide a shape is where it is narrowest. */
function narrow(shape: Point[]) {
  let least = Infinity
  for (let i = 0; i < shape.length; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % shape.length]]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.3) continue
    let [low, high] = [Infinity, -Infinity]
    for (const [x, y] of shape) {
      const far = ((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / length
      low = Math.min(low, far)
      high = Math.max(high, far)
    }
    least = Math.min(least, high - low)
  }
  return least
}
/** Where the way from `a` to `b` meets the line from `c` to `d`: as shares of both, or null. */
function meet(a: Point, b: Point, c: Point, d: Point): [number, number] | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]]
  const cross = rx * sy - ry * sx
  if (Math.abs(cross) < 1e-9) return null
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / cross
  return u < 0 || u > 1 ? null : [((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / cross, u]
}
/** Breaks a piece across its long side, along a bent line that both halves share. Null when this line would leave a splinter. */
function split(shape: Point[], between: (low: number, high: number) => number, least: number): [Point[], Point[]] | null {
  let [far, p, q] = [0, shape[0], shape[1]]
  for (const a of shape) for (const b of shape) if (Math.hypot(a[0] - b[0], a[1] - b[1]) > far) [far, p, q] = [Math.hypot(a[0] - b[0], a[1] - b[1]), a, b]
  // The middle of its area, a little to one side.
  let [x, y, sum] = [0, 0, 0]
  for (let i = 0; i < shape.length; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % shape.length]]
    const part = a[0] * b[1] - b[0] * a[1]
    x += (a[0] + b[0]) * part
    y += (a[1] + b[1]) * part
    sum += part * 3
  }
  const off = between(-0.1, 0.1)
  const start: Point = [x / sum + (q[0] - p[0]) * off, y / sum + (q[1] - p[1]) * off]
  const end = from(start, (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 90 + between(-28, 28), 1)
  // The next sides of the piece in both directions.
  let [front, back] = [{ way: Infinity, side: -1 }, { way: -Infinity, side: -1 }]
  for (let side = 0; side < shape.length; side++) {
    const hit = meet(start, end, shape[side], shape[(side + 1) % shape.length])
    if (!hit) continue
    if (hit[0] > 0 && hit[0] < front.way) front = { way: hit[0], side }
    if (hit[0] < 0 && hit[0] > back.way) back = { way: hit[0], side }
  }
  if (front.side < 0 || back.side < 0 || front.side === back.side) return null
  const at = (way: number): Point => [start[0] + (end[0] - start[0]) * way, start[1] + (end[1] - start[1]) * way]
  const [a, b] = [at(back.way), at(front.way)]
  const bend = between(0.05, 0.15) * (between(0, 1) < 0.5 ? -1 : 1)
  const middle: Point = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * bend, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bend]
  // The bend must stay inside.
  for (let side = 0; side < shape.length; side++) {
    for (const [end, own] of [[a, back.side], [b, front.side]] as const) {
      const hit = side !== own && meet(middle, end, shape[side], shape[(side + 1) % shape.length])
      if (hit && hit[0] > 0 && hit[0] < 1) return null
    }
  }
  /** The corners after one side up to another one. */
  const corners = (after: number, to: number) => Array.from({ length: (to - after + shape.length) % shape.length }, (_, i) => shape[(after + 1 + i) % shape.length])
  const halves: [Point[], Point[]] = [[a, ...corners(back.side, front.side), b, middle], [b, ...corners(front.side, back.side), a, middle]]
  return halves.every((half) => narrow(half) >= least) ? halves : null
}

/**
 * How one record breaks, into `count` pieces. `random` gives numbers from 0 to 1, and other numbers give another break.
 * `cracks` are jagged lines from the hit to the edge, in percent. A wedge between two cracks breaks across at two or three places, and its wide parts break once more along the wedge.
 * Then the largest piece breaks across, again and again, until there are enough.
 * Neighbours share every line, so the pieces fit together before they move, and again when Undo brings them back.
 */
export function fracture(random: () => number, pieces = PIECES): { cracks: Point[][]; shapes: Shape[] } {
  const between = (low: number, high: number) => low + random() * (high - low)
  const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
  // Off centre, so the pieces have different sizes.
  const hit = from([50, 50], between(0, 360), between(4, 16))
  /** A point as the hit sees it: `part` is 0 at the hit and 1 at the edge of the record. */
  const at = (degrees: number, part: number) => {
    const [dx, dy] = from([0, 0], degrees, 1)
    const [x, y] = [hit[0] - 50, hit[1] - 50]
    const b = x * dx + y * dy
    return from(hit, degrees, part * (Math.sqrt(b * b - (x * x + y * y - 2500)) - b))
  }
  const far = ([x, y]: Point) => Math.hypot(x - hit[0], y - hit[1])

  const count = 5 + Math.floor(between(0, 4))
  const shares = Array.from({ length: count }, () => between(0.25, 1.25))
  const gaps = shares.map((share) => NARROW + (share * (360 - count * NARROW)) / sum(shares))
  const first = between(0, 360)
  const rays = gaps.map((_, i) => first + sum(gaps.slice(0, i)))

  const cracks = rays.map((ray, i) => {
    // Two cracks next to each other must not cross.
    const sway = Math.min(5, Math.min(gaps[i], gaps.at(i - 1)!) * 0.16)
    const parts = Array.from({ length: STEPS }, (_, n) => (n + 1 + between(-0.3, 0.3)) / (STEPS + 1))
    // Sharp near the hit, almost straight at the edge.
    return { parts: [0, ...parts, 1], points: [hit, ...parts.map((part) => at(ray + between(-sway, sway) / (0.45 + part * 1.6), part)), at(ray, 1)] }
  })

  /** The points of the edge that are only drawn. Few corners are enough to fall. To the eye, the edge must be round. */
  const fine = new Set<Point>()
  const wedges = gaps.map((gap, i) => {
    const [left, right] = [cracks[i], cracks[(i + 1) % count]]
    // A line across a wide wedge has more corners, so it goes around the hit and not through the next line.
    const spans = Math.max(2, Math.ceil(gap / 35))
    // A long wedge breaks across three times. Never at two points next to each other: that would be a splinter.
    const breaks = far(at(rays[i] + gap / 2, 1)) / 20 + random() > 3.1 ? 3 : 2
    const steps = [0, ...Array.from({ length: breaks }, () => 2), 0]
    // The piece at the hit must not be a crumb.
    if (Math.min(far(left.points[2]), far(right.points[2])) < 10) steps[1]++
    for (let spare = STEPS - 1 - sum(steps); spare > 0; spare--) steps[1 + Math.floor(between(0, breaks + 1))]++
    for (let n = 1; n <= breaks; n++) steps[n] += steps[n - 1]
    steps[breaks + 1] = STEPS + 1

    const lines = steps.map((step, k): Line => {
      if (!k) return { points: [hit], nodes: Array.from({ length: spans + 1 }, () => 0) }
      const points = [left.points[step]]
      const nodes = [0]
      for (let j = 1; j <= spans; j++) {
        if (k > breaks) {
          // The edge of the record.
          const corners = Math.ceil(gap / spans / 12) * 4
          for (let n = 1; n < corners; n++) {
            points.push(at(rays[i] + (gap * (j - 1 + n / corners)) / spans, 1))
            if (n % 4) fine.add(points.at(-1)!)
          }
        }
        // A line across starts on one crack and ends on the next. On its way its distance from the hit changes from the one to the other, and it is never straight.
        const part = left.parts[step] + ((right.parts[step] - left.parts[step]) * j) / spans + between(-0.025, 0.025)
        if (j === spans) points.push(right.points[step])
        else points.push(k > breaks ? at(rays[i] + (gap * j) / spans, 1) : at(rays[i] + (gap * (j + between(-0.15, 0.15))) / spans, part))
        nodes.push(points.length - 1)
      }
      return { points, nodes }
    })
    /** The parts between two lines across, from the hit to the edge. The first one is at the hit and stays whole. */
    const bands = lines.slice(1).map((outer, k) => {
      const width = ((gap * Math.PI) / 180) * (far(left.points[steps[k]]) + far(right.points[steps[k]]) + far(left.points[steps[k + 1]]) + far(right.points[steps[k + 1]])) * 0.25
      const most = k ? Math.min(3, spans) : 1
      return { inner: lines[k], outer, width, most, pieces: Math.max(1, Math.min(most, Math.round((width * between(0.7, 1.3)) / 21))), k }
    })
    return { left, right, spans, steps, bands }
  })

  // The number of pieces has limits. Too few: the part with the widest pieces breaks once more. Too many: the one with the narrowest pieces breaks once less.
  const bands = wedges.flatMap((w) => w.bands)
  const all = () => sum(bands.map((b) => b.pieces))
  const wide = (b: (typeof bands)[number]) => b.width / b.pieces
  while (all() < FIRST[0]) bands.filter((b) => b.pieces < b.most).reduce((a, b) => (wide(b) > wide(a) ? b : a)).pieces++
  while (all() > FIRST[1]) bands.filter((b) => b.pieces > 1).reduce((a, b) => (wide(b) < wide(a) ? b : a)).pieces--

  /** In parts of the record size, 0 is its middle. */
  const sized = (shape: Point[]) => shape.map(([x, y]) => ({ x: x / 100 - 0.5, y: y / 100 - 0.5 }))
  const parts = wedges.flatMap(({ left, right, spans, steps, bands }) =>
    bands.flatMap(({ inner, outer, pieces, k }) => {
      const ends = Array.from({ length: pieces + 1 }, (_, n) => Math.round((spans * n) / pieces))
      // The break along the wedge, from one line across to the next, with a bend in it.
      const along = ends.map((node): Point[] => {
        const [a, b] = [inner.points[inner.nodes[node]], outer.points[outer.nodes[node]]]
        const bend = between(-0.12, 0.12)
        return [a, [(a[0] + b[0]) / 2 + (b[1] - a[1]) * bend, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bend], b]
      })
      along[0] = left.points.slice(steps[k], steps[k + 1] + 1)
      along[pieces] = right.points.slice(steps[k], steps[k + 1] + 1)
      return ends.slice(1).map((end, n) => {
        const start = ends[n]
        const around = [...along[n], ...outer.points.slice(outer.nodes[start], outer.nodes[end] + 1), ...along[n + 1].toReversed(), ...inner.points.slice(inner.nodes[start], inner.nodes[end] + 1).reverse()]
        // Where two lines meet, both have the corner.
        return around.filter((point, at) => point !== around[(at + 1) % around.length])
      })
    }),
  )

  // The second break.
  const open = parts.map((shape) => ({ shape, large: largeness(shape) }))
  const done: Point[][] = []
  let least = LEAST * Math.sqrt((Math.PI * 2500) / pieces)
  while (open.length + done.length < pieces) {
    if (!open.length) {
      // No piece can break any more without a splinter. Then a thinner one is allowed.
      least *= 0.85
      open.push(...done.splice(0).map((shape) => ({ shape, large: largeness(shape) })))
    }
    const largest = open.reduce((most, piece, i) => (piece.large > open[most].large ? i : most), 0)
    const [{ shape }] = open.splice(largest, 1)
    let halves: [Point[], Point[]] | null = null
    for (let n = 0; n < 12 && !halves; n++) halves = split(shape, between, least)
    if (halves) open.push(...halves.map((shape) => ({ shape, large: largeness(shape) })))
    else done.push(shape)
  }
  const shapes = [...done, ...open.map((piece) => piece.shape)].map((shape): Shape => {
    // The engine wants shapes without dents.
    const solid = Vertices.hull(sized(shape.filter((point) => !fine.has(point))) as Matter.Vertex[])
    return { outline: sized(shape), solid, middle: Vertices.centre(solid) }
  })
  return { cracks: cracks.map((crack) => crack.points), shapes }
}

/** `x` and `y` are the middle of the record. */
export type Place = { x: number; y: number; size: number }
/** A record for the heap. Only the id is needed when it lies there from the start. */
export type Drop = Partial<Place> & {
  id: string
  /** In degrees. */
  turn?: number
  /** The speed of my hand in pixels per second. */
  thrown?: { x: number; y: number }
  /** In steps of 1/60 second. */
  wait?: number
  /** Where the record was before I dragged it. Undo brings the pieces back to it. */
  home?: { x: number; y: number }
}
export type Piece = {
  drop: Drop
  /** Null is the whole record. */
  outline: Matter.Vector[] | null
  /** Its middle in the record, in parts of the record size. */
  middle: Matter.Vector
  /** The small shape that touches the others, in pixels around its middle. See GRIP. */
  core: Matter.Vector[]
  x: number
  y: number
  /** In radians. */
  angle: number
  /** The drawn size of its record. A thrown record gets smaller in the air. */
  size: number
  wait: number
  /**
   * `air`: a whole record flies. `loose`: the engine moves it. `still`: it lies for good and costs nothing any more.
   * `returning`: it goes back to where the record was. `leaving`: whole again, it flies out to the right.
   */
  state: 'air' | 'loose' | 'still' | 'returning' | 'leaving'
  /** Only while it is in the engine. */
  body: Matter.Body | null
  /** Steps until a whole record can hit this piece. */
  young: number
  /** How far its drawn outline goes above its middle. Only known while it is still. */
  roof: number
  /** For a still piece: where the ground held it, and how far above its place it still is while it slides down. */
  rest: number
  fall: number
  /** And how far to the right of the place where it is still seen. */
  drift: number
  /** Where it goes back to, and if the record then flies out. */
  to?: Place
  out?: boolean
}

const ALL = 0xffffffff
/** The kind of a piece that is still in the air, a moment after its record broke. */
const YOUNG = 2
/** The line above the heap. Only pieces touch it, or a record could not come in. */
const LID = 4
/** What a whole record can hit: all but the young pieces. At them it would break in the air, and the next record still higher. */
const SOLID = ALL ^ YOUNG ^ LID
/** Steps of 1/60 second until the pieces of a break are down again, also from the top of a high window. */
const DOWN = 90
const GRAVITY = 0.0016
const PER_STEP = GRAVITY * (1000 / 60) ** 2
/** The air friction of a piece that lies: it comes to rest soon. */
const CALM = 0.06
/** Steps without a move until a piece sleeps. */
const SLEEP = 30
const WALL = 400
/** The slowest and the fastest throw, in pixels per step. The slowest is 1,400 pixels per second. */
const SPEED = [23.5, 45] as const
/** A throw into a high heap takes so many steps of 1/60 second at most. A longer one would leave the window at the top. */
const LONGEST = 65
/** And it comes in so many pixels above the pieces at the wall. */
const CLEAR = 24
/** The mouse pushes the pieces that are so close. */
const REACH = 50
/** Steps of 1/60 second until the pieces are back on the record. */
export const RETURN = 24
/** More loose pieces than this at once would be slow: the pieces of four records in a box. */
export const MOST = 4 * PIECES
/** So many records on top stay loose. Older ones lie still for good. */
const TOP = 3
/** A heap never has more pieces than this. What is more counts as sunk. */
const SEEN = 8000
/**
 * The pieces are thin and flat, so in a real heap they lie on each other. This engine is flat and cannot do that.
 * So only the inner part of a piece touches the others, and the drawn pieces cover each other.
 */
const GRIP = 0.68
/** The engine loses a part that is thinner, in pixels. So a very small piece touches the others with all of it. */
const THIN = 3.6
/** A record that lies makes the heap higher by this share of its square, for each pixel of the width. Measured with GRIP. */
const BULK = 0.55
/** So many corners are enough to fall. */
const CORNERS = 5
/** Pieces may lie so far past a wall. There the edge of the zone cuts them, so the heap has no straight side. */
const PAST = 5
/** Pixels of ground that are known next to the walls. */
const MARGIN = 20
/** The ground of the engine has a corner every so many pixels. */
const CELL = 6
/** Pieces stay so far below the top of the zone. */
const CEILING = 12
/** Steps of a heap that slides down by this share of the way that is left. */
const SLIDE = 0.8

/** A shape with few corners: the engine compares every side of two pieces. The corner that stands out least goes first. */
function simple(shape: Matter.Vector[]) {
  const corners = [...shape]
  const sharp = (i: number) => {
    const [a, b, c] = [corners.at(i - 1)!, corners[i], corners[(i + 1) % corners.length]]
    return Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y))
  }
  while (corners.length > CORNERS) corners.splice(corners.map((_, i) => i).reduce((least, i) => (sharp(i) < sharp(least) ? i : least)), 1)
  return corners
}

/** A record in a box. In a large window it is a little larger, and its pieces stay small: 4 to 12 pixels. */
const RECORD = 58
/** How much larger things are in a box as wide as this one. */
export const zoomIn = (width: number) => Math.max(0.95, Math.min(1.1, width / 212))

/**
 * `box`: the grey measuring box. Its walls hold the heap, so it is nearly flat.
 * `band`: the red band of the list. A low heap at the right end, wider with more songs. It runs out to the left.
 * `field`: the red field of a deletion, from wall to wall.
 */
export type Form = 'box' | 'band' | 'field'
/**
 * How a heap is laid. `at`: where the records lie, as shares of its width from the left: many where the numbers are close.
 * `wide`: how far the pieces of a record lie from its middle, as a share of the width, but not more than `most` of its size.
 * `slope`: a piece slides down where it is steeper. `strays`: this share of the pieces rolls away to any other place, so the colours mix.
 * `loose`: pieces that fall shake down closer than laid ones. They touch each other with a part that is so much larger, and both heaps are as high.
 */
const FORMS: Record<Form, { at: number[]; wide: number; most: number; slope: number; strays: number; loose: number }> = {
  box: { at: [0, 0.26, 0.5, 0.74, 1], wide: 0.16, most: 1, slope: 0.28, strays: 0.45, loose: 1.14 },
  band: { at: [0.14, 0.38, 0.54, 0.66, 0.76, 0.84, 0.9, 0.97], wide: 0.055, most: 1, slope: 0.1, strays: 0.45, loose: 1.1 },
  field: { at: [0, 0.12, 0.24, 0.35, 0.445, 0.545, 0.645, 0.755, 0.88, 1], wide: 0.07, most: 1, slope: 0.28, strays: 0.45, loose: 1 },
}

/** The part of a piece that touches the others, in pixels around its middle. */
function coreOf(solid: Matter.Vector[], middle: Matter.Vector, size: number) {
  const shape = simple(solid)
  const grip = Math.min(1, Math.max(GRIP, (THIN * 100) / (size * narrow(shape.map((p) => [p.x * 100, p.y * 100])))))
  return shape.map((p) => ({ x: (p.x - middle.x) * size * grip, y: (p.y - middle.y) * size * grip }))
}
/** How far the drawn outline of a piece goes above its middle, in pixels. */
function roofOf({ outline, middle, angle, size }: Piece) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return -size * outline!.reduce((top, p) => Math.min(top, (p.x - middle.x) * sin + (p.y - middle.y) * cos), 0)
}

/** A loose piece that came down and hardly moves any more. */
const lies = ({ body, young }: Piece) => body!.isSleeping || (!young && body!.speed < 0.7)

/** What a piece covers above one pixel of the ground. */
type Span = [x: number, low: number, high: number]

type Options = {
  form?: Form
  /** A test gives its own numbers, so it can repeat. */
  random?: () => number
  /** A record hit something and broke. */
  onBreak?: (id: string) => void
}

/**
 * Records that fly into a zone, break there and heap up. It knows nothing about the page, so a test can run it.
 * 0 is the left wall and the floor, and up is negative. So a zone that gets higher or lower changes nothing in the heap.
 *
 * Only the records on top are in the engine. The others are `still`: a list of places, and `ground`, the line along their tops. The engine stands on that line.
 */
export class Heap {
  /** The lower ones first. */
  pieces: Piece[] = []
  /** The upper line of the still pieces, for each pixel from -MARGIN. */
  ground = new Float32Array(1)
  /** Goes up when still pieces moved or left, so a picture of them is out of date. */
  changes = 0
  /** How far all still pieces went down together since the heap was empty, in whole pixels. A picture of them can follow. */
  sunk = 0
  /** So much lower the still pieces are painted while they come up from below the floor. */
  rise = 0
  readonly #engine = Engine.create({ gravity: { x: 0, y: 1, scale: GRAVITY }, positionIterations: 8, enableSleeping: true })
  readonly #hit = new Set<Matter.Body>()
  readonly #options: Options
  readonly #random: () => number
  /** Records that sank below the floor. They still count, and Undo can bring them back. */
  #under = new Map<string, Drop>()
  /** The pieces of the records in the air. */
  #ready = new WeakMap<Drop, Piece[]>()
  #walls: Matter.Body[] = []
  #chain: Matter.Body[] = []
  #heights: number[] = []
  #mouse = { x: 0, y: 0 }
  #resting = true
  #sliding = false
  #sink = 0
  /** How many records got a place on the heap. The next one goes to the biggest gap they left. */
  #placed = 0
  /** A record was taken off. When the heap rests again, it may be too low. */
  #thin = false
  #width = 0
  #height = 0
  /** The size of a record, and into how many pieces it breaks here. */
  #size = RECORD
  #count = PIECES
  #full = 0
  /** The heap stays so far below the top of the zone. */
  #free = 0
  /** So much of the heap was never laid, because it would be far below the floor. In pixels. */
  #skipped = 0

  constructor(options: Options = {}) {
    this.#options = options
    this.#random = options.random ?? Math.random
    Events.on(this.#engine, 'collisionStart', ({ pairs }) => pairs.forEach((p) => this.#hit.add(p.bodyA).add(p.bodyB)))
  }

  /** A closed box, as on a phone, has no heap. */
  get piles() {
    return this.#width >= 100 && this.#height >= 60
  }
  /** The size of a record on the heap. */
  get size() {
    return this.#size
  }
  /** So many loose pieces are allowed. On the red field a record alone has hundreds. */
  get most() {
    return Math.max(MOST, this.#count * 2)
  }
  get form() {
    return this.#options.form ?? 'box'
  }
  /** What a scale shows: how many records are broken here, how high the highest piece is, and how much of the heap is below the floor. All in real pixels. */
  get level() {
    const broken = new Set(this.#under.keys())
    let top = 0
    for (const p of this.pieces) {
      if (!p.outline || p.state === 'returning' || p.state === 'leaving') continue
      broken.add(p.drop.id)
      if (p.state === 'still') top = Math.min(top, p.y - p.roof)
      // One that still jumps does not count.
      else if (lies(p)) top = Math.min(top, p.y - roofOf(p))
    }
    return { count: broken.size, top: -top, sunk: this.sunk + this.#skipped }
  }
  /** Nothing moves any more, so nothing has to be drawn. */
  get resting() {
    return this.#resting
  }
  /** The heap may not be higher than this. */
  get #limit() {
    return -this.#height + this.#free
  }

  /** True when this record is on the heap, below its floor, or on its way to it. */
  has(id: string) {
    return this.#under.has(id) || this.pieces.some((p) => p.drop.id === id && p.state !== 'returning' && p.state !== 'leaving')
  }

  /**
   * `zoom`: how much larger the records of this window are, see `zoomIn`. `high`: the heap of a field is not higher, in pixels. `full`: how wide a band with 100 songs would be.
   */
  resize(width: number, height: number, { zoom = zoomIn(width), high = height * 0.45, full = width }: { zoom?: number; high?: number; full?: number } = {}) {
    this.#full = full
    const form = this.form
    const old = [this.#width, this.#size, this.#count].join()
    if (form === 'field') {
      // On a wide floor a record is larger and breaks into more pieces, not into larger ones. Else a few songs would be a thin strip.
      this.#count = Math.round(Math.max(45, Math.min(360, 150 * (width / 848) ** 2.7)))
      this.#size = 64 * Math.sqrt(this.#count / PIECES)
      this.#free = Math.max(CEILING + 4, height - high)
    } else if (form === 'band') {
      this.#count = 45
      this.#size = 48
      this.#free = 16
    } else {
      this.#count = PIECES
      this.#size = RECORD * zoom
      this.#free = Math.min(height / 2, Math.max(34, height * 0.12))
    }
    const wider = old !== [width, this.#size, this.#count].join()
    // There is room for more of the records below the floor.
    if (height > this.#height) this.#thin = true
    this.#width = width
    this.#height = height
    Composite.remove(this.#engine.world, this.#walls)
    this.#walls = []
    if (!this.piles) return
    const box = (left: number, right: number, top: number, bottom: number) => {
      const body = Bodies.rectangle((left + right) / 2, (top + bottom) / 2, right - left, bottom - top, { isStatic: true, friction: 0.6 })
      this.#walls.push(body)
      return body
    }
    box(-WALL, width + WALL, 0, WALL)
    box(-WALL, -PAST, -4000, 0)
    box(width + PAST, width + WALL, -4000, 0)
    box(-WALL, width + WALL, -height - WALL, -height + CEILING).collisionFilter.category = LID
    Composite.add(this.#engine.world, this.#walls)
    // Another width has records of another size. They lie down again at once.
    if (wider) this.#relay()
    else if (this.pieces.length) {
      const over = this.#limit - this.#peak()
      // A hill that is pushed far down would lose its low sides. So it lies down again, lower and as wide, when none of its pieces move.
      if (over > -this.#top() / 3 && form === 'field' && this.pieces.every((p) => p.state === 'still')) this.#relay()
      else if (over > 0) {
        this.#lower(Math.ceil(over))
        // The ground of the engine must go down too, or the next record breaks above the heap.
        this.#link()
        this.#wake()
      } else this.#resting = false
    }
  }

  /** All records that count, the oldest first. */
  #all() {
    const all = new Map(this.#under)
    for (const { drop, state } of this.pieces) if (state !== 'returning' && state !== 'leaving') all.set(drop.id, drop)
    return all
  }
  /** Everything that was here lies down again, in the same order. */
  #relay() {
    const all = this.#all()
    this.clear()
    this.lay([...all.values()])
  }

  /** The heap is empty at once, as when a new round starts. */
  clear() {
    for (const { body } of this.pieces) if (body) Composite.remove(this.#engine.world, body)
    this.pieces = []
    this.#under.clear()
    this.#sink = 0
    this.sunk = 0
    this.#skipped = 0
    this.rise = 0
    this.#placed = 0
    this.#thin = false
    this.ground = new Float32Array(Math.ceil(this.#width) + 2 * MARGIN + 1)
    Composite.remove(this.#engine.world, this.#chain)
    this.#chain = []
    this.#heights = []
    this.changes++
  }

  /** These records lie there broken at once, without a fall. The oldest first. */
  lay(drops: Drop[]) {
    // A closed box only remembers them. They lie there when it opens.
    if (!this.piles) return drops.forEach((drop) => this.#under.set(drop.id, drop))
    // What is still loose lies down first, or the new ones would come up through it.
    for (const { pieces, whole } of this.#loose()) if (!whole) this.#freeze(pieces)
    // More would be below the floor, or more than the eye can see.
    const room = (this.#width * -this.#limit * (this.form === 'band' ? 0.75 : 1.25)) / (BULK * this.size ** 2)
    let fit = Math.max(4, Math.min(Math.ceil(room) + 4, Math.floor(SEEN / this.#count)))
    const empty = !this.pieces.length && !this.#under.size
    this.#spread(drops, fit)
    // A band must stay low and wide. When much of it is below the floor, only its narrow top shows. So fewer records lie there, the newest ones.
    while (empty && this.form === 'band' && this.sunk > 2 && fit > 4) {
      const high = -this.#limit
      fit = Math.max(4, Math.floor(Math.min(fit, drops.length) * Math.min(0.95, (1 + high / (high + this.sunk)) / 2)))
      this.clear()
      this.#spread(drops, fit)
    }
    this.#link()
    this.#resting = false
  }
  /** Lays the newest ones, as many as `fit`. The others are below the floor. */
  #spread(drops: Drop[], fit: number) {
    const skip = Math.max(0, drops.length - fit)
    for (const drop of drops.slice(0, skip)) this.#under.set(drop.id, drop)
    const { wide, most, slope, strays } = FORMS[this.form]
    const count = this.#all().size + drops.length - skip
    const [, long] = this.#span(count)
    const far = Math.min(long * wide, this.size * most)
    for (const drop of drops.slice(skip)) {
      const random = seeded(`${drop.id} lies`)
      const gauss = () => (random() + random() + random() + random() - 2) / 0.58
      const middle = this.#next(count)
      for (const piece of this.#broken(drop)) {
        piece.angle = random() * Math.PI * 2
        // Some roll far away from the others.
        const x = (random() < strays ? this.#next(count, random()) : middle) + gauss() * far
        // A wall throws them back, or they would pile up at it.
        this.#slideDown(piece, x < 0 ? -x : x > this.#width ? 2 * this.#width - x : x, slope)
        this.pieces.push(piece)
      }
    }
    if (skip) this.#skipped += (skip * (this.sunk - this.#top())) / (drops.length - skip)
    // Below the records in the air.
    this.pieces = [...this.pieces.filter((p) => p.state === 'still'), ...this.pieces.filter((p) => p.state !== 'still')]
    const over = this.#limit - this.#top()
    if (over > 0) this.#lower(Math.ceil(over))
  }

  /** The left end and the width of a heap of so many records. In a band it gets wider with each one, up to 100. */
  #span(count: number): [left: number, width: number] {
    const long = this.form === 'band' ? Math.min(this.#width, this.#full * Math.max(0.3, Math.min(1, (count / 100) ** 0.4))) : this.#width
    return [this.#width - long, long]
  }

  /** The place of the next record in a heap of so many: in the biggest gap that the ones before it left. Or at the share `gap` of the way. */
  #next(count: number, gap = (this.#placed++ * 0.618034 + 0.5) % 1) {
    const { at } = FORMS[this.form]
    const [left, long] = this.#span(count)
    const place = gap * (at.length - 1)
    const n = Math.min(at.length - 2, Math.floor(place))
    return left + long * (at[n] + (at[n + 1] - at[n]) * (place - n))
  }

  /** The pieces of a record, all in the middle of the floor. The same song always breaks in the same way. */
  #broken(drop: Drop): Piece[] {
    const size = this.size
    return fracture(seeded(drop.id), this.#count).shapes.map(({ outline, solid, middle }) => ({
      drop,
      outline,
      middle,
      core: coreOf(solid, middle, size),
      x: this.#width / 2,
      y: 0,
      angle: 0,
      size,
      wait: 0,
      state: 'still',
      body: null,
      young: 0,
      roof: 0,
      rest: 0,
      fall: 0,
      drift: 0,
    }))
  }

  /** The lowest and the highest point of a piece above each pixel of the ground. */
  #spans({ core, angle }: Piece) {
    const corners = core.map((p) => Vector.rotate(p, angle))
    const xs = corners.map((p) => p.x)
    const spans: Span[] = []
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      let [low, high] = [-Infinity, Infinity]
      for (let i = 0; i < corners.length; i++) {
        const [a, b] = [corners[i], corners[(i + 1) % corners.length]]
        if (Math.min(a.x, b.x) > x || Math.max(a.x, b.x) < x) continue
        const y = a.x === b.x ? a.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)
        low = Math.max(low, y)
        high = Math.min(high, y)
      }
      spans.push([x, low, high])
    }
    return spans
  }
  #at(x: number) {
    return Math.max(0, Math.min(this.ground.length - 1, Math.round(x) + MARGIN))
  }
  /** Where a piece at x lies on the ground. Partly in it, so no hole is left below it. */
  #rest(spans: Span[], x: number) {
    let [first, sum] = [Infinity, 0]
    for (const [dx, low] of spans) {
      const room = this.ground[this.#at(x + dx)] - low
      first = Math.min(first, room)
      sum += room
    }
    return spans.length ? first + (sum / spans.length - first) * 0.5 : 0
  }
  /** The ground is now on top of this piece. */
  #raise({ x, y }: Piece, spans: Span[]) {
    for (const [dx, , high] of spans) {
      const i = this.#at(x + dx)
      this.ground[i] = Math.min(this.ground[i], y + high)
    }
  }
  /** Lays a piece on the ground at x. It slides down the slope until it lies well. */
  #slideDown(piece: Piece, x: number, slope: number) {
    const spans = this.#spans(piece)
    const half = Math.max(...piece.core.map((p) => Math.hypot(p.x, p.y)))
    const inside = (at: number) => Math.max(half - PAST, Math.min(this.#width + PAST - half, at))
    // One side first, then the other, or the whole heap would lean to one wall.
    const reach = Math.max(4, half * 2) * (piece.middle.x + piece.middle.y > 0 ? 1 : -1)
    piece.x = inside(x)
    piece.y = this.#rest(spans, piece.x)
    for (let step = 0; step < 80; step++) {
      const [best] = [-reach, reach].map((way) => inside(piece.x + way)).map((at) => ({ at, y: this.#rest(spans, at) })).sort((a, b) => b.y - a.y)
      if (best.y < piece.y + Math.abs(best.at - piece.x) * slope || best.at === piece.x) break
      piece.x = best.at
      piece.y = best.y
    }
    piece.rest = piece.y
    piece.roof = roofOf(piece)
    this.#raise(piece, spans)
  }

  /** The engine stands on a chain of solid parts along the ground. Only the parts that changed are made again. */
  #link() {
    const count = Math.ceil((this.#width + 2 * PAST) / CELL)
    const heights = Array.from({ length: count + 1 }, (_, i) => {
      let sum = 0
      for (let dx = -3; dx <= 3; dx++) sum += this.ground[this.#at(i * CELL - PAST + dx)]
      return sum / 7
    })
    let moved = false
    for (let i = 0; i < count; i++) {
      const [a, b] = [heights[i], heights[i + 1]]
      if (this.#chain[i] && Math.abs(a - this.#heights[i]) < 0.3 && Math.abs(b - this.#heights[i + 1]) < 0.3) continue
      if (this.#chain[i]) Composite.remove(this.#engine.world, this.#chain[i])
      const left = i * CELL - PAST
      const shape = [{ x: left, y: a }, { x: left + CELL, y: b }, { x: left + CELL, y: WALL }, { x: left, y: WALL }]
      const { x, y } = Vertices.centre(shape as Matter.Vertex[])
      this.#chain[i] = Bodies.fromVertices(x, y, [shape], { isStatic: true, friction: 0.6 })
      Composite.add(this.#engine.world, this.#chain[i])
      moved = true
    }
    this.#heights = heights
    if (moved) this.#wake()
  }
  /** The height of the chain at x. */
  #floorAt(x: number) {
    const at = Math.max(0, Math.min(this.#heights.length - 1.001, (x + PAST) / CELL))
    const i = Math.floor(at)
    return (this.#heights[i] ?? 0) + ((this.#heights[i + 1] ?? 0) - (this.#heights[i] ?? 0)) * (at - i)
  }

  /** The upper line of everything that lies, also of the loose pieces. As `ground`, for each pixel from -MARGIN. */
  get outline() {
    const line = this.ground.slice()
    for (const p of this.pieces) {
      if (p.state !== 'loose' || !lies(p)) continue
      const half = Math.round(p.size * 0.045)
      const at = this.#at(p.x)
      for (let i = Math.max(0, at - half); i <= Math.min(line.length - 1, at + half); i++) line[i] = Math.min(line[i], p.y - half)
    }
    return line
  }

  /** The highest point of the still pieces. */
  #top() {
    return this.ground.reduce((a, b) => Math.min(a, b), 0)
  }
  /** The highest point of everything that lies. The drawn pieces go a little above it. */
  #peak() {
    let peak = this.#top()
    for (const { state, body } of this.pieces) if (state === 'loose' && body!.isSleeping) peak = Math.min(peak, body!.bounds.min.y)
    return peak
  }

  /** Much less lies here than there is room for. On red a heap is a hill, so there only its top counts. */
  get #low() {
    if (this.form !== 'box') return this.#peak() > this.#limit * 0.7
    return this.ground.reduce((a, b) => a + b, 0) / this.ground.length > this.#limit / 2
  }

  /** All still pieces go down through the floor by whole pixels. The lowest are the oldest. */
  #lower(by: number) {
    this.sunk += by
    for (const p of this.pieces) {
      if (p.state !== 'still') continue
      p.y += by
      p.rest += by
    }
    for (let i = 0; i < this.ground.length; i++) this.ground[i] = Math.min(0, this.ground[i] + by)
    // A record that is completely below the floor is only remembered.
    const seen = new Set<string>()
    for (const p of this.pieces) if (p.state !== 'still' || p.y < p.size * 0.15) seen.add(p.drop.id)
    const gone = this.pieces.filter((p) => !seen.has(p.drop.id))
    if (!gone.length) return
    for (const { drop } of gone) this.#under.set(drop.id, drop)
    this.pieces = this.pieces.filter((p) => seen.has(p.drop.id))
  }

  /** False when there is no heap, because the zone is closed. Then the record must leave in another way. */
  drop(drop: Drop) {
    if (!this.piles) return false
    this.#resting = false
    const r = this.size / 2
    const { x = this.#width / 2, y = -this.#height - r, size = this.size, turn = 0, wait = 0 } = drop
    const body = Bodies.circle(x, y, r, { restitution: 0.35, friction: 0.5, frictionAir: 0 })
    // Two whole records go through each other. Or two that leave the same place would break there, at each other.
    body.collisionFilter.group = -1
    // On its way it touches nothing. In the zone it can hit the heap.
    body.collisionFilter.mask = 0
    Body.setAngle(body, (turn * Math.PI) / 180)
    Body.setVelocity(body, this.#aim({ x, y }, drop.thrown?.x ?? 0))
    Body.setAngularVelocity(body, -0.1)
    this.pieces.push({ drop, outline: null, middle: { x: 0, y: 0 }, core: [], x, y, angle: body.angle, size, wait, state: 'air', body, young: 0, roof: 0, rest: 0, fall: 0, drift: 0 })
    if (!wait) Composite.add(this.#engine.world, body)
    // How it will break is worked out now. On the red field it is 270 pieces, and the moment it hits has enough to do.
    this.#ready.set(drop, this.#broken(drop))
    this.#makeRoom()
    return true
  }

  /** The speed that brings a record from here to a place on the heap, in an arc. A hard throw is flatter and faster. */
  #aim(at: Matter.Vector, hand: number) {
    const r = this.size / 2
    const count = this.#all().size
    // Closer to a wall it would not fit.
    const place = () => Math.max(r + 2, Math.min(this.#width - r - 2, this.#next(count)))
    // Between two walls the lower one of two places, so no hill grows.
    const [x] = this.form !== 'band' ? [place(), place()].sort((a, b) => this.#floorAt(b) - this.#floorAt(a)) : [place()]
    const way = x - at.x
    const down = this.#floorAt(x) - r - at.y
    // Next to the box the hand gives the speed. Above the heap it falls. It always needs a moment to get as small as its pieces.
    const outside = Math.abs(way) / Math.max(SPEED[0], Math.min(SPEED[1], (Math.abs(hand) / 60) || 0))
    const fall = at.x + r > this.#width ? 0 : (3 + Math.sqrt(9 + 2 * PER_STEP * Math.max(r, down))) / PER_STEP
    let time = Math.max(20, outside, fall)
    if (at.x > this.#width) {
      // It comes in over the heap at the wall, and not through its side. A longer flight is a higher arc.
      const part = (at.x - (this.#width - r)) / (at.x - x)
      const top = Math.min(...this.ground.slice(this.#at(this.#width - 2 * r - 12), this.#at(this.#width) + 1))
      while (time < LONGEST && at.y + down * part - (PER_STEP * time * time * part * (1 - part)) / 2 > top - r - CLEAR) time++
    }
    return { x: way / time, y: down / time - (PER_STEP * (time + 1)) / 2 }
  }

  /** The record is gone, and its pieces are in its place. */
  #break(whole: Piece) {
    const { position, velocity, angle } = whole.body!
    this.#remove(whole)
    for (const piece of this.#ready.get(whole.drop) ?? this.#broken(whole.drop)) {
      piece.core = piece.core.map((p) => Vector.mult(p, FORMS[this.form].loose))
      const body = Bodies.fromVertices(0, 0, [piece.core], { restitution: 0.2, friction: 0.5, frictionAir: 0.002, sleepThreshold: SLEEP })
      const place = Vector.add(position, Vector.mult(Vector.rotate(piece.middle, angle), this.size))
      const out = Vector.mult(Vector.normalise(Vector.sub(place, position)), 1.5 + this.#random() * 2.5)
      body.collisionFilter.category = YOUNG
      Body.setAngle(body, angle)
      Body.setPosition(body, place)
      Body.setVelocity(body, { x: velocity.x * 0.25 + out.x, y: Math.min(0, velocity.y) * 0.6 + out.y - 1.5 })
      Body.setAngularVelocity(body, (this.#random() - 0.5) * 0.35)
      this.pieces.push({ ...piece, ...place, angle, body, state: 'loose', young: DOWN })
      Composite.add(this.#engine.world, body)
    }
    this.#makeRoom()
    this.#options.onBreak?.(whole.drop.id)
  }

  /** The records that are in the engine, the oldest first. */
  #loose() {
    const records = new Map<Drop, { pieces: Piece[]; count: number; whole: boolean }>()
    for (const p of this.pieces) {
      if (p.state !== 'loose' && p.state !== 'air') continue
      const record = records.get(p.drop) ?? { pieces: [], count: 0, whole: false }
      record.pieces.push(p)
      record.count++
      record.whole ||= !p.outline
      records.set(p.drop, record)
    }
    return [...records.values()]
  }

  /** The oldest loose records lie down for good, until the engine has few enough. */
  #makeRoom() {
    const records = this.#loose()
    let count = records.reduce((sum, r) => sum + r.count, 0)
    for (const record of records) {
      if (count <= this.most) break
      // A record in the air has to break first.
      if (record.whole) continue
      this.#freeze(record.pieces)
      count -= record.count
    }
  }

  /** These pieces leave the engine and become ground. One that still moves slides to its place. */
  #freeze(pieces: Piece[]) {
    for (const p of pieces) {
      const lies = p.body!.isSleeping
      Composite.remove(this.#engine.world, p.body!)
      p.body = null
      p.state = 'still'
      p.young = 0
      this.#sliding ||= !lies
      if (!lies && this.form === 'field') {
        // Straight down, the pieces that still fly would become towers when many songs go fast. So each one rolls down the slope.
        const { x, y } = p
        this.#slideDown(p, x, FORMS.field.slope)
        p.fall = p.y - y
        p.drift = p.x - x
        continue
      }
      p.roof = roofOf(p)
      const spans = this.#spans(p)
      p.rest = this.#rest(spans, p.x)
      if (!lies) {
        p.fall = p.rest - p.y
        p.y = p.rest
      }
      this.#raise(p, spans)
    }
    // Below the loose ones, as they are painted.
    const frozen = new Set(pieces)
    const first = this.pieces.findIndex((p) => p.state !== 'still' || frozen.has(p))
    this.pieces = [...this.pieces.slice(0, first), ...pieces, ...this.pieces.slice(first).filter((p) => !frozen.has(p))]
    // After many fast throws it can be too high at once. It does not wait for the slow way down then.
    const over = Math.ceil(2 * CEILING - this.#height - this.#top())
    if (over > 0) this.#lower(over)
    this.#link()
  }

  /** Some still pieces are gone. What lay on them comes down. */
  #slump() {
    this.ground.fill(0)
    for (const p of this.pieces) {
      if (p.state !== 'still') continue
      const spans = this.#spans(p)
      const rest = this.#rest(spans, p.x)
      const down = Math.max(0, rest - p.rest)
      if (down) {
        p.rest = rest
        p.y += down
        p.fall += down
        this.#sliding = true
      }
      this.#raise(p, spans)
    }
    this.changes++
    this.#link()
  }

  /** The engine lets pieces sleep when they lie still, or a big heap would tremble. It does not see that something below them went away. */
  #wake() {
    this.#resting = false
    for (const { body } of this.pieces) if (body) Sleeping.set(body, false)
  }

  /**
   * The pieces fly back to a place and become one record again. False when none are here.
   * Without a place they meet where the record was before I threw it. `out`: then it flies out to the right, whole.
   */
  recall(id: string, to?: Place, out = false) {
    const under = this.#under.get(id)
    if (under) {
      this.#under.delete(id)
      // They come up below the heap, and a band is wider than its heap.
      const [left, long] = this.#span(this.#all().size)
      if (this.piles) this.pieces.push(...this.#broken(under).map((p) => ({ ...p, x: left + this.#random() * long, y: this.size * 0.2 })))
    }
    const mine = this.pieces.filter((p) => p.drop.id === id && p.state !== 'returning' && p.state !== 'leaving')
    if (!mine.length) return false
    const { home, x, y, size = this.size } = mine[0].drop
    const before = home ?? (x !== undefined && y !== undefined ? { x, y } : undefined)
    const [left, long] = this.#span(this.#all().size)
    // A record that lay here from the start, or that flies out, meets above the heap. In a low band it is in front of it.
    const goal = to ?? (before && !out ? { ...before, size } : { x: left + long / 2, y: Math.max(this.#peak() - this.size * 0.6, this.size * 0.55 - this.#height), size: this.size })
    const still = mine.some((p) => p.state === 'still')
    for (const p of mine) {
      if (p.body) Composite.remove(this.#engine.world, p.body)
      Object.assign(p, { body: null, state: 'returning', wait: RETURN, to: goal, out, x: p.x - p.drift, y: p.y - p.fall, fall: 0, drift: 0 })
    }
    // They fly in front of everything.
    const flying = new Set(mine)
    this.pieces = [...this.pieces.filter((p) => !flying.has(p)), ...mine]
    if (still) this.#slump()
    this.#thin = true
    this.#wake()
    return true
  }

  /** The mouse pushes the loose pieces around. */
  touch(x: number, y: number) {
    const push = Vector.sub({ x, y }, this.#mouse)
    this.#mouse = { x, y }
    // The mouse came back from somewhere else. That is not a push.
    if (Vector.magnitude(push) > 250) return
    for (const { body, state } of this.pieces) {
      if (state !== 'loose' || !body) continue
      const near = 1 - Vector.magnitude(Vector.sub(body.position, this.#mouse)) / REACH
      if (near <= 0) continue
      const speed = Vector.add(body.velocity, Vector.mult(push, near * 0.3))
      Sleeping.set(body, false)
      this.#resting = false
      // Not faster, or a piece could go through a wall.
      Body.setVelocity(body, Vector.mult(speed, Math.min(1, 12 / Vector.magnitude(speed))))
    }
  }

  step() {
    for (const p of [...this.pieces]) {
      if (p.state === 'returning') this.#return(p)
      else if (p.state === 'leaving') {
        // It starts slowly and leaves faster and faster.
        p.rest += 1.4
        p.x += p.rest
        p.y -= 1.5
        if (!--p.wait) this.#remove(p)
      } else if (p.state === 'air' && p.wait) {
        if (!--p.wait) Composite.add(this.#engine.world, p.body!)
      } else if (p.state === 'air') {
        // Over the stage it gets smaller by its share of the way that is left. So it is as small as its pieces where it can hit one, also after a fast throw.
        const { velocity, bounds, collisionFilter } = p.body!
        const left = bounds.max.x - this.#width
        if (left <= 0 && bounds.min.x >= 0 && p.size < this.size * 1.04) collisionFilter.mask = SOLID
        p.size += (this.size - p.size) * (left > 0 && velocity.x < 0 ? Math.min(1, -velocity.x / left) : 0.25)
      } else if (p.young && !--p.young) {
        p.body!.collisionFilter.category = 1
        // It is down. Now it must come to rest, and not tremble for seconds.
        p.body!.frictionAir = CALM
      }
    }

    this.#hit.clear()
    Engine.update(this.#engine, 1000 / 60)
    for (const p of [...this.pieces]) if (p.state === 'air' && this.#hit.has(p.body!)) this.#break(p)

    let awake = false
    for (const p of this.pieces) {
      if (!p.body) continue
      if (p.state === 'loose') this.#inside(p.body)
      awake ||= p.state === 'air' || !p.body.isSleeping
      p.x = p.body.position.x
      p.y = p.body.position.y
      p.angle = p.body.angle
    }
    if (this.#sliding) {
      this.#sliding = false
      for (const p of this.pieces) {
        if (!p.fall && !p.drift) continue
        p.fall = Math.abs(p.fall) < 0.6 ? 0 : p.fall * SLIDE
        p.drift = Math.abs(p.drift) < 0.6 ? 0 : p.drift * SLIDE
        this.#sliding ||= p.fall !== 0 || p.drift !== 0
      }
      // Now they are painted in their order again.
      if (!this.#sliding) this.changes++
    }
    this.rise = this.rise < 0.6 ? 0 : this.rise * SLIDE
    if (this.piles) this.#tidy()
    this.#resting = !awake && !this.#sliding && !this.rise && !this.#sink && this.pieces.every((p) => p.state === 'still' || (p.state === 'loose' && p.body!.isSleeping))
    if (this.#resting && this.#thin) {
      this.#thin = false
      // Most of the visible ones are gone. The ones below the floor come up, or it would look as if only a few were left.
      if (this.piles && this.#under.size && this.#low) {
        const before = this.#top()
        this.#relay()
        this.rise = Math.max(0, before - this.#top())
      }
    }
  }

  /** A small piece that is pushed hard can end up inside a wall or in the ground. This puts it back. Only as far as the walls, or the two would push it against each other for ever. */
  #inside(body: Matter.Body) {
    const { x, y } = body.position
    const to = { x: Math.max(-PAST, Math.min(this.#width + PAST, x)), y }
    to.y = Math.max(-this.#height + CEILING, Math.min(this.#floorAt(to.x) + 1, y))
    if (to.x === x && to.y === y) return
    Body.setPosition(body, to)
    if (to.y !== y) Body.setVelocity(body, { x: body.velocity.x, y: 0 })
  }

  /** Old records become ground, and a heap that is too high sinks. */
  #tidy() {
    if (this.#sink) {
      // Slowly, and the loose pieces come down with the ground below them.
      const by = Math.min(Math.max(2, Math.ceil(this.#sink / 12)), this.#sink)
      this.#sink -= by
      this.#lower(by)
      this.#link()
      return
    }
    const records = this.#loose()
    const asleep = (pieces: Piece[]) => pieces.every((p) => p.body!.isSleeping)
    if (records.length > TOP && !records[0].whole && asleep(records[0].pieces)) return this.#freeze(records[0].pieces)
    const ground = this.#top()
    const rests = records.every((r) => !r.whole && asleep(r.pieces))
    // While records still come in, only the ground counts.
    const over = Math.ceil(this.#limit - (rests ? this.#peak() : ground))
    if (over <= 0) return
    // A little more, so it does not sink again for every record.
    if (ground < 0) this.#sink = over + 6
    else if (rests && records.length) this.#freeze(records[0].pieces)
  }

  /** Runs until nothing moves, without showing it. */
  settle() {
    for (let i = 0; i < 1200 && !this.resting; i++) this.step()
  }

  #return(p: Piece) {
    const to = p.to!
    if (!p.wait) {
      const last = !this.pieces.some((other) => other !== p && other.state === 'returning' && other.drop === p.drop)
      this.#remove(p)
      // It is one record again, in the same place, and goes.
      if (last && p.out) this.pieces.push({ ...p, outline: null, middle: { x: 0, y: 0 }, x: to.x, y: to.y, size: to.size, angle: 0, state: 'leaving', wait: 60, rest: 0 })
      return
    }
    // Each step covers its share of the way that is left, so it always arrives in time.
    const part = 1 - ((p.wait - 1) / p.wait) ** 2
    const upright = Math.round(p.angle / (2 * Math.PI)) * 2 * Math.PI
    p.size += (to.size - p.size) * part
    p.x += (to.x + p.middle.x * to.size - p.x) * part
    p.y += (to.y + p.middle.y * to.size - p.y) * part
    p.angle += (upright - p.angle) * part
    p.wait--
  }

  #remove(p: Piece) {
    if (p.body) Composite.remove(this.#engine.world, p.body)
    this.pieces.splice(this.pieces.indexOf(p), 1)
  }
}
