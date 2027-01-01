import Matter from 'matter-js'

const { Bodies, Body, Composite, Engine, Events, Sleeping, Vector, Vertices } = Matter

type Point = [number, number]

/** A record breaks into so many pieces: not fewer, and not more. */
export const PIECES = [20, 36] as const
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

/**
 * How one record breaks. `random` gives numbers from 0 to 1, and other numbers give another break.
 * `cracks` are jagged lines from the hit to the edge, in percent. A wedge between two cracks breaks across at two or three places, and its wide parts break once more along the wedge.
 * Neighbours share every line, so the pieces fit together before they move, and again when Undo brings them back.
 */
export function fracture(random: () => number): { cracks: Point[][]; shapes: Shape[] } {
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
  while (all() < PIECES[0]) bands.filter((b) => b.pieces < b.most).reduce((a, b) => (wide(b) > wide(a) ? b : a)).pieces++
  while (all() > PIECES[1]) bands.filter((b) => b.pieces > 1).reduce((a, b) => (wide(b) < wide(a) ? b : a)).pieces--

  /** In parts of the record size, 0 is its middle. */
  const sized = (shape: Point[]) => shape.map(([x, y]) => ({ x: x / 100 - 0.5, y: y / 100 - 0.5 }))
  const shapes = wedges.flatMap(({ left, right, spans, steps, bands }) =>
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
        const shape = around.filter((point, at) => point !== around[(at + 1) % around.length])
        // The engine wants shapes without dents.
        const solid = Vertices.hull(sized(shape.filter((point) => !fine.has(point))) as Matter.Vertex[])
        return { outline: sized(shape), solid, middle: Vertices.centre(solid) }
      })
    }),
  )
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
  /** For a still piece: where the ground held it, and how far above its place it still is while it slides down. */
  rest: number
  fall: number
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
/** The mouse pushes the pieces that are so close. */
const REACH = 70
/** Steps of 1/60 second until the pieces are back on the record. */
export const RETURN = 24
/** More loose pieces than this at once would be slow. */
export const MOST = 280
/** So many records on top stay loose. Older ones lie still for good. */
const TOP = 6
/**
 * The pieces are thin and flat, so in a real heap they lie on each other. This engine is flat and cannot do that.
 * So only the inner part of a piece touches the others, and the drawn pieces cover each other.
 */
const GRIP = 0.41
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

/** The size of a broken record in a zone, so its pieces are 8 to 20 pixels wide. In a wide zone they are a little bigger. */
const sizeIn = (width: number) => 96 * Math.max(1, Math.min(1.25, width / 223))

/** What a piece covers above one pixel of the ground. */
type Span = [x: number, low: number, high: number]

