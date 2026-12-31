import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fracture, Heap, IN_BOX, MOST, PIECES, seeded, type Drop, type Piece } from '../web/physics.ts'

const WIDTH = 1440
const HEIGHT = 900
const GAP = 480
const record = (id: string, more: Partial<Drop> = {}): Drop => ({ id, x: WIDTH / 2, y: 300, size: 400, turn: 30, thrown: { x: 0, y: 0 }, ...more })
const run = (heap: Heap, steps: number) => {
  for (let i = 0; i < steps; i++) heap.step()
}
/** A heap that does the same in every run of the tests. */
const heapOf = (gap: number, size?: number) => new Heap(gap, size, seeded('heap'))

type Outline = { x: number; y: number }[]
const area = (o: Outline) => Math.abs(o.reduce((sum, p, i) => sum + p.x * o[(i + 1) % o.length].y - o[(i + 1) % o.length].x * p.y, 0)) / 2
/** The area of a record of size 1. */
const ROUND = Math.PI / 4
const pattern = (outlines: Outline[]) => JSON.stringify(outlines)

/** The pieces of every record. Fails when a record is still whole, or when its pieces are not one whole record. */
function broken(heap: Heap) {
  const records = new Map<string, Piece[]>()
  for (const p of heap.pieces) records.set(p.drop.id, [...(records.get(p.drop.id) ?? []), p])
  for (const [id, pieces] of records) {
    assert.ok(pieces.length >= PIECES[0] && pieces.length <= PIECES[1], `${id} has ${pieces.length} pieces`)
    const covered = pieces.reduce((sum, p) => sum + area(p.outline ?? []), 0)
    assert.ok(Math.abs(covered / ROUND - 1) < 0.01, `${id}: a piece is lost or there twice`)
  }
  return records
}

/** Runs until every record broke. Gives the place where each one was whole for the last time. */
function landings(heap: Heap) {
  const last = new Map<string, { x: number; y: number }>()
  for (let steps = 0; heap.pieces.some((p) => !p.outline); steps++) {
    assert.ok(steps < 600, 'a record never broke')
    for (const p of heap.pieces) if (!p.outline) last.set(p.drop.id, { ...p.body.position })
    heap.step()
  }
  return last
}

test('every break is different, and the same numbers give the same break', () => {
  const patterns = new Set(Array.from({ length: 40 }, (_, i) => pattern(fracture(seeded(`song ${i}`)).shapes.map((s) => s.outline))))
  assert.equal(patterns.size, 40)
  const counts = new Set(Array.from({ length: 40 }, (_, i) => fracture(seeded(`song ${i}`)).shapes.length))
  assert.ok(counts.size > 4, 'the number of pieces changes too')
  // A small record in a list keeps its cracks.
  assert.deepEqual(fracture(seeded('song 7')), fracture(seeded('song 7')))
  assert.notDeepEqual(fracture(seeded('song 7')).cracks, fracture(seeded('song 8')).cracks)
})

test('two records on the heap never break in the same way', () => {
  // Without numbers of its own, like the page uses it.
  const heap = new Heap(GAP)
  heap.resize(WIDTH, HEIGHT)
  for (let i = 0; i < 6; i++) {
    heap.drop(record(`r${i}`))
    run(heap, 30)
  }
  heap.settle()
  const records = broken(heap)
  assert.equal(records.size, 6)
  const patterns = new Set([...records.values()].map((pieces) => pattern(pieces.map((p) => p.outline!))))
  assert.equal(patterns.size, 6)
})

