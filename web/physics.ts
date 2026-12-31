import Matter from 'matter-js'

const { Bodies, Body, Composite, Engine, Events, Sleeping, Vector, Vertices } = Matter

export type Point = [number, number]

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

/** `x` and `y` are the middle of the record, `turn` is in degrees. */
export type Place = { x: number; y: number; size: number; turn: number }
/** A whole record. It breaks at the first thing it hits. */
export type Drop = Place & {
  id: string
  /** It is thrown on the heap, with the speed of my hand in pixels per second. Without it the record only falls. */
  thrown?: { x: number; y: number }
  /** In steps of 1/60 second. */
  wait?: number
  /** Where the record was before I dragged it. Undo brings the pieces back to it. */
  home?: { x: number; y: number }
}
export type Piece = {
  drop: Drop
  body: Matter.Body
  /** Null is the whole record. */
  outline: Matter.Vector[] | null
  middle: Matter.Vector
  /** The drawn size of its record. It starts as big as on the card and shrinks in the air. */
  size: number
  wait: number
  /** Steps of 1/60 second until a whole record can hit this piece. */
  loose: number
  state: 'flying' | 'lying' | 'leaving' | 'returning'
}

const ALL = 0xffffffff
/** The kind of a piece that is still in the air, a moment after its record broke. */
const LOOSE = 2
/** What a whole record can hit: all but the loose pieces. At them it would break in the air, and the next record still higher. */
const SOLID = ALL ^ LOOSE
/** Steps of 1/60 second until the pieces of a break are down again, also from the top of a high window. */
const DOWN = 90
const GRAVITY = 0.0016
const PER_STEP = GRAVITY * (1000 / 60) ** 2
const WALL = 400
/** The mouse pushes the pieces that are so close. */
const REACH = 70
/** Steps of 1/60 second until the pieces are back on the card. */
export const RETURN = 24
/** More pieces than this at once would be slow. */
export const MOST = 280
/** So many records always fit in one box, however they break. */
export const IN_BOX = Math.floor(MOST / PIECES[1])

/** Records that fly, break and heap up. It knows nothing about the page, so a test can run it. */
export class Heap {
  readonly pieces: Piece[] = []
  readonly #engine = Engine.create({ gravity: { x: 0, y: 1, scale: GRAVITY }, positionIterations: 8, enableSleeping: true })
  readonly #hit = new Set<Matter.Body>()
  readonly #gap: number
  readonly #fixedSize?: number
  readonly #random: () => number
  #walls: Matter.Body[] = []
  #mouse = { x: 0, y: 0 }
  #still = true
  #width = 0
  #height = 0

  /** `gap` is a column in the middle that stays free, the heap is left of it. Without it there is one box. A test gives its own `random`, so it can repeat. */
  constructor(gap: number, size?: number, random = Math.random) {
    this.#gap = gap
    this.#fixedSize = size
    this.#random = random
    Events.on(this.#engine, 'collisionStart', ({ pairs }) => pairs.forEach((p) => this.#hit.add(p.bodyA).add(p.bodyB)))
  }

  /** Room next to the column. */
  get #room() {
    return this.#gap ? (this.#width - this.#gap) / 2 : this.#width
  }
  /** A phone has no room for a heap. There the record leaves the screen whole. */
  get piles() {
    return this.#room >= 150
  }
  /** The size of a record on the heap. */
  get size() {
    return this.#fixedSize ?? (this.piles ? Math.min(160, Math.max(60, this.#room * 0.3)) : this.#width * 0.3)
  }
  /** Nothing moves any more, so nothing has to be drawn. */
  get resting() {
    return this.#still
  }

