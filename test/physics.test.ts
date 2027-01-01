import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DRAWN, firstDrawn, keptSpots, rowSpots } from '../web/kept.ts'
import { fracture, Heap, MOST, PIECES, RETURN, seeded, type Drop, type Piece } from '../web/physics.ts'

/** The red zone of the swipe page in a window of 1512 x 900, and of the result page. Then a small and a big window. */
const ZONES = [[223, 520], [862, 430], [190, 290], [277, 740]]
const [WIDTH, HEIGHT] = ZONES[0]
/** A record that leaves the hand in the song zone. 0 is the left wall and the floor. */
const record = (id: string, more: Partial<Drop> = {}): Drop => ({ id, x: WIDTH + 700, y: -430, size: 576, turn: 30, thrown: { x: 0, y: 0 }, ...more })
const songs = (count: number, name = 'song') => Array.from({ length: count }, (_, i) => ({ id: `${name} ${i}` }))
const run = (heap: Heap, steps: number) => {
  for (let i = 0; i < steps; i++) heap.step()
}
/** A heap that does the same in every run of the tests. */
function heapOf(width = WIDTH, height = HEIGHT, options = {}) {
  const heap = new Heap({ random: seeded('heap'), ...options })
  heap.resize(width, height)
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
    assert.ok(pieces.length >= PIECES[0] && pieces.length <= PIECES[1], `${id} has ${pieces.length} pieces`)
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
  const counts = new Set(Array.from({ length: 40 }, (_, i) => fracture(seeded(`song ${i}`)).shapes.length))
  assert.ok(counts.size > 4, 'the number of pieces changes too')
  // A small record in a list keeps its cracks.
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

test('a record is whole until it hits something, and then as small as its pieces', () => {
  for (const [width, height] of ZONES) {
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
    const heap = heapOf(862, 430)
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
    inside(heap, 862, 430)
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
    assert.ok(back.length >= PIECES[0], `${back.length} pieces of ${id}`)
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
  for (const [width, height] of ZONES.slice(1, 3)) {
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
    // There is always room for a whole record between the heap and the ceiling.
    const room = Math.min(heap.size + 12, height / 2)
    assert.ok(peak(heap) <= height - room + 2, `${Math.round(peak(heap))} high in a zone of ${height}`)
    assert.ok(heap.pieces.filter((p) => p.state === 'still').length > 300, 'the old pieces stay visible')
  }
})

test('never too many loose pieces, however the records break and however fast they come', () => {
  // Every record breaks into the fewest pieces, or into the most.
  for (const number of [0, 0.999999]) {
    for (const apart of [3, 8]) {
      const heap = heapOf(WIDTH, HEIGHT, { breaks: () => () => number })
      for (let i = 0; i < 40; i++) {
        heap.drop(record(`m${i}`))
        for (let step = 0; step < apart; step++) {
          heap.step()
          assert.ok(heap.pieces.filter((p) => p.body).length <= MOST)
        }
      }
      heap.settle()
      assert.ok(heap.resting && heap.has('m0') && heap.has('m39'))
      inside(heap, WIDTH, HEIGHT)
    }
  }
})

test('the heap of a page lies there at once, and always the same', () => {
  for (const [width, height] of ZONES) {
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
  const heap = heapOf(862, 430)
  for (let i = 0; i < 9; i++) {
    heap.drop({ id: `d${i}`, x: 120, y: -560, size: 200 })
    run(heap, 12)
  }
  assert.ok(heap.pieces.some((p) => !p.outline) && heap.pieces.some((p) => p.state === 'loose'))
  heap.lay(songs(5))
  heap.settle()
  assert.ok(heap.resting)
  assert.equal(broken(heap).size, 14)
  inside(heap, 862, 430)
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
  assert.ok(moved.length < 20, `${moved.length} pieces moved`)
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

test('kept records lie in columns, never outside, and a part of every label shows', () => {
  for (const [width, height] of [[166, 440], [199, 580], [253, 770]]) {
    for (let count = 1; count <= DRAWN; count++) {
      const spots = keptSpots(width, height, count)
      assert.equal(spots.length, count)
      for (const { left, bottom, size } of spots) assert.ok(left >= 0 && left + size <= width + 0.01 && bottom >= 0 && bottom + size <= height + 0.01)
      // The first records do not move when another one comes.
      if (count > 1 && count <= 15) assert.deepEqual(spots.slice(0, -1), keptSpots(width, height, count - 1))
    }
  }
  const columns = (count: number) => new Set(keptSpots(199, 580, count).map((s) => s.left)).size
  assert.deepEqual([columns(12), columns(38)], [2, 4])
})

test('with more kept records than are drawn, no record moves to another column', () => {
  const left = (count: number) => new Map(keptSpots(199, 580, count - firstDrawn(count)).map((s, i) => [firstDrawn(count) + i, s.left]))
  for (let count = DRAWN; count < 140; count++) {
    const next = left(count + 1)
    assert.ok(next.size <= DRAWN && next.has(count), 'the newest one is drawn')
    for (const [record, x] of left(count)) if (next.has(record)) assert.ok(Math.abs(next.get(record)! - x) < 1, `record ${record} of ${count}`)
  }
})

test('the whole records of a test stand in rows that fit', () => {
  for (const count of [1, 22, 60, 200]) {
    const spots = rowSpots(796, 450, count)
    assert.equal(spots.length, count)
    for (const { left, bottom, size } of spots) assert.ok(size >= 24 && left >= 0 && left + size <= 796 && bottom + size <= 450)
  }
})