test('the pieces of one record cover it: no gap, nothing twice, nothing outside', () => {
  const sources = [...Array.from({ length: 200 }, (_, i) => seeded(`cover ${i}`)), () => 0, () => 0.5, () => 0.999999]
  for (const [i, random] of sources.entries()) {
    const { shapes, cracks } = fracture(random)
    assert.ok(shapes.length >= PIECES[0] && shapes.length <= PIECES[1], `${shapes.length} pieces`)
    assert.ok(cracks.length >= 5)
    const covered = shapes.reduce((sum, s) => sum + area(s.outline), 0)
    assert.ok(Math.abs(covered / ROUND - 1) < 0.01, `break ${i} covers ${covered / ROUND} of the record`)
    for (const { outline, solid, middle } of shapes) {
      assert.ok(outline.every((p) => Math.hypot(p.x, p.y) < 0.5001))
      // Not a crumb and not a splinter: the heap could not hold it.
      assert.ok(area(outline) > ROUND * 0.002 && solid.length >= 3)
      assert.ok(Math.hypot(middle.x, middle.y) < 0.5)
    }
    // A point of the record is in one piece. Equal areas alone could hide a gap behind a piece that lies on another.
    const points = seeded(`points ${i}`)
    for (let n = 0; n < 200; n++) {
      const [angle, far] = [points() * Math.PI * 2, Math.sqrt(points()) * 0.495]
      const [x, y] = [Math.cos(angle) * far, Math.sin(angle) * far]
      const inside = (o: Outline) => o.reduce((hit, a, k) => {
        const b = o[(k + 1) % o.length]
        return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !hit : hit
      }, false)
      assert.equal(shapes.filter((s) => inside(s.outline)).length, 1)
    }
  }
})

test('a record is whole until it hits something', () => {
  /** Runs until the record breaks. Before that it must be one whole record, and it must break at a wall or at the floor. */
  function flight(heap: Heap, id: string, right: number, floor: number) {
    for (let steps = 0; ; steps++) {
      assert.ok(steps < 600, 'it never broke')
      const mine = heap.pieces.filter((p) => p.drop.id === id)
      if (mine.length > 1 || mine[0].outline) return steps
      const { bounds, velocity } = mine[0].body
      // As far as it moves in one step, and a little more.
      const near = Math.hypot(velocity.x, velocity.y) + 3
      const free = bounds.min.x > near && bounds.max.x < right - near && bounds.max.y < floor - near
      heap.step()
      const now = heap.pieces.filter((p) => p.drop.id === id)
      if (free) assert.ok(now.length === 1 && !now[0].outline, `it broke in the air, after ${steps} steps`)
    }
  }

  // Thrown by a key, by a slow hand and by a fast hand.
  for (const thrown of [{ x: 0, y: 0 }, { x: -300, y: 200 }, { x: -2600, y: -700 }]) {
    const heap = heapOf(GAP)
    heap.resize(WIDTH, HEIGHT)
    heap.drop(record('a', { thrown }))
    assert.equal(heap.pieces.length, 1, 'it leaves whole')
    assert.equal(heap.pieces[0].outline, null)
    assert.ok(flight(heap, 'a', Infinity, HEIGHT) > 5, 'it flies first')
    heap.settle()
    broken(heap)
  }

  // On the deletion screen it falls out of the ring.
  const pile = heapOf(0, 70)
  pile.resize(400, 800)
  pile.drop(record('d', { x: 200, y: 250, size: 228, turn: 0 }))
  assert.ok(flight(pile, 'd', 400, 800) > 10)
})

test('records that leave the ring together break on the pile, not at each other', () => {
  // Two songs deleted at once, a screen opened in the middle of a deletion, and a tab that was in the background.
  for (const [count, apart] of [[2, 7], [IN_BOX, 7], [IN_BOX, 0]]) {
    for (let again = 0; again < 8; again++) {
      const pile = new Heap(0, 76, seeded(`ring ${again}`))
      pile.resize(416, 900)
      // All are there before the first step, like on the page. The ring is 460 above the floor.
      for (let i = 0; i < count; i++) pile.drop(record(`d${i}`, { x: 208, y: 440, size: 228, turn: 0, wait: i * apart }))
      assert.ok(pile.pieces.length === count && pile.pieces.every((p) => !p.outline), 'they leave whole')
      for (const [id, at] of landings(pile)) assert.ok(at.y > 700, `${id} broke in the air, ${Math.round(900 - at.y)} above the floor`)
      pile.settle()
      assert.equal(broken(pile).size, count)
      assert.ok(pile.pieces.every(({ body: { position: at } }) => at.x > 0 && at.x < 416 && at.y > 700 && at.y < 900))
    }
  }
})

