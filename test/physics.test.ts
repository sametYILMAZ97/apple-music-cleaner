import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boxZoom, measured, scaleOf } from '../web/boxes.ts'
import { keptPile, keptSize } from '../web/kept.ts'
import { fracture, Heap, MOST, PIECES, RETURN, seeded, type Drop, type Form, type Piece } from '../web/physics.ts'

/** The box of the swipe page in a window of 1512 x 900, 1280 x 760 and 1890 x 1130. Then the one of the start page, and a low one. */
const BOXES = [[210, 659], [174, 531], [269, 882], [400, 720], [174, 290]]
const [WIDTH, HEIGHT] = BOXES[0]
/** The red field of the result page, in the same three windows. */
const FIELDS = [[844, 806], [711, 670], [1059, 1036]]
/** A record that leaves the hand in the song zone. 0 is the left wall and the floor. */
const record = (id: string, more: Partial<Drop> = {}): Drop => ({ id, x: WIDTH + 700, y: -430, size: 576, turn: 30, thrown: { x: 0, y: 0 }, ...more })
const songs = (count: number, name = 'song') => Array.from({ length: count }, (_, i) => ({ id: `${name} ${i}` }))
const run = (heap: Heap, steps: number) => {
  for (let i = 0; i < steps; i++) heap.step()
}
/** A heap that does the same in every run of the tests. */
function heapOf(width = WIDTH, height = HEIGHT, form: Form = 'box', full = width) {
  const heap = new Heap({ random: seeded('heap'), form })
  heap.resize(width, height, { full })
  return heap
}

type Outline = { x: number; y: number }[]
const area = (o: Outline) => Math.abs(o.reduce((sum, p, i) => sum + p.x * o[(i + 1) % o.length].y - o[(i + 1) % o.length].x * p.y, 0)) / 2
/** The area of a record of size 1. */
const ROUND = Math.PI / 4
const pattern = (outlines: Outline[]) => JSON.stringify(outlines)
const peak = (heap: Heap) => Math.max(...heap.pieces.map((p) => -p.y))

/** The pieces of every record. Fails when a record is still whole, or when its pieces are not one whole record. */
function broken(heap: Heap) {
  const records = new Map<string, Piece[]>()
  for (const p of heap.pieces) records.set(p.drop.id, [...(records.get(p.drop.id) ?? []), p])
  for (const [id, pieces] of records) {
    assert.ok(pieces.length >= 45, `${id} has ${pieces.length} pieces`)
    const covered = pieces.reduce((sum, p) => sum + area(p.outline ?? []), 0)
    assert.ok(Math.abs(covered / ROUND - 1) < 0.01, `${id}: a piece is lost or there twice`)
  }
  return records
}

/** Every piece is between the walls and below the ceiling. Only old ones are below the floor. */
function inside(heap: Heap, width: number, height: number) {
  for (const p of heap.pieces) {
    if (!p.outline) continue
    assert.ok(p.x > -6 && p.x < width + 6, `a piece at ${p.x} of ${width}`)
    assert.ok(p.y > -height + 11, `a piece ${-p.y} high in a zone of ${height}`)
    if (p.state === 'loose') assert.ok(p.y < 3, `a loose piece ${p.y} below the floor`)
  }
}

test('every break is different, and the same numbers give the same break', () => {
  const patterns = new Set(Array.from({ length: 40 }, (_, i) => pattern(fracture(seeded(`song ${i}`)).shapes.map((s) => s.outline))))
  assert.equal(patterns.size, 40)
  assert.deepEqual(fracture(seeded('song 7')), fracture(seeded('song 7')))
  assert.notDeepEqual(fracture(seeded('song 7')).cracks, fracture(seeded('song 8')).cracks)
})

test('two records on the heap never break in the same way, and a song always breaks in its own way', () => {
  const heap = heapOf()
  for (let i = 0; i < 6; i++) {
    heap.drop(record(`r${i}`))
    run(heap, 30)
  }
  heap.settle()
  const records = broken(heap)
  assert.equal(records.size, 6)
  const patterns = new Set([...records.values()].map((pieces) => pattern(pieces.map((p) => p.outline!))))
  assert.equal(patterns.size, 6)
  // Thrown, or there when the page opens: the same pieces.
  const again = heapOf()
  again.lay([{ id: 'r3' }])
  assert.equal(pattern(again.pieces.map((p) => p.outline!)), pattern(records.get('r3')!.map((p) => p.outline!)))
})