type Options = {
  /** A test gives its own numbers, so it can repeat. */
  random?: () => number
  /** How the record of a song breaks. The same song always breaks in the same way. */
  breaks?: (id: string) => () => number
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
  /** How far all still pieces went down together, in whole pixels. A picture of them can follow. */
  sunk = 0
  /** So much lower the still pieces are painted while they come up from below the floor. */
  rise = 0
  readonly #engine = Engine.create({ gravity: { x: 0, y: 1, scale: GRAVITY }, positionIterations: 8, enableSleeping: true })
  readonly #hit = new Set<Matter.Body>()
  readonly #options: Options
  readonly #random: () => number
  /** Records that sank below the floor. They still count, and Undo can bring them back. */
  #under = new Map<string, Drop>()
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

  constructor(options: Options = {}) {
    this.#options = options
    this.#random = options.random ?? Math.random
    Events.on(this.#engine, 'collisionStart', ({ pairs }) => pairs.forEach((p) => this.#hit.add(p.bodyA).add(p.bodyB)))
  }

  /** A closed zone, as on a phone, has no heap. */
  get piles() {
    return this.#width >= 100 && this.#height >= 60
  }
  /** The size of a record on the heap. */
  get size() {
    return sizeIn(this.#width)
  }
  /** Nothing moves any more, so nothing has to be drawn. */
  get resting() {
    return this.#resting
  }
  /** The heap may not be higher than this. A record that lands on top must still fit below the ceiling. */
  get #limit() {
    return -this.#height + Math.min(this.size + CEILING, this.#height / 2)
  }

  /** True when this record is on the heap, below its floor, or on its way to it. */
  has(id: string) {
    return this.#under.has(id) || this.pieces.some((p) => p.drop.id === id && p.state !== 'returning' && p.state !== 'leaving')
  }

  resize(width: number, height: number) {
    const wider = width !== this.#width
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
      if (over > 0) this.#lower(Math.ceil(over))
      this.#wake()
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
    // A closed zone only remembers them. They lie there when it opens.
    if (!this.piles) return drops.forEach((drop) => this.#under.set(drop.id, drop))
    // What is still loose lies down first, or the new ones would come up through it.
    for (const { pieces, whole } of this.#loose()) if (!whole) this.#freeze(pieces)
    // More would be below the floor.
    const fit = Math.ceil((1.6 * this.#width * this.#height) / (0.14 * this.size ** 2)) + 4
    // A few records make a hill. The fuller the zone, the more they go to the walls too, or the hill would sink and leave only its top.
    const full = (Math.min(this.#all().size + drops.length, fit) * 0.19 * this.size ** 2) / (this.#width * -this.#limit)
    const even = Math.min(1, 0.5 + 0.5 * full)
    const wall = Math.max(0.9, Math.min(1, 0.8 + 0.1 * full))
    for (const [i, drop] of drops.entries()) {
      if (i < drops.length - fit) {
        this.#under.set(drop.id, drop)
        continue
      }
      const random = seeded(`${drop.id} lies`)
      const gauss = () => (random() + random() + random() + random() - 2) / 0.58
      // From wall to wall, and more in the middle. Each one goes to the biggest gap that the ones before it left.
      const side = this.#gap() - 0.5
      const middle = this.#width * (0.5 + wall * side * (even + 2 * (1 - even) * Math.abs(side)))
      const wide = Math.min(this.#width * 0.2, this.size * 0.65)
      for (const piece of this.#broken(drop)) {
        piece.angle = random() * Math.PI * 2
        // Some roll far away from the others.
        this.#slideDown(piece, random() < 0.06 ? random() * this.#width : middle + gauss() * wide)
        this.pieces.push(piece)
      }
    }
    // Below the records in the air.
    this.pieces = [...this.pieces.filter((p) => p.state === 'still'), ...this.pieces.filter((p) => p.state !== 'still')]
    const over = this.#limit - this.#peak()
    if (over > 0) this.#lower(Math.ceil(over))
    this.#link()
    this.#resting = false
  }

  /** The place of the next record between the walls, from 0 to 1: in the biggest gap that the ones before it left. */
  #gap() {
    return (this.#placed++ * 0.618034 + 0.5) % 1
  }

  /** The pieces of a record, all in the middle of the floor. */
  #broken(drop: Drop): Piece[] {
    const size = this.size
    return fracture((this.#options.breaks ?? seeded)(drop.id)).shapes.map(({ outline, solid, middle }) => ({
      drop,
      outline,
      middle,
      core: simple(solid).map((p) => ({ x: (p.x - middle.x) * size * GRIP, y: (p.y - middle.y) * size * GRIP })),
      x: this.#width / 2,
      y: 0,
      angle: 0,
      size,
      wait: 0,
      state: 'still',
      body: null,
      young: 0,
      rest: 0,
      fall: 0,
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
  #slideDown(piece: Piece, x: number) {
    const spans = this.#spans(piece)
    const half = Math.max(...piece.core.map((p) => Math.hypot(p.x, p.y)))
    const inside = (at: number) => Math.max(half - PAST, Math.min(this.#width + PAST - half, at))
    // One side first, then the other, or the whole heap would lean to one wall.
    const reach = Math.max(4, half * 2) * (piece.middle.x + piece.middle.y > 0 ? 1 : -1)
    piece.x = inside(x)
    piece.y = this.#rest(spans, piece.x)
    for (let step = 0; step < 80; step++) {
      const [best] = [-reach, reach].map((way) => inside(piece.x + way)).map((at) => ({ at, y: this.#rest(spans, at) })).sort((a, b) => b.y - a.y)
      if (best.y < piece.y + Math.abs(best.at - piece.x) * 0.45 || best.at === piece.x) break
      piece.x = best.at
      piece.y = best.y
    }
    piece.rest = piece.y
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

  /** The highest point of the still pieces. */
  #top() {
    return this.ground.reduce((a, b) => Math.min(a, b), 0)
  }
  /** The highest point of everything that lies. */
  #peak() {
    let peak = this.#top()
    for (const { state, body } of this.pieces) if (state === 'loose' && body!.isSleeping) peak = Math.min(peak, body!.bounds.min.y)
    return peak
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
    this.pieces.push({ drop, outline: null, middle: { x: 0, y: 0 }, core: [], x, y, angle: body.angle, size, wait, state: 'air', body, young: 0, rest: 0, fall: 0 })
    if (!wait) Composite.add(this.#engine.world, body)
    this.#makeRoom()
    return true
  }

  /** The speed that brings a record from here to a place on the heap, in an arc. A hard throw is flatter and faster. */
  #aim(at: Matter.Vector, hand: number) {
    const r = this.size / 2
    // The places go from wall to wall, also for records that are in the air together. Closer to a wall it would not fit.
    const place = () => r + 2 + this.#gap() * (this.#width - 2 * r - 4)
    // Of two places the lower one, so no hill grows.
    const [x] = [place(), place()].sort((a, b) => this.#floorAt(b) - this.#floorAt(a))
    const way = x - at.x
    const down = this.#floorAt(x) - r - at.y
    // Next to the zone the hand gives the speed. Above the heap it falls. It always needs a moment to get as small as its pieces.
    const outside = Math.abs(way) / Math.max(SPEED[0], Math.min(SPEED[1], (Math.abs(hand) / 60) || 0))
    const fall = at.x + r > this.#width ? 0 : (3 + Math.sqrt(9 + 2 * PER_STEP * Math.max(r, down))) / PER_STEP
    const time = Math.max(20, outside, fall)
    return { x: way / time, y: down / time - (PER_STEP * time) / 2 }
  }

  /** The record is gone, and its pieces are in its place. */
  #break(whole: Piece) {
    const { position, velocity, angle } = whole.body!
    this.#remove(whole)
    for (const piece of this.#broken(whole.drop)) {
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

  /** The records that are in the engine, the oldest first. A whole one counts as the most pieces it can break into. */
  #loose() {
    const records = new Map<Drop, { pieces: Piece[]; count: number; whole: boolean }>()
    for (const p of this.pieces) {
      if (p.state !== 'loose' && p.state !== 'air') continue
      const record = records.get(p.drop) ?? { pieces: [], count: 0, whole: false }
      record.pieces.push(p)
      record.count += p.outline ? 1 : PIECES[1]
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
      if (count <= MOST) break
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
      const spans = this.#spans(p)
      p.rest = this.#rest(spans, p.x)
      if (!lies) {
        p.fall = p.rest - p.y
        p.y = p.rest
        this.#sliding = true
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
      if (this.piles) this.pieces.push(...this.#broken(under).map((p) => ({ ...p, x: this.#random() * this.#width, y: this.size * 0.2 })))
    }
    const mine = this.pieces.filter((p) => p.drop.id === id && p.state !== 'returning' && p.state !== 'leaving')
    if (!mine.length) return false
    const { home, x, y, size = this.size } = mine[0].drop
    const before = home ?? (x !== undefined && y !== undefined ? { x, y } : undefined)
    // A record that lay here from the start, or that flies out, meets above the heap.
    const goal = to ?? (before && !out ? { ...before, size } : { x: this.#width / 2, y: this.#peak() - this.size * 0.6, size: this.size })
    const still = mine.some((p) => p.state === 'still')
    for (const p of mine) {
      if (p.body) Composite.remove(this.#engine.world, p.body)
      Object.assign(p, { body: null, state: 'returning', wait: RETURN, to: goal, out, y: p.y - p.fall, fall: 0 })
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
        // Over the song zone it gets smaller by its share of the way that is left. So it is as small as its pieces where it can hit one, also after a fast throw.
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
        if (!p.fall) continue
        p.fall = Math.abs(p.fall) < 0.6 ? 0 : p.fall * SLIDE
        this.#sliding ||= p.fall !== 0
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
      if (this.piles && this.#under.size && this.ground.reduce((a, b) => a + b, 0) / this.ground.length > this.#limit / 2) {
        const before = this.#top()
        this.#relay()
        this.rise = Math.max(0, before - this.#top())
      }
    }
  }

  /** A small piece that is pushed hard can end up inside a wall or in the ground. This puts it back. */
  #inside(body: Matter.Body) {
    const { x, y } = body.position
    const to = { x: Math.max(0, Math.min(this.#width, x)), y }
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
