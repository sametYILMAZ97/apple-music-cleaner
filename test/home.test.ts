import assert from 'node:assert/strict'
import { test } from 'node:test'
import { squares, time } from '../web/HomeSquares.ts'
import { songs } from '../web/measure.ts'

const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0)

test('the library map has one square for each song and the biggest squares that fit', () => {
  const counts = [286, 25, 1105, 334]
  const small = squares(counts, 411, 79)
  assert.deepEqual([small.per, small.pitch, small.parts], [1, 4, counts])
  const big = squares(counts, 588, 148)
  assert.deepEqual([big.per, big.pitch], [1, 7])
  assert.ok(big.rows * big.pitch <= 148)
})

test('a big library gets one square for more songs, and no group disappears', () => {
  const map = squares([1, 3, 12_345, 400], 411, 79)
  assert.ok(map.per > 1)
  assert.ok(map.parts.every((n) => n >= 1))
  assert.ok(map.rows * map.pitch <= 79)
  assert.ok(map.cols * map.rows >= sum(map.parts))
  assert.ok(Math.abs(sum(map.parts) * map.per - 12_749) <= map.per * 4)
})

test('the map of an empty or a tiny library', () => {
  assert.equal(squares([0, 0, 0, 0], 411, 79).rows, 0)
  const one = squares([0, 0, 1, 0], 411, 79)
  assert.deepEqual([one.per, one.pitch, one.rows, one.parts], [1, 8, 1, [0, 0, 1, 0]])
  // Not laid out yet.
  assert.ok(squares([5, 0, 0, 0], 0, 0).cols >= 1)
})

test('the time that is left is a round estimate', () => {
  assert.deepEqual([0, 20, 60, 4800, 5400, 36_000].map(time), ['Less than 1 min', 'Less than 1 min', 'About 1 min', 'About 80 min', 'About 2 h', 'About 10 h'])
  assert.deepEqual([0, 1, 1105].map(songs), ['0 songs', '1 song', '1,105 songs'])
})