  /** Where the right wall is. The left one is the edge of the window. */
  get #end() {
    return this.piles ? this.#room : this.#width
  }

  resize(width: number, height: number) {
    const down = height - this.#height
    this.#width = width
    this.#height = height
    // The heap moves with the bottom of the window.
    for (const p of this.pieces) Body.translate(p.body, { x: 0, y: down })
    Composite.remove(this.#engine.world, this.#walls)
    this.#walls = []
    this.#wake()
    const box = (left: number, right: number, top: number, bottom: number) =>
      this.#walls.push(Bodies.rectangle((left + right) / 2, (top + bottom) / 2, right - left, bottom - top, { isStatic: true, friction: 0.6 }))
    // A phone has no walls. The record is almost as wide as the screen, so at its edge it would break where my finger lets go.
    if (this.piles) {
      box(-WALL, this.#end + WALL, height, height + WALL)
      box(-WALL, 0, -4000, height)
      box(this.#end, this.#end + WALL, -4000, height)
    }
    Composite.add(this.#engine.world, this.#walls)
  }

  drop(drop: Drop) {
    this.#still = false
    const { size, x, y, turn, thrown, wait = 0 } = drop
    const body = Bodies.circle(x, y, this.size / 2, { restitution: 0.35, friction: 0.5, frictionAir: 0.002 })
    // Two whole records go through each other. Or two that leave the same place would break there, at each other.
    body.collisionFilter.group = -1
    Body.setAngle(body, (turn * Math.PI) / 180)
    if (thrown) {
      const aim = this.#aim({ x, y })
      // A slow swipe, a button or a key still throws hard enough to reach the heap.
      const speed = Math.min(45, Math.max(20, -aim.x, -thrown.x / 60))
      // In a box the heap is below, so it only gets a push to its place.
      Body.setVelocity(body, this.#gap ? { x: -speed, y: Math.max(-12, Math.min(6, thrown.y / 60)) - 4 } : aim)
      Body.setAngularVelocity(body, -0.12)
    }
    // Over the free column it touches nothing. In its place it can hit the others.
    body.collisionFilter.mask = this.#gap ? 0 : SOLID
    this.pieces.push({ drop, body, outline: null, middle: { x: 0, y: 0 }, size, wait, loose: 0, state: this.#gap ? 'flying' : 'lying' })
    if (!wait) Composite.add(this.#engine.world, body)
    if (this.piles) this.#makeRoom()
  }

  /** The speed that brings a record from here to its heap. */
  #aim(at: Matter.Vector) {
    const up = 3 + this.#random() * 4
    const fall = Math.max(this.size, (this.#height - at.y) * 0.8)
    const time = (up + Math.sqrt(up * up + 2 * PER_STEP * fall)) / PER_STEP
    const margin = this.size * 0.6
    return { x: (margin + this.#random() * (this.#end - margin * 2) - at.x) / time, y: -up }
  }

  /** The record is gone, and its pieces are in its place. Every record breaks in its own way. */
  #break(whole: Piece) {
    const { position, velocity, angle } = whole.body
    this.#remove(whole)
    for (const { outline, solid, middle } of fracture(this.#random).shapes) {
      const shape = solid.map((p) => ({ x: p.x * this.size, y: p.y * this.size }))
      const body = Bodies.fromVertices(0, 0, [shape], { restitution: 0.2, friction: 0.5, frictionAir: 0.002 })
      const place = Vector.add(position, Vector.mult(Vector.rotate(middle, angle), this.size))
      const out = Vector.mult(Vector.normalise(Vector.sub(place, position)), 3.5)
      body.collisionFilter.category = LOOSE
      Body.setAngle(body, angle)
      Body.setPosition(body, place)
      Body.setVelocity(body, { x: velocity.x * 0.6 + out.x, y: Math.min(0, velocity.y) * 0.6 + out.y - 1.5 })
      Body.setAngularVelocity(body, (this.#random() - 0.5) * 0.35)
      // They are where they belong, also when a corner is still inside a wall.
      this.pieces.push({ drop: whole.drop, body, outline, middle, size: this.size, wait: 0, loose: DOWN, state: 'lying' })
      Composite.add(this.#engine.world, body)
    }
    // While it was whole it could not make room. Now an old record can leave for its pieces.
    if (this.piles) this.#makeRoom()
  }

  /** The oldest records fall out through the floor, until the pieces of the others are few enough. A whole record counts as the most pieces it can break into. */
  #makeRoom() {
    const records = new Map<Drop, number>()
    // A whole record never leaves: it would hit nothing on its way out, so it would never break.
    const whole = new Set<Drop>()
    for (const { drop, outline, state } of this.pieces) {
      if (state === 'leaving' || state === 'returning') continue
      records.set(drop, (records.get(drop) ?? 0) + (outline ? 1 : PIECES[1]))
      if (!outline) whole.add(drop)
    }
    // Next to the column, the heap must also not grow too high.
    let places = this.#gap ? Math.max(4, Math.floor((this.#room * this.#height * 0.45) / this.size ** 2)) : Infinity
    let room = MOST
    const old = new Set<Drop>()
    for (const [drop, pieces] of [...records].reverse()) {
      room -= pieces
      if ((room < 0 || places-- < 1) && !whole.has(drop)) old.add(drop)
    }
    if (!old.size) return
    for (const p of this.pieces) {
      if (!old.has(p.drop)) continue
      p.state = 'leaving'
      p.body.collisionFilter.mask = 0
    }
    this.#wake()
  }

  /** The engine lets pieces sleep when they lie still, or a big heap would tremble. It does not see that something below them went away. */
  #wake() {
    this.#still = false
    for (const { body } of this.pieces) Sleeping.set(body, false)
  }

  /** The pieces fly back and become one record again. False when none are here. */
  recall(id: string) {
    this.#wake()
    for (const p of this.pieces) {
      if (p.drop.id !== id) continue
      Composite.remove(this.#engine.world, p.body)
      p.state = 'returning'
      p.wait = RETURN
    }
    return this.pieces.some((p) => p.state === 'returning')
  }

  /** The mouse pushes the pieces around. */
  touch(x: number, y: number) {
    const push = Vector.sub({ x, y }, this.#mouse)
    this.#mouse = { x, y }
    // The mouse came back from somewhere else. That is not a push.
    if (Vector.magnitude(push) > 250) return
    for (const { body, state } of this.pieces) {
      const near = 1 - Vector.magnitude(Vector.sub(body.position, this.#mouse)) / REACH
      if (state !== 'lying' || near <= 0) continue
      const speed = Vector.add(body.velocity, Vector.mult(push, near * 0.4))
      Sleeping.set(body, false)
      this.#still = false
      // Not faster, or a piece could go through a wall.
      Body.setVelocity(body, Vector.mult(speed, Math.min(1, 16 / Vector.magnitude(speed))))
    }
  }

  step() {
    for (const p of [...this.pieces]) {
      if (p.state === 'returning') this.#return(p)
      else if (p.wait) {
        if (!--p.wait) Composite.add(this.#engine.world, p.body)
      } else {
        if (p.loose && !--p.loose) p.body.collisionFilter.category = 1
        const { min, max } = p.body.bounds
        // Over the free column a record shrinks by its share of the way that is left. So it is as small as its pieces where it can hit one, also after a fast swipe.
        const share = p.state === 'flying' && this.piles ? Math.min(1, -p.body.velocity.x / Math.max(1, max.x - this.#end)) : 0.09
        if (!p.outline) p.size += (this.size - p.size) * share
        // Also when it is already over the left edge: there it breaks at the wall at once.
        if (p.state === 'flying' && max.x <= this.#end) {
          p.state = 'lying'
          p.body.collisionFilter.mask = SOLID
        }
        if (min.y > this.#height + p.size) this.#remove(p)
      }
    }
    this.#hit.clear()
    Engine.update(this.#engine, 1000 / 60)
    for (const p of [...this.pieces]) if (!p.outline && this.#hit.has(p.body)) this.#break(p)
    // A small piece that is pushed hard can end up inside a wall. Put it back. Lying on the floor, a piece is always a little inside it: that stays, but for a crumb a little is less.
    const inside = (depth: number, of: number) => (depth > Math.min(4, of / 4) ? depth : 0)
    for (const { body, state, outline } of this.pieces) {
      // Not a whole record: its bounds reach ahead as far as it moves, so it would wait in front of the wall.
      if (state !== 'lying' || !outline) continue
      const { min, max } = body.bounds
      const x = inside(-min.x, max.x - min.x) - inside(max.x - this.#end, max.x - min.x)
      const y = this.piles ? -inside(max.y - this.#height, max.y - min.y) : 0
      if (x || y) Body.translate(body, { x, y })
    }
    this.#still = this.pieces.every((p) => p.state === 'lying' && !p.wait && p.body.isSleeping)
  }

  /** Runs until nothing moves, without showing it. */
  settle() {
    for (let i = 0; i < 600 && !this.resting; i++) this.step()
  }

  #return(p: Piece) {
    const { drop, body, middle } = p
    if (!p.wait) return this.#remove(p)
    // Each step covers its share of the way that is left, so it always arrives in time.
    const part = 1 - ((p.wait - 1) / p.wait) ** 2
    const upright = Math.round(body.angle / (2 * Math.PI)) * 2 * Math.PI
    const home = Vector.add(drop.home ?? drop, Vector.mult(middle, drop.size))
    p.size += (drop.size - p.size) * part
    Body.setPosition(body, Vector.add(body.position, Vector.mult(Vector.sub(home, body.position), part)))
    Body.setAngle(body, body.angle + (upright - body.angle) * part)
    p.wait--
  }

  #remove(p: Piece) {
    Composite.remove(this.#engine.world, p.body)
    this.pieces.splice(this.pieces.indexOf(p), 1)
  }
}
