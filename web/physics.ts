import Matter from 'matter-js'

const { Bodies, Body, Composite, Engine, Events, Sleeping, Vector, Vertices } = Matter

export type Point = [number, number]

/** Where the record is hit, in percent. Off centre, so the pieces have different sizes. */
const HIT: Point = [41, 44]
/** The directions of the cracks, in degrees. */
const RAYS = [8, 57, 101, 163, 214, 262, 318]

const from = ([x, y]: Point, degrees: number, distance: number): Point => {
  const a = (degrees * Math.PI) / 180
  return [x + Math.cos(a) * distance, y + Math.sin(a) * distance]
}

/** How far it is from the hit to the edge of the record. */
function toEdge(degrees: number) {
  const [dx, dy] = from([0, 0], degrees, 1)
  const [x, y] = [HIT[0] - 50, HIT[1] - 50]
  const b = x * dx + y * dy
  return Math.sqrt(b * b - (x * x + y * y - 2500)) - b
}

/** Every crack is a jagged line from the hit to the edge, in percent. */
export const CRACKS = RAYS.map((ray, i): Point[] => {
  const reach = toEdge(ray)
  const steps = [0.13, 0.24, 0.31, 0.45, 0.53, 0.66, 0.79, 0.88]
  // Sharp near the hit, almost straight at the edge.
  return [HIT, ...steps.map((s, n) => from(HIT, ray + (Math.sin(i * 5.3 + n * 2.4) * 5) / (0.45 + s * 1.6), s * reach)), from(HIT, ray, reach)]
})

const far = ([x, y]: Point) => Math.hypot(x - HIT[0], y - HIT[1])

/**
 * The pieces of one wedge between two cracks, from the hit to the edge. A wedge breaks across at two places, and its outer part once more along the middle.
 * Neighbours share every line, so the pieces fit together before they move. `corners` is how round the outer edge is.
 */
function wedge(i: number, corners: number): Point[][] {
  const next = (i + 1) % RAYS.length
  const [start, end] = [RAYS[i], RAYS[next] > RAYS[i] ? RAYS[next] : RAYS[next] + 360]
  const [left, right] = [CRACKS[i], CRACKS[next]]
  const middle = (start + end) / 2
  // Not at the same height in every wedge.
  const [low, high] = [2 + (i % 3), 5 + ((i * 2) % 3)]
  /** The bend in the line that goes across at point `n` of both cracks. */
  const bend = (n: number) => from(HIT, middle + Math.sin(i * 3.1 + n) * 4, ((far(left[n]) + far(right[n])) / 2) * (1 + 0.1 * Math.sin(i * 1.7 + n * 2.3)))
  const [inner, outer] = [bend(low), bend(high)]
  const rim = from(HIT, middle, toEdge(middle))
  const split = from(HIT, middle + Math.cos(i * 2.9) * 3, (far(outer) + far(rim)) / 2)
  const arc = (a: number, b: number) => Array.from({ length: corners - 1 }, (_, n) => a + ((b - a) * (n + 1)) / corners).map((d) => from(HIT, d, toEdge(d)))
  return [
    [HIT, ...left.slice(1, low + 1), inner, ...right.slice(1, low + 1).reverse()],
    [...left.slice(low, high + 1), outer, ...right.slice(low, high + 1).reverse(), inner],
    [...left.slice(high), ...arc(start, middle), rim, split, outer],
    [outer, split, rim, ...arc(middle, end), ...right.slice(high).reverse()],
  ]
}

/** In parts of the record size, 0 is its middle. */
const sized = (shape: Point[]) => shape.map(([x, y]) => ({ x: x / 100 - 0.5, y: y / 100 - 0.5 }))

const SHAPES = RAYS.flatMap((_, i) => {
  // Few corners are enough to fall. To the eye, the edge must be round.
  const rough = wedge(i, 3)
  return wedge(i, 12).map((shape, n) => {
    // The engine wants shapes without dents.
    const solid = Vertices.hull(sized(rough[n]) as Matter.Vertex[])
    return { outline: sized(shape), solid, middle: Vertices.centre(solid) }
  })
})
/** So many pieces has a broken record. */
export const PIECES = SHAPES.length

/** `x` and `y` are the middle of the record, `turn` is in degrees. */
export type Place = { x: number; y: number; size: number; turn: number }
export type Drop = Place & {
  id: string
  /** `breaks` is cracked and falls apart at the first thing it hits. */
  kind: 'broken' | 'breaks'
  /** The speed of my hand, in pixels per second. Without it the record only falls. */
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
  state: 'flying' | 'lying' | 'leaving' | 'returning'
}

const ALL = 0xffffffff
const GRAVITY = 0.0016
const PER_STEP = GRAVITY * (1000 / 60) ** 2
const WALL = 400
/** The mouse pushes the pieces that are so close. */
const REACH = 70
/** Steps of 1/60 second until the pieces are back on the card. */
export const RETURN = 24
/** More pieces than this at once would be slow. */
const MOST = 280
/** So many records are in one box. */
export const IN_BOX = Math.floor(MOST / PIECES)

/** Records that fly, break and heap up. It knows nothing about the page, so a test can run it. */
export class Heap {
  readonly pieces: Piece[] = []
  readonly #engine = Engine.create({ gravity: { x: 0, y: 1, scale: GRAVITY }, positionIterations: 8, enableSleeping: true })
  readonly #hit = new Set<Matter.Body>()
  readonly #gap: number
  readonly #fixedSize?: number
  #walls: Matter.Body[] = []
  #mouse = { x: 0, y: 0 }
  #still = true
  #width = 0
  #height = 0