test('a thrown record breaks on the left and stays there, slow or fast, in every window', () => {
  for (const [width, height] of [[800, 600], [1180, 820], [1440, 900], [2560, 1300]]) {
    const heap = heapOf(GAP)
    heap.resize(width, height)
    for (let i = 0; i < 5; i++) {
      heap.drop(record(`r${i}`, { x: width / 2 - i * 30, y: height * 0.35, thrown: { x: -i * 900, y: (i - 2) * 500 } }))
      run(heap, 20)
    }
    heap.settle()
    assert.ok(heap.resting, 'the heap comes to rest, so the page stops drawing')
    const records = broken(heap)
    assert.ok(records.has('r4') && records.size >= 4)
    for (const { body } of heap.pieces) assert.ok(body.position.x > 0 && body.position.x < (width - GAP) / 2 && body.position.y < height)
  }
})

test('undo brings all pieces back to the card and then removes them', () => {
  const heap = heapOf(GAP)
  heap.resize(WIDTH, HEIGHT)
  heap.drop(record('a', { home: { x: 700, y: 310 } }))
  heap.drop(record('b'))
  heap.settle()
  heap.recall('a')
  run(heap, 24)
  // Still all of them, so they are one whole record when the card shows up again.
  const back = broken(heap).get('a')!
  for (const p of back) {
    assert.ok(Math.hypot(p.body.position.x - 700 - p.middle.x * 400, p.body.position.y - 310 - p.middle.y * 400) < 1)
    assert.ok(Math.abs(Math.sin(p.body.angle)) < 0.01)
  }
  run(heap, 1)
  assert.deepEqual(new Set(heap.pieces.map((p) => p.drop.id)), new Set(['b']))
})

test('undo also brings back a record that still flies whole', () => {
  const heap = heapOf(GAP)
  heap.resize(WIDTH, HEIGHT)
  heap.drop(record('a', { home: { x: 700, y: 310 } }))
  run(heap, 5)
  assert.ok(heap.recall('a'))
  run(heap, 24)
  const [whole] = heap.pieces
  assert.ok(heap.pieces.length === 1 && !whole.outline, 'it never broke')
  assert.ok(Math.hypot(whole.body.position.x - 700, whole.body.position.y - 310) < 1)
  assert.ok(Math.abs(Math.sin(whole.body.angle)) < 0.01)
  run(heap, 1)
  assert.equal(heap.pieces.length, 0)
  assert.ok(!heap.recall('a'))
})

test('a record that I let go over the left edge of the window breaks there too', () => {
  for (const [width, height] of [[1000, 700], [1440, 900], [2560, 1300]]) {
    for (const over of [1, 10, 40]) {
      const heap = heapOf(GAP)
      heap.resize(width, height)
      // The body is as big as a piece of the heap, and its left side is this far outside.
      heap.drop(record('a', { x: heap.size / 2 - over, y: height * 0.4, thrown: { x: -1500, y: 0 } }))
      landings(heap)
      heap.settle()
      assert.ok(heap.resting)
      assert.ok(broken(heap).has('a'))
      for (const { body } of heap.pieces) assert.ok(body.position.x > 0 && body.position.x < (width - GAP) / 2 && body.position.y < height)
    }
  }
})

test('an old record makes room, and on a phone nothing stays', () => {
  const heap = heapOf(GAP)
  heap.resize(WIDTH, HEIGHT)
  for (let i = 0; i < 60; i++) {
    heap.drop(record(`k${i}`))
    run(heap, 5)
  }
  heap.settle()
  assert.ok(heap.pieces.length <= MOST)
  assert.ok(heap.pieces.some((p) => p.drop.id === 'k59') && !heap.pieces.some((p) => p.drop.id === 'k0'))

  // By a key, and by a hand that lets go somewhere on the left. The record is almost as wide as the phone, so it must not break at the edge.
  for (const width of [375, 390, 430]) {
    for (const left of [0, 80, 110, 131, 140, 160]) {
      const phone = heapOf(GAP)
      phone.resize(width, 700)
      assert.equal(phone.piles, false)
      phone.drop(record('a', { x: width / 2 - left, size: width - 32, thrown: { x: left ? -900 : 0, y: 0 } }))
      for (let steps = 0; phone.pieces.length; steps++) {
        assert.ok(steps < 600, 'it never left')
        assert.ok(phone.pieces.length === 1 && !phone.pieces[0].outline, `let go ${left} left on ${width}: it broke after ${steps} steps`)
        phone.step()
      }
      assert.ok(phone.resting)
    }
  }
})