test('the pieces of one record cover it: no gap, nothing twice, nothing outside', () => {
  const sources = [...Array.from({ length: 200 }, (_, i) => seeded(`cover ${i}`)), () => 0, () => 0.5, () => 0.999999]
  for (const [i, random] of sources.entries()) {
    // In a box, in the red band, and on the red field of a large window.
    const count = [PIECES, 45, 148, 270][i % 4]
    const { shapes, cracks } = fracture(random, count)
    assert.equal(shapes.length, count)
    assert.ok(cracks.length >= 5)
    const covered = shapes.reduce((sum, s) => sum + area(s.outline), 0)
    assert.ok(Math.abs(covered / ROUND - 1) < 0.01, `break ${i} covers ${covered / ROUND} of the record`)
    for (const { outline, solid, middle } of shapes) {
      assert.ok(outline.every((p) => Math.hypot(p.x, p.y) < 0.5001))
      // Not a crumb and not a splinter: the heap could not hold it.
      assert.ok(area(outline) > (ROUND / count) * 0.15 && solid.length >= 3)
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

/** The longest way through a piece. */
const long = (o: Outline) => Math.max(...o.flatMap((a) => o.map((b) => Math.hypot(a.x - b.x, a.y - b.y))))

test('the pieces are small: 4 to 12 pixels, in every window and on the wide red field too', () => {
  for (const [width, height, form] of [...BOXES.map(([w, h]) => [w, h, 'box']), ...FIELDS.map(([w, h]) => [w, h, 'field']), [503, 120, 'band']] as [number, number, Form][]) {
    const heap = heapOf(width, height, form)
    heap.lay(songs(30))
    // As wide as a square with the same area.
    const wide = heap.pieces.map((p) => Math.sqrt(area(p.outline!)) * p.size).sort((a, b) => a - b)
    const at = (share: number) => wide[Math.floor(share * (wide.length - 1))]
    assert.ok(at(0.01) > 3.5 && at(0.99) < 12, `${form} ${width}: ${at(0.01)} to ${at(0.99)}`)
    assert.ok(at(0.5) > 5 && at(0.5) < 8, `${form} ${width}: most are ${at(0.5)}`)
    const longest = heap.pieces.map((p) => long(p.outline!) * p.size).sort((a, b) => a - b)
    assert.ok(longest[Math.floor(longest.length * 0.95)] < 15, 'no splinters')
  }
  // A record in a box breaks into 72, on a wide field into more, and not into larger ones.
  const record = (width: number, height: number, form: Form) => {
    const heap = heapOf(width, height, form)
    heap.lay([{ id: 'a' }])
    return [heap.pieces.length, Math.round(heap.size)]
  }
  assert.deepEqual([record(174, 531, 'box'), record(210, 659, 'box'), record(269, 882, 'box')], [[72, 55], [72, 57], [72, 64]])
  assert.deepEqual(record(503, 120, 'band'), [45, 48])
  assert.deepEqual([record(711, 670, 'field'), record(848, 806, 'field'), record(1054, 1036, 'field')], [[93, 73], [150, 92], [270, 124]])
  // The marked songs of the start page lie in a wider box, and are as large as on the swipe page of the same window.
  assert.deepEqual([1280, 1512, 1890].map((w) => Math.round(58 * boxZoom(w))), [55, 57, 64])
})

test('a record is whole until it hits something, and then as small as its pieces', () => {
  for (const [width, height] of BOXES) {
    // By a key, by a slow and by a fast hand, and let go near the middle, over the line of the zone, over the heap and over the edge of the window.
    for (const thrown of [{ x: 0, y: 0 }, { x: -300, y: 200 }, { x: -2600, y: -700 }]) {
      for (const x of [width + 700, width + 120, width / 2, 20, -40]) {
        for (const heaped of [0, 30]) {
          const heap = heapOf(width, height)
          heap.lay(songs(heaped))
          heap.step()
          heap.drop(record('a', { x, y: -height * 0.8, thrown }))
          const whole = heap.pieces.at(-1)!
          assert.equal(whole.outline, null, 'it leaves whole')
          for (let steps = 0; ; steps++) {
            assert.ok(steps < 300, 'it never broke')
            const { velocity } = whole.body!
            // As far as it moves in one step, and the slope of the heap.
            const near = heap.size / 2 + Math.hypot(velocity.x, velocity.y) + 6
            const top = Math.min(...heap.ground)
            const free = whole.y < top - near && whole.x > near && whole.x < width - near
            const [at, drawn] = [whole.x, whole.size]
            heap.step()
            const mine = heap.pieces.filter((p) => p.drop.id === 'a')
            if (mine[0].outline) {
              assert.ok(!free, `it broke in the air after ${steps} steps`)
              assert.ok(steps >= 10, 'it flies first')
              assert.ok(at > 0 && at < width, 'it broke outside the zone')
              assert.ok(drawn / heap.size < 1.05, `a record of ${Math.round(drawn)} becomes pieces of one of ${Math.round(heap.size)}`)
              break
            }
            assert.equal(mine.length, 1)
          }
          heap.settle()
          assert.ok(heap.resting, 'the heap comes to rest, so the page stops drawing')
          inside(heap, width, height)
        }
      }
    }
  }
})

test('records that leave together break on the heap, not at each other', () => {
  // Two songs deleted at once, a screen opened in the middle of a deletion, and a tab that was in the background.
  for (const [count, apart] of [[2, 7], [7, 7], [12, 0]]) {
    const heap = heapOf(862, 800, 'field')
    // Out of the record of now, above the heap.
    for (let i = 0; i < count; i++) assert.ok(heap.drop({ id: `d${i}`, x: 120, y: -560, size: 200, wait: i * apart }))
    assert.ok(heap.pieces.length === count && heap.pieces.every((p) => !p.outline), 'they leave whole')
    const last = new Map<string, number>()
    for (let steps = 0; heap.pieces.some((p) => !p.outline); steps++) {
      assert.ok(steps < 600, 'a record never broke')
      for (const p of heap.pieces) if (!p.outline) last.set(p.drop.id, p.y)
      heap.step()
    }
    for (const [id, y] of last) assert.ok(y > -260, `${id} broke in the air, ${Math.round(-y)} above the floor`)
    heap.settle()
    assert.equal(broken(heap).size, count)
    inside(heap, 862, 800)
  }
})

test('undo brings all pieces back to the record and then removes them', () => {
  const heap = heapOf()
  heap.drop(record('b'))
  run(heap, 40)
  heap.drop(record('a', { home: { x: 900, y: -400 } }))
  heap.settle()
  assert.ok(heap.recall('a'))
  assert.ok(!heap.has('a'))
  run(heap, RETURN)
  // Still all of them, so they are one whole record when the record on the page shows up again.
  for (const p of broken(heap).get('a')!) {
    assert.ok(Math.hypot(p.x - 900 - p.middle.x * 576, p.y + 400 - p.middle.y * 576) < 1)
    assert.ok(Math.abs(Math.sin(p.angle)) < 0.01)
  }
  run(heap, 1)
  assert.deepEqual(new Set(heap.pieces.map((p) => p.drop.id)), new Set(['b']))
  assert.ok(!heap.recall('a'))
})

test('undo also brings back a record that still flies whole', () => {
  const heap = heapOf()
  heap.drop(record('a', { home: { x: 900, y: -400 } }))
  run(heap, 5)
  assert.ok(heap.recall('a'))
  run(heap, RETURN)
  const [whole] = heap.pieces
  assert.ok(heap.pieces.length === 1 && !whole.outline, 'it never broke')
  assert.ok(Math.hypot(whole.x - 900, whole.y + 400) < 1 && Math.abs(whole.size - 576) < 1)
  assert.ok(Math.abs(Math.sin(whole.angle)) < 0.01)
  run(heap, 1)
  assert.equal(heap.pieces.length, 0)
  assert.ok(heap.resting)
})

test('undo brings back every record of a big heap, also one that lies still or sank below the floor', () => {
  const heap = heapOf()
  heap.lay(songs(90))
  const before = peak(heap)
  assert.ok(!heap.pieces.some((p) => p.drop.id === 'song 0') && heap.has('song 0'), 'the oldest one is below the floor')
  for (const id of ['song 89', 'song 70', 'song 0']) {
    assert.ok(heap.recall(id, { x: 900, y: -400, size: 500 }), id)
    run(heap, RETURN)
    const back = heap.pieces.filter((p) => p.drop.id === id)
    assert.equal(back.length, PIECES, `${back.length} pieces of ${id}`)
    for (const p of back) assert.ok(Math.hypot(p.x - 900 - p.middle.x * 500, p.y + 400 - p.middle.y * 500) < 1)
    heap.settle()
    assert.ok(heap.resting && !heap.has(id))
  }
  assert.ok(peak(heap) <= before, 'what lay on them comes down')

  // Most of the songs are taken off the list: the heap gets low, and nothing stays in the air.
  const list = heapOf()
  list.lay(songs(25))
  const high = peak(list)
  for (let i = 0; i < 20; i++) list.recall(`song ${i}`, undefined, true)
  list.settle()
  assert.equal(broken(list).size, 5)
  assert.ok(peak(list) < high * 0.6, `${peak(list)} of ${high}`)
})

test('a record that is taken off the list flies out to the right, whole', () => {
  const heap = heapOf()
  heap.lay(songs(5))
  heap.recall('song 2', undefined, true)
  run(heap, RETURN + 1)
  const whole = heap.pieces.find((p) => p.drop.id === 'song 2')!
  assert.ok(!whole.outline && whole.state === 'leaving' && whole.y < -60)
  const x = whole.x
  run(heap, 50)
  assert.ok(whole.x > x + 1000)
  heap.settle()
  assert.ok(heap.resting && !heap.pieces.includes(whole))
})

test('a big heap keeps every record, costs few loose pieces and never passes its ceiling', () => {
  for (const [width, height] of [...BOXES.slice(1, 3), BOXES[4]]) {
    const heap = heapOf(width, height)
    for (let i = 0; i < 45; i++) {
      heap.drop(record(`k${i}`, { x: width + 700 }))
      for (let step = 0; step < 16; step++) {
        heap.step()
        const loose = heap.pieces.filter((p) => p.body)
        assert.ok(loose.length <= MOST, `${loose.length} loose pieces`)
        if (step % 6 === 0) inside(heap, width, height)
      }
    }
    heap.settle()
    assert.ok(heap.resting)
    inside(heap, width, height)
    for (let i = 0; i < 45; i++) assert.ok(heap.has(`k${i}`), `k${i} is lost`)
    // 12 % of the box stays free, and 34 px at least.
    assert.ok(heap.level.top <= height - Math.max(34, height * 0.12) + 4, `${Math.round(heap.level.top)} high in a box of ${height}`)
    assert.ok(heap.pieces.filter((p) => p.state === 'still').length > 300, 'the old pieces stay visible')
  }
})

test('never too many loose pieces, however fast the records come', () => {
  for (const form of ['box', 'field'] as const) {
    for (const apart of [3, 8]) {
      const [width, height] = form === 'box' ? BOXES[0] : FIELDS[2]
      const heap = heapOf(width, height, form)
      for (let i = 0; i < 30; i++) {
        heap.drop(record(`m${i}`, { x: width + 700 }))
        for (let step = 0; step < apart; step++) {
          heap.step()
          assert.ok(heap.pieces.filter((p) => p.body).length <= heap.most)
        }
      }
      heap.settle()
      assert.ok(heap.resting && heap.has('m0') && heap.has('m29'))
      inside(heap, width, height)
    }
  }
})

test('the heap of a page lies there at once, and always the same', () => {
  for (const [width, height] of BOXES) {
    const [a, b] = [heapOf(width, height), heapOf(width, height)]
    a.lay(songs(25))
    b.lay(songs(25))
    assert.ok(a.pieces.length > 400 && a.pieces.every((p) => p.outline && p.state === 'still'))
    assert.deepEqual(a.pieces.map((p) => [p.x, p.y]), b.pieces.map((p) => [p.x, p.y]))
    inside(a, width, height)
    a.step()
    assert.ok(a.resting, 'nothing moves')
    // From wall to wall.
    assert.ok(a.ground.slice(20, 20 + width).filter((y) => y < -4).length > width * 0.8)
  }
})

test('the heap of a wide zone goes from wall to wall, with few records and with very many', () => {
  for (const [width, height, count] of [[730, 240, 14], [730, 150, 617], [862, 430, 24], [1077, 560, 200]]) {
    const heap = heapOf(width, height)
    heap.lay(songs(count))
    inside(heap, width, height)
    const ground = heap.ground.slice(20, 20 + width)
    assert.ok(ground.filter((y) => y < -4).length > width * 0.9, `${count} records, ${width} x ${height}`)
  }
})

/** The mean height of the heap in each tenth of the zone, with the loose pieces on top. */
function tenths(heap: Heap, width: number) {
  const top = heap.ground.slice(20, 20 + width)
  for (const p of heap.pieces) if (p.state === 'loose') for (let x = Math.max(0, Math.round(p.x) - 4); x <= Math.min(width - 1, p.x + 4); x++) top[x] = Math.min(top[x], p.y)
  return Array.from({ length: 10 }, (_, i) => {
    const part = top.slice((i * width) / 10, ((i + 1) * width) / 10)
    return -part.reduce((a, b) => a + b, 0) / part.length
  })
}

test('records that fall one after the other make a heap from wall to wall, not a tower', () => {
  for (const [count, apart] of [[30, 90], [100, 60]]) {
    const heap = heapOf(820, 240)
    for (let i = 0; i < count; i++) {
      heap.drop({ id: `d${i}`, x: 120, y: -370, size: 200 })
      run(heap, apart)
    }
    heap.settle()
    const heights = tenths(heap, 820)
    assert.ok(Math.min(heights[0], heights[9]) > Math.max(...heights) * 0.4, `${count} records: ${heights.map(Math.round)}`)
  }
})

/** Throws a record in a real box, lets it break, and gives how far below the heap it did. The start is the record of now in the middle of the stage. */
function depth(heap: Heap, width: number, id: string, thrown: number) {
  heap.drop({ id, x: width === 174 ? 615 : 920, y: width === 174 ? -305 : -486, size: width === 174 ? 427 : 685, thrown: { x: thrown, y: 0 } })
  const whole = heap.pieces.at(-1)!
  let [x, y] = [0, 0]
  for (let i = 0; i < 300 && heap.pieces.includes(whole); i++) {
    ;[x, y] = [whole.x, whole.y]
    heap.step()
  }
  const r = heap.size / 2
  let deep = -Infinity
  for (let dx = Math.ceil(-r); dx <= r; dx++) if (x + dx >= 0 && x + dx < width) deep = Math.max(deep, y + Math.sqrt(r * r - dx * dx) - heap.ground[20 + Math.round(x + dx)])
  return deep
}

test('a record thrown into a full box comes in over the heap and breaks on its top, and the heap stays level', () => {
  for (const [width, height, count] of [[174, 531, 55], [269, 882, 110]]) {
    const heap = heapOf(width, height)
    heap.lay(songs(count))
    const deep = Array.from({ length: 40 }, (_, i) => {
      const at = depth(heap, width, `t${i}`, i % 2 ? -1500 : 0)
      run(heap, 40)
      return at
    }).sort((a, b) => a - b)
    assert.ok(deep[20] < 30 && deep[39] < 70, `${width}: ${Math.round(deep[20])} and ${Math.round(deep[39])} px below the top`)
    heap.settle()
    const heights = tenths(heap, width)
    assert.ok(Math.min(...heights) > Math.max(...heights) * 0.8, `${width}: ${heights.map(Math.round)}`)
  }
})

test('every throw comes to rest: no piece trembles at a wall for ever', () => {
  // With these numbers a piece once hung between two walls.
  for (const [count, number, throws] of [[20, 4, 2], [40, 4, 3], [40, 8, 4], [10, 10, 3], [10, 13, 5]]) {
    const heap = new Heap({ random: seeded(`q${number}`) })
    heap.resize(174, 531)
    heap.lay(Array.from({ length: count }, (_, i) => ({ id: `${number} ${i}` })))
    for (let i = 0; i < throws; i++) {
      heap.drop({ id: `${number}t${i}`, x: 774, y: -265.5, size: 400, thrown: { x: -1500, y: 0 } })
      for (let steps = 0; steps < 1000 && !heap.resting; steps++) heap.step()
      assert.ok(heap.resting, `throw ${i} of ${number} on ${count} records still moves`)
    }
  }
})

test('deleted records make a heap from wall to wall, also when they go fast: no tower at a wall', () => {
  for (const [[width, height], high, count, apart] of [[FIELDS[1], 115, 60, 60], [FIELDS[2], 310, 30, 30], [FIELDS[2], 310, 30, 48]] as const) {
    const heap = new Heap({ random: seeded('field'), form: 'field' })
    heap.resize(width, height, { high })
    for (let i = 0; i < count; i++) {
      heap.drop({ id: `f${i}`, x: 130, y: -height / 2, size: width / 4 })
      run(heap, apart)
    }
    heap.settle()
    const heights = tenths(heap, width)
    const said = `${count} records, one in ${apart} steps: ${heights.map(Math.round)}`
    assert.ok(Math.min(...heights) > Math.max(...heights) * 0.5, said)
    const line = heap.outline.slice(20, 20 + width)
    const most = (from: number, to: number) => -Math.min(...line.slice(from, to))
    assert.ok(most(0, 15) < most(40, 60) * 2 && most(width - 15, width) < most(width - 60, width - 40) * 2, said)
    const laid = new Heap({ form: 'field' })
    laid.resize(width, height, { high })
    laid.lay(Array.from({ length: count }, (_, i) => ({ id: `f${i}` })))
    const mean = (h: Heap) => tenths(h, width).reduce((a, b) => a + b) / 10
    assert.ok(mean(heap) > mean(laid) * 0.65, `${said}, laid ${Math.round(mean(laid))}`)
  }
})

test('a piece that rolls to its place starts where it was seen', () => {
  const heap = new Heap({ random: seeded('roll'), form: 'field' })
  heap.resize(711, 670, { high: 115 })
  let rolled = 0
  for (let i = 0; i < 240; i++) {
    if (i % 20 === 0) heap.drop({ id: `f${i}`, x: 130, y: -335, size: 180 })
    const before = new Map(heap.pieces.filter((p) => p.state === 'loose').map((p) => [p, p.x]))
    heap.step()
    for (const p of heap.pieces) {
      if (p.state !== 'still' || !before.has(p) || !p.drift) continue
      rolled++
      assert.ok(Math.abs(p.x - p.drift - before.get(p)!) < 30, `it jumps ${Math.round(p.x - p.drift - before.get(p)!)} px`)
    }
  }
  assert.ok(rolled > 20, `${rolled} pieces rolled`)
  heap.settle()
  assert.ok(heap.resting && heap.pieces.every((p) => !p.drift && !p.fall))
})

test('records that are laid one by one lie as wide as all at once', () => {
  for (const [width, height, count] of [[862, 430, 40], [223, 520, 8], [820, 240, 100]]) {
    const heap = heapOf(width, height)
    for (const song of songs(count)) heap.lay([song])
    inside(heap, width, height)
    const heights = tenths(heap, width)
    assert.ok(Math.min(heights[0], heights[9]) > Math.max(...heights) * 0.3, `${count} records: ${heights.map(Math.round)}`)
  }
})

test('records that are laid while others fly or are still loose: none is lost, and the heap comes to rest', () => {
  const heap = heapOf(862, 800, 'field')
  for (let i = 0; i < 9; i++) {
    heap.drop({ id: `d${i}`, x: 120, y: -560, size: 200 })
    run(heap, 25)
  }
  assert.ok(heap.pieces.some((p) => !p.outline) && heap.pieces.some((p) => p.state === 'loose'))
  heap.lay(songs(5))
  heap.settle()
  assert.ok(heap.resting)
  assert.equal(broken(heap).size, 14)
  inside(heap, 862, 800)
})

test('the heap fills a zone that gets higher, as at the end of a deletion', () => {
  const heap = heapOf(820, 184)
  heap.lay(songs(400))
  const sum = (h: Heap) => tenths(h, 820).reduce((a, b) => a + b)
  const low = sum(heap)
  heap.resize(820, 360)
  for (let i = 0; i < 600 && !heap.rise; i++) heap.step()
  assert.ok(heap.rise > 0, 'it comes up slowly')
  heap.settle()
  assert.ok(heap.resting && !heap.rise)
  const fresh = heapOf(820, 360)
  fresh.lay(songs(400))
  assert.ok(sum(heap) > low * 1.5 && sum(heap) > sum(fresh) * 0.9, `${low} to ${sum(heap)} of ${sum(fresh)}`)
  // Nothing below the floor: nothing moves.
  const few = heapOf(820, 184)
  few.lay(songs(8))
  const before = JSON.stringify(few.pieces.map((p) => [p.x, p.y]))
  few.resize(820, 360)
  few.settle()
  assert.equal(JSON.stringify(few.pieces.map((p) => [p.x, p.y])), before)
})

test('when the visible records are taken off a long list, the ones below the floor come up', () => {
  for (const [width, height] of [[190, 290], [277, 620]]) {
    const heap = heapOf(width, height)
    heap.lay(songs(200))
    const full = tenths(heap, width).reduce((a, b) => a + b)
    for (let i = 199; i >= 130; i--) {
      heap.recall(`song ${i}`, undefined, true)
      run(heap, 20)
    }
    heap.settle()
    assert.ok(heap.resting && heap.has('song 0') && !heap.has('song 130'))
    assert.ok(tenths(heap, width).reduce((a, b) => a + b) > full * 0.5, 'the heap is still high')
    inside(heap, width, height)
  }
})

test('a new round starts with an empty heap', () => {
  const heap = heapOf()
  heap.lay(songs(60))
  heap.drop(record('a'))
  run(heap, 5)
  heap.clear()
  assert.ok(!heap.pieces.length && !heap.has('a') && !heap.has('song 0'))
  heap.settle()
  assert.ok(heap.resting)
  heap.lay(songs(3, 'new'))
  assert.equal(broken(heap).size, 3)
})

test('a zone that gets lower keeps the heap, and a wider one lays it again', () => {
  const heap = heapOf()
  heap.lay(songs(20))
  for (let i = 0; i < 3; i++) {
    heap.drop(record(`r${i}`))
    run(heap, 30)
  }
  heap.settle()
  const at = heap.pieces.map((p) => [p.x, p.y])
  heap.resize(WIDTH, HEIGHT - 60)
  heap.settle()
  const moved = heap.pieces.filter((p, i) => Math.hypot(p.x - at[i][0], p.y - at[i][1]) > 5)
  assert.ok(moved.length < 20, `${moved.length} of ${at.length} pieces moved`)
  heap.resize(277, 700)
  assert.ok(heap.resting || (heap.settle(), heap.resting))
  assert.equal(broken(heap).size, 23)
  inside(heap, 277, 700)
  // Much lower: it sinks, and nothing is above the ceiling.
  heap.resize(277, 200)
  heap.settle()
  inside(heap, 277, 200)
  assert.ok(heap.has('song 0') && heap.has('r2'))
})

test('a heap on the red field that gets less room stays wide, and the next record breaks on it', () => {
  for (const [width, height] of FIELDS) {
    for (const [before, after] of [[0.4, 0.2], [0.4, 0.33]]) {
      const heap = heapOf(width, height, 'field')
      heap.resize(width, height, { high: height * before })
      heap.lay(songs(60))
      heap.resize(width, height, { high: height * after })
      const said = `${width}, from ${before} to ${after}`
      assert.ok(heap.level.top <= height * after + 4, said)
      const heights = tenths(heap, width)
      assert.ok(Math.min(...heights) > Math.max(...heights) * 0.4, `${said}: ${heights.map(Math.round)}`)
      heap.drop({ id: 'next', x: 130, y: -height * 0.6, size: width / 4 })
      const whole = heap.pieces.at(-1)!
      let [x, y] = [0, 0]
      while (heap.pieces.includes(whole)) {
        ;[x, y] = [whole.x, whole.y]
        heap.step()
      }
      const r = Math.round(heap.size / 2)
      const top = Math.min(...heap.ground.slice(20 + Math.round(x) - r, 20 + Math.round(x) + r))
      // As far as it falls in one step.
      assert.ok(y + r > top - 35, `${said}: it broke ${Math.round(top - y - r)} px above the heap`)
      heap.settle()
      inside(heap, width, height)
    }
  }
})

test('a closed zone has no heap: the record leaves in another way, and the heap is there when it opens', () => {
  const heap = new Heap()
  heap.resize(0, 0)
  heap.lay(songs(4))
  assert.ok(!heap.drop(record('a')))
  assert.equal(heap.pieces.length, 0)
  heap.resize(WIDTH, HEIGHT)
  assert.equal(broken(heap).size, 4)
})

test('the mouse moves the loose pieces, but never out of the heap', () => {
  const heap = heapOf()
  heap.lay(songs(12))
  for (let i = 0; i < 5; i++) {
    heap.drop(record(`r${i}`))
    run(heap, 10)
  }
  heap.settle()
  const before = new Map(heap.pieces.map((p) => [p, p.x]))
  for (let i = 0; i < 1200; i++) {
    heap.touch(WIDTH / 2 + Math.sin(i / 4) * 120, -60 - (i % 7) * 20)
    heap.step()
    inside(heap, WIDTH, HEIGHT)
  }
  assert.ok(heap.pieces.filter((p) => Math.abs(p.x - before.get(p)!) > 15).length > 10)
  heap.settle()
  assert.ok(heap.resting)
  assert.equal(heap.pieces.length, before.size)
})

/** True when a drawn piece covers this point. */
function covered(pieces: Piece[], x: number, y: number) {
  return pieces.some((p) => {
    if (Math.abs(p.x - x) > 12 || Math.abs(p.y - y) > 12) return false
    const [dx, dy, cos, sin] = [(x - p.x) / p.size, (y - p.y) / p.size, Math.cos(-p.angle), Math.sin(-p.angle)]
    const [px, py] = [dx * cos - dy * sin + p.middle.x, dx * sin + dy * cos + p.middle.y]
    return p.outline!.reduce((hit, a, k) => {
      const b = p.outline![(k + 1) % p.outline!.length]
      return a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x ? !hit : hit
    }, false)
  })
}

test('the pile is dense and as high as in the design, thrown or laid', () => {
  for (const [[width, height], high] of [[BOXES[0], 200], [BOXES[1], 215]] as const) {
    const laid = heapOf(width, height)
    laid.lay(songs(22))
    const thrown = heapOf(width, height)
    for (let i = 0; i < 22; i++) {
      thrown.drop(record(`song ${i}`, { x: width + 600 }))
      run(thrown, 40)
    }
    thrown.settle()
    for (const [name, heap] of [['laid', laid], ['thrown', thrown]] as const) {
      const { top, count, sunk } = heap.level
      assert.ok(Math.abs(top - high) < 35, `${name}: ${Math.round(top)} px, not ${high}`)
      assert.deepEqual([count, sunk], [22, 0])
      const points = seeded('points')
      const inner = tenths(heap, width)
      let hit = 0
      for (let n = 0; n < 600; n++) {
        const x = 5 + points() * (width - 10)
        const y = -points() * (inner[Math.floor((x / width) * 10)] - 14)
        if (covered(heap.pieces, x, y)) hit++
      }
      // The rest is as dark as the vinyl, see `dark` in paint.ts.
      assert.ok(hit / 600 > 0.7, `${name}: pieces cover ${hit / 6} % of the heap`)
    }
  }
})

test('the heap of the red band is low, lies at the right end and gets wider with more songs', () => {
  const widths = [5, 25, 60, 100, 400].map((count) => {
    const heap = heapOf(860, 120, 'band')
    heap.lay(songs(count))
    assert.ok(heap.level.top <= 120 - 16 + 3, `${heap.level.top} high with ${count}`)
    assert.ok(songs(count).every(({ id }) => heap.has(id)), 'the ones below the floor still count')
    const ground = heap.ground.slice(20, 20 + 860)
    assert.ok(ground.slice(780, 850).some((y) => y < -10))
    return 860 - ground.findIndex((y) => y < -4)
  })
  assert.ok(widths[0] < 280 && widths[1] > 400 && widths[1] < 530 && widths[3] > 700, String(widths))
  assert.ok(widths.every((w, i) => !i || w > widths[i - 1] - 20), String(widths))
  // The headline takes some of its room.
  const narrow = heapOf(400, 120, 'band', 860)
  narrow.lay(songs(100))
  inside(narrow, 400, 120)
})

test('the heap of the red field goes from wall to wall and takes less than half of it', () => {
  for (const [width, height] of FIELDS) {
    for (const count of [24, 700]) {
      const heap = heapOf(width, height, 'field')
      heap.lay(songs(count))
      const { top } = heap.level
      assert.ok(top > height * 0.15 && top <= height * 0.45 + 4, `${top} of ${height}`)
      assert.ok(heap.pieces.length <= 8000, `${heap.pieces.length} pieces`)
      const heights = tenths(heap, width)
      assert.ok(Math.min(heights[0], heights[9]) > Math.max(...heights) * 0.3, String(heights.map(Math.round)))
    }
    // The words above it need more room.
    const low = new Heap({ form: 'field' })
    low.resize(width, height, { high: 90 })
    low.lay(songs(24))
    assert.ok(low.level.top <= 94)
  }
})

test('the line stands 5 px above the highest piece, exactly at the count', () => {
  for (const [width, height] of BOXES) {
    for (const count of [1, 7, 22, 60, 200, 700]) {
      const heap = heapOf(width, height)
      heap.lay(songs(count))
      heap.settle()
      const { level } = heap
      assert.equal(level.count, count)
      const top = Math.max(...heap.pieces.flatMap((p) => p.outline!.map((o) => -p.y - ((o.x - p.middle.x) * Math.sin(p.angle) + (o.y - p.middle.y) * Math.cos(p.angle)) * p.size)))
      assert.ok(Math.abs(level.top - top) < 0.01, `${level.top}, and the highest piece is at ${top}`)
      const scale = measured(height, level)
      assert.ok(Math.abs(scale.line! - 5 - top) < 0.01)
      assert.ok(Math.abs(count * scale.step - scale.sunk - scale.line!) < 1e-6, 'the mark of the count is the line')
    }
  }
})

test('the scale: one mark for each song, and always a number that does not touch another one', () => {
  // The numbers of the pictures: 22 songs, 203 px high in a box of 659 px.
  const scale = scaleOf(659, measured(659, { count: 22, top: 203, sunk: 0 }))
  assert.deepEqual(scale.numbers.map((m) => m.n), [30, 40, 50, 60])
  assert.ok(!scale.plates)
  assert.deepEqual(scale.marks.slice(0, 10).map((m) => m.long), [6, 6, 6, 6, 10, 6, 6, 6, 6, 15])
  // An empty box has its marks and no line.
  const empty = measured(659, { count: 0, top: 0, sunk: 0 })
  assert.ok(empty.line === null && scaleOf(659, empty).numbers.length > 3)
  for (const height of [260, 531, 882]) {
    for (let count = 1; count < 1500; count = Math.ceil(count * 1.17)) {
      const top = Math.min(height * 0.88, count * 9.3)
      const level = { count, top, sunk: count * 9.3 - top }
      const { marks, numbers, plates } = scaleOf(height, measured(height, level))
      const ys = numbers.map((m) => m.y)
      assert.ok(numbers.length, `no number at ${count} in ${height}`)
      assert.ok(ys.every((y, i) => !i || ys[i - 1] - y >= 51.9) && ys.every((y) => y > 8 && y < height - 8))
      // Above the line, or all below it on plates. Never on the line.
      assert.ok(numbers.every((m) => plates === m.n < count && Math.abs(height - top - 5 - m.y) > 15))
      assert.ok(marks.every((m) => m.y <= height && m.y >= 6) && marks.length < height / 4 + 1)
    }
  }
})

test('kept records touch and never cover each other, and a new one moves none of them', () => {
  for (const [width, height] of [[174, 531], [210, 659], [269, 882], [1000, 400]]) {
    let old = keptPile(width, height, 0)
    for (let count = 1; count <= 180; count++) {
      const pile = keptPile(width, height, count)
      assert.equal(pile.spots.length, count)
      assert.ok(pile.size >= 26 && pile.size <= width * 0.39)
      const { spots, size } = pile
      const own = spots[count - 1]
      assert.ok(spots.every((s) => s.left >= 1 && s.left + size <= width - 1 && s.bottom + size <= height - 33), `${count} in ${width}`)
      for (const s of spots.slice(0, -1)) assert.ok(Math.hypot(s.left - own.left, s.bottom - own.bottom) > size - 0.1, `${count} covers another one`)
      // It lies on the floor, on one and a wall, or between two others.
      const below = spots.filter((s) => s !== own && Math.hypot(s.left - own.left, s.bottom - own.bottom) < size + 0.1)
      const left = own.left < 2.2 || below.some((s) => s.left <= own.left)
      const right = own.left + size > width - 2.2 || below.some((s) => s.left >= own.left)
      assert.ok(own.bottom + pile.sunk < 1.1 || (below.length && left && right), `${count} hangs in the air`)
      if (pile.size === old.size && !pile.sunk) assert.deepEqual(spots.slice(0, -1), old.spots)
      old = pile
    }
  }
  // They get smaller only at some counts.
  const sizes = Array.from({ length: 400 }, (_, i) => keptSize(210, 659, i + 1))
  assert.deepEqual(sizes.flatMap((s, i) => (i && s !== sizes[i - 1] ? [i] : [])), [15, 25, 40, 60, 100])
  // The sizes of the pictures: 12 records in a window of 1512 x 900, and thousands.
  assert.ok(Math.abs(keptSize(210, 659, 12) - 75.4) < 1)
  const many = keptPile(210, 659, 3000)
  assert.ok(many.sunk > 5000 && Math.max(...many.spots.map((s) => s.bottom)) < 659)
})

test('a record that sank below the band comes up inside the heap, not in the empty part beside it', () => {
  const [width, count] = [720, 30]
  const heap = heapOf(width, 100, 'band')
  heap.lay(songs(count))
  const sunk = songs(count).find(({ id }) => heap.has(id) && !heap.pieces.some((p) => p.drop.id === id))
  assert.ok(sunk, 'with so many songs in a low band some are below the floor')
  assert.ok(heap.recall(sunk.id, undefined, true))
  const mine = heap.pieces.filter((p) => p.drop.id === sunk.id)
  const left = width * (1 - (count / 100) ** 0.4)
  assert.ok(mine.length && mine.every((p) => p.x >= left - 1 && p.x <= width))
})
