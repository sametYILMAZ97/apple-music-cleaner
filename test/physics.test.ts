import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Heap, IN_BOX, PIECES, type Drop } from '../web/physics.ts'

const WIDTH = 1440
const HEIGHT = 900
const GAP = 480
const record = (id: string, more: Partial<Drop> = {}): Drop => ({ id, kind: 'breaks', x: WIDTH / 2, y: 300, size: 400, turn: 30, thrown: { x: 0, y: 0 }, ...more })
const run = (heap: Heap, steps: number) => {
  for (let i = 0; i < steps; i++) heap.step()
}

test('a thrown record breaks on the left and stays there, slow or fast, in every window', () => {
  for (const [width, height] of [[800, 600], [1180, 820], [1440, 900], [2560, 1300]]) {
    const heap = new Heap(GAP)
    heap.resize(width, height)
    for (let i = 0; i < 5; i++) {
      heap.drop(record(`r${i}`, { x: width / 2 - i * 30, y: height * 0.35, thrown: { x: -i * 900, y: (i - 2) * 500 } }))
      run(heap, 20)
    }
    heap.settle()
    assert.ok(heap.resting, 'the heap comes to rest, so the page stops drawing')
    const records = new Set(heap.pieces.map((p) => p.drop.id))
    assert.equal(heap.pieces.length, records.size * PIECES, 'all are broken and no piece is lost')
    assert.ok(records.has('r4') && records.size >= 4)
    for (const { body } of heap.pieces) assert.ok(body.position.x > 0 && body.position.x < (width - GAP) / 2 && body.position.y < height)
  }
})

test('undo brings all pieces back to the card and then removes them', () => {
  const heap = new Heap(GAP)
  heap.resize(WIDTH, HEIGHT)
  heap.drop(record('a', { home: { x: 700, y: 310 } }))
  heap.drop(record('b'))
  heap.settle()
  heap.recall('a')
  run(heap, 24)
  const back = heap.pieces.filter((p) => p.drop.id === 'a')
  assert.equal(back.length, PIECES)
  for (const p of back) {
    assert.ok(Math.hypot(p.body.position.x - 700 - p.middle.x * 400, p.body.position.y - 310 - p.middle.y * 400) < 1)
    assert.ok(Math.abs(Math.sin(p.body.angle)) < 0.01)
  }
  run(heap, 1)
  assert.deepEqual(new Set(heap.pieces.map((p) => p.drop.id)), new Set(['b']))
})

test('an old record makes room, and on a phone nothing stays', () => {
  const heap = new Heap(GAP)
  heap.resize(WIDTH, HEIGHT)
  for (let i = 0; i < 60; i++) {
    heap.drop(record(`k${i}`))
    run(heap, 5)
  }
  heap.settle()
  assert.ok(heap.pieces.length <= IN_BOX * PIECES)
  assert.ok(heap.pieces.some((p) => p.drop.id === 'k59') && !heap.pieces.some((p) => p.drop.id === 'k0'))

  const phone = new Heap(GAP)
  phone.resize(375, 700)
  assert.equal(phone.piles, false)
  phone.drop(record('a', { x: 187 }))
  run(phone, 30)
  assert.equal(phone.pieces.length, PIECES, 'it breaks at the edge')
  phone.settle()
  assert.equal(phone.pieces.length, 0)
})

test('a deleted record breaks when it lands, and a smaller window keeps the heap', () => {
  const heap = new Heap(0, 50)
  heap.resize(400, 800)
  for (let i = 0; i < IN_BOX; i++) heap.drop(record(`d${i}`, { thrown: undefined, x: 30 + ((i * 83) % 340), y: -60, size: 50, wait: i * 3 }))
  heap.settle()
  assert.equal(heap.pieces.length, IN_BOX * PIECES)
  heap.resize(400, 500)
  heap.settle()
  assert.equal(heap.pieces.length, IN_BOX * PIECES)
  assert.ok(heap.pieces.every((p) => p.body.bounds.max.y < 510))
})

test('the mouse moves the pieces, but never out of the heap', () => {
  const heap = new Heap(GAP)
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