test('a record in the air never makes room: it breaks first, however fast the next ones come', () => {
  /** Fails when a whole record is on its way out through the floor, or when too many pieces are here. */
  const fly = (heap: Heap, steps: number) => {
    for (let i = 0; i < steps; i++) {
      heap.step()
      for (const p of heap.pieces) assert.ok(p.outline || p.state !== 'leaving', `${p.drop.id} leaves whole`)
      const here = heap.pieces.filter((p) => p.state !== 'leaving')
      assert.ok(here.length <= MOST, `${here.length} pieces`)
    }
  }

  // Four and five keys in a second. On a big screen the way is long, so some records are in the air at once.
  for (const [width, height, apart] of [[2600, 1368, 12], [2600, 1368, 15], [1440, 868, 8]]) {
    const heap = heapOf(560)
    heap.resize(width, height)
    for (let i = 0; i < 60; i++) {
      heap.drop(record(`k${i}`, { x: width / 2, y: height * 0.4 }))
      fly(heap, apart)
    }
    fly(heap, 200)
    heap.settle()
    const records = broken(heap)
    assert.ok(records.has('k59') && !records.has('k0'), 'the old ones still make room')
  }

  // The deletion screen is opened in the middle of a deletion, and more songs are deleted before the first record landed.
  for (const [more, after] of [[1, 42], [2, 42], [2, 84]]) {
    // Once every record breaks into the most pieces. Then one of them is too many, and it can only leave after it broke.
    const pile = new Heap(0, 76, more > 1 ? seeded('heap') : () => 0.999999)
    pile.resize(416, 900)
    const ring = (i: number, wait: number) => pile.drop(record(`d${i}`, { x: 208, y: 440, size: 228, turn: 0, wait }))
    for (let i = 0; i < IN_BOX; i++) ring(i, i * 7)
    fly(pile, after)
    for (let i = 0; i < more; i++) ring(IN_BOX + i, i * 7)
    fly(pile, 300)
    pile.settle()
    const records = broken(pile)
    assert.ok(records.size >= IN_BOX - 1 && records.has(`d${IN_BOX + more - 1}`), `${records.size} records stay`)
  }
})

test('a thrown record is as small as its pieces when it breaks, and it does not wait in front of the wall', () => {
  // Also a narrow window, where the way to the heap is short.
  for (const width of [860, 1000, 1280, 1440, 1900]) {
    // By a key, and by a fast hand that lets go on the left: near the middle, far out, and over the heap.
    for (const left of [0, 110, 250, 350]) {
      const heap = heapOf(560)
      heap.resize(width, HEIGHT)
      heap.drop(record('a', { x: width / 2 - left, y: 380, size: 432, thrown: { x: left ? -2700 : 0, y: left ? -200 : 0 } }))
      const whole = heap.pieces[0]
      for (let steps = 0; ; steps++) {
        assert.ok(steps < 600, 'it never broke')
        // What the last picture of the whole record shows.
        const [drawn, x] = [whole.size, whole.body.position.x]
        heap.step()
        if (heap.pieces[0] !== whole) {
          assert.ok(drawn / heap.size < 1.05, `${width} wide, let go ${left} left: a record of ${Math.round(drawn)} becomes pieces of one of ${Math.round(heap.size)}`)
          break
        }
        assert.ok(x - whole.body.position.x > 15, `${width} wide, let go ${left} left: it waits ${Math.round(whole.body.bounds.min.x)} in front of the wall`)
      }
    }
  }

  // Out of the ring on the deletion screen it has more time, and it shrinks on its way down.
  const pile = heapOf(0, 76)
  pile.resize(416, 900)
  pile.drop(record('d', { x: 208, y: 440, size: 228, turn: 0 }))
  const whole = pile.pieces[0]
  let drawn = whole.size
  for (let steps = 0; pile.pieces[0] === whole; steps++) {
    assert.ok(steps < 600, 'it never broke')
    drawn = whole.size
    pile.step()
  }
  assert.ok(drawn / 76 < 1.05, `a record of ${Math.round(drawn)} becomes pieces of one of 76`)
})

