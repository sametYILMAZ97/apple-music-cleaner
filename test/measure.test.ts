import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Mark } from '../server/app.ts'
import { clock, countMarks, roundPlaces, timeMarks } from '../web/measure.ts'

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

test('a big round shows one place for more songs, and never loses the song of now', () => {
  const { places, per } = roundPlaces(marksOf(12, 28, 500), 450)
  assert.deepEqual([per, places.length], [5, 100])
  assert.deepEqual(places.slice(0, 10), ['keep', 'keep', 'remove', 'remove', 'remove', 'remove', 'remove', 'remove', 'now', 'come'])
})

test('the marks of a big round have the same shares as its songs', () => {
  // Mixed, as in a real round: 12 of 34 kept, and 105 of 300.
  for (const [kept, done, total, width] of [[12, 34, 100, 309], [12, 34, 100, 338], [105, 300, 2000, 900]]) {
    const marks: Mark[] = Array.from({ length: total }, (_, i) => (i >= done ? null : Math.floor(((i + 1) * kept) / done) > Math.floor((i * kept) / done) ? 'keep' : 'remove'))
    const { places, per } = roundPlaces(marks, width)
    const count = (kind: string) => places.filter((p) => p === kind).length
    assert.ok(per > 1 && width / places.length >= 4)
    assert.ok(Math.abs(count('keep') - kept / per) <= 1, `${count('keep')} blue marks of ${per} for ${kept} kept songs`)
    assert.ok(Math.abs(count('remove') - (done - kept) / per) <= 1, `${count('remove')} red marks of ${per} for ${done - kept} removed songs`)
  }
})

test('a count ruler has one mark for each record at a fixed step, with numbers that have room', () => {
  const marks = countMarks(47, 600)
  assert.equal(marks.length, 47)
  assert.equal(marks[1].y - marks[0].y, 5)
  assert.deepEqual(marks.filter((m) => m.number).map((m) => m.n), [10, 20, 30, 40])
  assert.deepEqual(countMarks(0, 600), [])
})

test('a count ruler with many records stays in its room', () => {
  for (const count of [150, 300, 900, 2000]) {
    const marks = countMarks(count, 500)
    assert.ok(marks.at(-1)!.y <= 500, `${count} records end at ${marks.at(-1)!.y} px`)
    const numbers = marks.filter((m) => m.number)
    for (let i = 1; i < numbers.length; i++) assert.ok(numbers[i].y - numbers[i - 1].y >= 28)
  }
})

test('the time scale takes the step of the table', () => {
  const numbers = (seconds: number, width: number) => timeMarks(seconds, width).flatMap((m) => m.text ?? [])
  assert.deepEqual(numbers(217, 966), ['0:00', '0:30', '1:00', '1:30', '2:00', '2:30', '3:00', '3:37'])
  assert.deepEqual(numbers(30, 966), ['0:00', '0:05', '0:10', '0:15', '0:20', '0:25', '0:30'])
  assert.equal(numbers(750, 808)[1], '1:00')
  assert.deepEqual(numbers(4320, 808).slice(-3), ['1:00:00', '1:05:00', '1:12:00'], 'the number next to the end gives way')
  assert.deepEqual([timeMarks(0, 900), timeMarks(200, 0)], [[], []])
})

test('no two numbers of a time scale touch', () => {
  for (const width of [340, 600, 808, 1230])
    for (let seconds = 5; seconds < 15000; seconds += 97) {
      const at = timeMarks(seconds, width).filter((m) => m.text).map((m) => (m.at / seconds) * width)
      for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 40, `${seconds} s at ${width} px: ${at[i] - at[i - 1]} px`)
    }
})
