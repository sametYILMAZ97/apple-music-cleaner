import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Mark } from '../server/app.ts'
import { bind, clock, levelPlaces, libraryMarks, roundPlaces } from '../web/measure.ts'

/** A round: the kept songs, then the removed ones, then the rest. */
const marksOf = (kept: number, removed: number, total: number): Mark[] => Array.from({ length: total }, (_, i) => (i < kept ? 'keep' : i < kept + removed ? 'remove' : null))

test('a time reads m:ss, and h:mm:ss from one hour', () => {
  assert.deepEqual([0, 9, 59.6, 217, 3599, 3600, 4320].map(clock), ['0:00', '0:09', '1:00', '3:37', '59:59', '1:00:00', '1:12:00'])
})

test('the ruler of a round keeps the order of the decisions, and a song for later moves to the end', () => {
  const { places, per } = roundPlaces(['keep', null, 'remove', null, 'keep'], 200)
  assert.deepEqual([places, per], [['keep', 'remove', 'keep', 'now', 'come'], 1])
  assert.deepEqual(roundPlaces(marksOf(1, 1, 2), 200).places, ['keep', 'remove'], 'a finished round has no song of now')
  assert.deepEqual(roundPlaces([], 200).places, [])
})

test('a big round shows one place for 10 songs with what most of them got, and never loses the song of now', () => {
  const { places, per } = roundPlaces(marksOf(12, 28, 500), 450)
  assert.deepEqual([per, places.length], [10, 50])
  assert.deepEqual(places.slice(0, 6), ['keep', 'remove', 'remove', 'remove', 'now', 'come'])
  assert.equal(roundPlaces(marksOf(12, 28, 100), 399).per, 10)
  assert.equal(roundPlaces(marksOf(12, 28, 100), 220, 1.8).per, 1, 'the narrow ruler of the start page has thinner marks')
  assert.equal(roundPlaces(marksOf(0, 0, 12345), 800).per, 100)
  assert.deepEqual(roundPlaces(['remove', 'keep', 'keep', 'remove', ...Array(9).fill('keep')], 8).places, ['keep', 'keep'])
})

test('the ruler of the library shows the real share, and one mark for one song', () => {
  assert.deepEqual(libraryMarks(334, 1750, 300), { count: 50, done: 10 })
  assert.deepEqual(libraryMarks(1, 1750, 300), { count: 50, done: 1 })
  assert.deepEqual(libraryMarks(0, 1750, 300), { count: 50, done: 0 })
  assert.deepEqual(libraryMarks(1749, 1750, 300), { count: 50, done: 49 }, 'one song is left, so not all marks are black')
  assert.deepEqual(libraryMarks(1750, 1750, 300), { count: 50, done: 50 })
  assert.deepEqual(libraryMarks(5, 10, 6), { count: 1, done: 0 })
  assert.deepEqual(libraryMarks(3, 7, 300), { count: 7, done: 3 }, 'never more marks than songs')
  assert.deepEqual(libraryMarks(5, 0, 300), { count: 0, done: 0 })
})

test('a level bar fills its last place only in part', () => {
  const places = levelPlaces(480, 1750)
  assert.deepEqual([places.length, places.filter((p) => p === 1).length], [20, 5])
  assert.ok(Math.abs(places[5] - 0.486) < 0.001)
  assert.ok([...levelPlaces(0, 1750), ...levelPlaces(3, 0)].every((p) => p === 0))
})

test('a short word stays with the next word', () => {
  assert.equal(bind('Half a sun'), 'Half a\u00a0sun')
  assert.equal(bind('Night bus to nowhere'), 'Night bus to\u00a0nowhere')
})