test('never too many pieces at once, however the records break', () => {
  // Every record breaks into the fewest pieces, or into the most, or as it comes.
  for (const random of [() => 0, () => 0.999999, seeded('many')]) {
    for (const gap of [GAP, 0]) {
      const heap = new Heap(gap, gap ? undefined : 60, random)
      heap.resize(gap ? 2560 : 420, gap ? 1300 : 800)
      for (let i = 0; i < 40; i++) {
        heap.drop(record(`m${i}`, gap ? { x: 1280 } : { x: 60 + ((i * 83) % 300), y: -60, size: 60, thrown: undefined }))
        for (let step = 0; step < 12; step++) {
          heap.step()
          // The ones that fall out through the floor touch nothing any more.
          const here = heap.pieces.filter((p) => p.state !== 'leaving')
          assert.ok(here.length <= MOST, `${here.length} pieces`)
        }
      }
      heap.settle()
      const records = broken(heap)
      assert.ok(heap.pieces.length <= MOST)
      assert.ok(records.size >= IN_BOX && records.has('m39'), `${records.size} records stay`)
    }
  }
})

test('a deleted record breaks when it lands, and a smaller window keeps the heap', () => {
  const heap = heapOf(0, 50)
  heap.resize(400, 800)
  for (let i = 0; i < IN_BOX; i++) heap.drop(record(`d${i}`, { thrown: undefined, x: 30 + ((i * 83) % 340), y: -60, size: 50, wait: i * 3 }))
  heap.settle()
  assert.equal(broken(heap).size, IN_BOX, 'a full box keeps every record')
  const all = heap.pieces.length
  heap.resize(400, 500)
  heap.settle()
  assert.equal(heap.pieces.length, all)
  assert.ok(heap.pieces.every((p) => p.body.bounds.max.y < 510))

  // On the result screen they fall in from above the window, one close after the other. No piece may come in before a record landed.
  for (let again = 0; again < 8; again++) {
    const random = seeded(`rain ${again}`)
    const rain = new Heap(0, 76, random)
    rain.resize(416, 900)
    for (let i = 0; i < IN_BOX; i++) rain.drop(record(`d${i}`, { thrown: undefined, x: 38 + random() * 340, y: -76, size: 76, turn: random() * 360, wait: i * 7 }))
    for (const [id, at] of landings(rain)) assert.ok(at.y > 700, `${id} broke in the air, ${Math.round(900 - at.y)} above the floor`)
    assert.equal(broken(rain).size, IN_BOX)
  }
})

test('the mouse moves the pieces, but never out of the heap', () => {
  const heap = heapOf(GAP)
  heap.resize(WIDTH, HEIGHT)
  for (let i = 0; i < 10; i++) {
    heap.drop(record(`r${i}`))
    run(heap, 10)
  }
  heap.settle()
  const before = heap.pieces.map((p) => p.body.position.x)
  for (let i = 0; i < 1200; i++) {
    heap.touch(240 + Math.sin(i / 4) * 300, HEIGHT - 60 - (i % 7) * 20)
    heap.step()
  }
  assert.ok(heap.pieces.filter((p, i) => Math.abs(p.body.position.x - before[i]) > 30).length > 10)
  heap.settle()
  assert.ok(heap.resting)
  assert.equal(heap.pieces.length, before.length)
  assert.ok(heap.pieces.every(({ body: { position: at } }) => at.x > 0 && at.x < 480 && at.y < HEIGHT))
})