  /** `gap` is a column in the middle that stays free, the heap is left of it. Without it there is one box. */
  constructor(gap: number, size?: number) {
    this.#gap = gap
    this.#fixedSize = size
    Events.on(this.#engine, 'collisionStart', ({ pairs }) => pairs.forEach((p) => this.#hit.add(p.bodyA).add(p.bodyB)))
  }

  /** Room next to the column. */
  get #room() {
    return this.#gap ? (this.#width - this.#gap) / 2 : this.#width
  }
  /** A phone has no room for a heap. There the record breaks at the edge, and the pieces fall out of the screen. */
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
    if (this.piles) box(-WALL, this.#end + WALL, height, height + WALL)
    box(-WALL, 0, -4000, height)
    box(this.#end, this.#end + WALL, -4000, height)
    Composite.add(this.#engine.world, this.#walls)
  }

  drop(drop: Drop) {
    this.#still = false
    const { size, x, y, turn, kind, thrown, wait = 0 } = drop
    const angle = (turn * Math.PI) / 180
    if (kind === 'broken') this.#break(drop, { x, y }, angle, size, wait, (at) => this.#aim(at))
    else {
      const body = Bodies.circle(x, y, this.size / 2, { restitution: 0.35, friction: 0.5, frictionAir: 0.002 })
      Body.setAngle(body, angle)
      if (thrown) {
        // A slow swipe, a button or a key still throws hard enough to reach the heap.
        const speed = Math.min(45, Math.max(20, -this.#aim({ x, y }).x, -thrown.x / 60))
        Body.setVelocity(body, { x: -speed, y: Math.max(-12, Math.min(6, thrown.y / 60)) - 4 })
        Body.setAngularVelocity(body, -0.12)
      }
      this.#add({ drop, body, outline: null, middle: { x: 0, y: 0 }, size, wait, state: 'flying' })
    }
    if (this.piles) this.#makeRoom()
  }

  /** The speed that brings a piece from here to its heap. */
  #aim(at: Matter.Vector) {
    const up = 3 + Math.random() * 4
    const fall = Math.max(this.size, (this.#height - at.y) * 0.8)
    const time = (up + Math.sqrt(up * up + 2 * PER_STEP * fall)) / PER_STEP
    const margin = this.size * 0.6
    return { x: (margin + Math.random() * (this.#end - margin * 2) - at.x) / time, y: -up }
  }

  #break(drop: Drop, at: Matter.Vector, angle: number, size: number, wait: number, speed: (at: Matter.Vector) => Matter.Vector) {
    for (const { outline, solid, middle } of SHAPES) {
      const shape = solid.map((p) => ({ x: p.x * this.size, y: p.y * this.size }))
      const body = Bodies.fromVertices(0, 0, [shape], { restitution: 0.2, friction: 0.5, frictionAir: 0.002 })
      const place = Vector.add(at, Vector.mult(Vector.rotate(middle, angle), size))
      Body.setAngle(body, angle)
      Body.setPosition(body, place)
      Body.setVelocity(body, speed(place))
      Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.35)
      this.#add({ drop, body, outline, middle, size, wait, state: 'flying' })
    }
  }

  #add(piece: Piece) {
    // Over the free column it touches nothing. In its place it can hit the others.
    if (this.#gap) piece.body.collisionFilter.mask = 0
    else piece.state = 'lying'
    this.pieces.push(piece)
    if (!piece.wait) Composite.add(this.#engine.world, piece.body)
  }

  /** The oldest records fall out through the floor. */
  #makeRoom() {
    const most = !this.#gap ? IN_BOX : Math.min(IN_BOX, Math.max(4, Math.floor((this.#room * this.#height * 0.45) / this.size ** 2)))
    const records = [...new Set(this.pieces.filter((p) => p.state !== 'leaving' && p.state !== 'returning').map((p) => p.drop))]
    const old = new Set(records.slice(0, -most))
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
        p.size += (this.size - p.size) * 0.09
        const { min, max } = p.body.bounds
        if (p.state === 'flying' && min.x >= 0 && max.x <= this.#end) {
          p.state = 'lying'
          p.body.collisionFilter.mask = ALL
        }
        if (min.y > this.#height + p.size) this.#remove(p)
      }
    }
    this.#hit.clear()
    Engine.update(this.#engine, 1000 / 60)
    for (const p of [...this.pieces]) {
      if (p.drop.kind !== 'breaks' || p.outline || !this.#hit.has(p.body)) continue
      this.#remove(p)
      const { position, velocity, angle } = p.body
      this.#break(p.drop, position, angle, this.size, 0, (at) => {
        const out = Vector.mult(Vector.normalise(Vector.sub(at, position)), 3.5)
        return { x: velocity.x * 0.6 + out.x, y: Math.min(0, velocity.y) * 0.6 + out.y - 1.5 }
      })
      // They are where they belong, also when a corner is still inside a wall.
      for (const piece of this.pieces.slice(-PIECES)) {
        piece.state = 'lying'
        piece.body.collisionFilter.mask = ALL
      }
    }
    // A small piece that is pushed hard can end up inside a wall. Put it back. Lying on the floor, a piece is always a little inside it: that stays.
    const inside = (depth: number) => (depth > 4 ? depth : 0)
    for (const { body, state } of this.pieces) {
      if (state !== 'lying') continue
      const { min, max } = body.bounds
      const x = inside(-min.x) - inside(max.x - this.#end)
      const y = this.piles ? -inside(max.y - this.#height) : 0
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
