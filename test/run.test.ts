import assert from 'node:assert/strict'
import { test } from 'node:test'
import { songs } from '../web/measure.ts'
import { countNow, libraryScale, songMarks, type SongState } from '../web/RunMeasure.ts'

test('a count has its word and its comma', () => {
  assert.deepEqual([songs(0), songs(1), songs(12345)], ['0 songs', '1 song', '12,345 songs'])
})

test('the library scale has one tall mark for each song the library lost', () => {
  const s = libraryScale(1750, 1726, 672)!
  const lost = s.marks.filter((m) => m.kind === 'lost')
  assert.equal(lost.length, 24)
  assert.equal(lost[0].at, 1750)
  assert.equal(lost[23].at, 1727)
  assert.equal(s.band, null)
  assert.ok(s.before < s.after, 'it counts down from left to right')
  assert.deepEqual(s.numbers.map((n) => n.at), [1740, 1735])
})

test('the library scale stays readable for every loss and width', () => {
  for (const before of [3, 40, 1750, 12345])
    for (const lost of [1, 2, 7, 30, 200, 1234, 12345].filter((n) => n <= before))
      for (const width of [300, 500, 672, 1000]) {
        const s = libraryScale(before, before - lost, width)!
        const name = `${before} - ${lost} at ${width}`
        assert.ok(s.marks.length < 600, `${name}: ${s.marks.length} marks`)
        assert.ok(s.marks.every((m) => m.at >= 0 && m.x >= -0.01 && m.x <= width + 0.01), name)
        assert.ok(s.after - s.before > 90 || lost < 2, `${name}: the two counts are too close`)
        s.numbers.forEach((n, i) => i && assert.ok(n.x - s.numbers[i - 1].x >= 47, `${name}: numbers too close`))
        if (!s.band) assert.equal(s.marks.filter((m) => m.kind === 'lost').length, lost, name)
      }
})

test('there is no library scale when nothing was lost', () => {
  assert.equal(libraryScale(1750, 1750, 600), null)
  assert.equal(libraryScale(1750, 1751, 600), null)
})

test('a mark stands for more songs only when there is no room', () => {
  const states = Array.from({ length: 300 }, (_, i): SongState => (i < 151 ? 'deleted' : i === 151 ? 'now' : 'left'))
  assert.equal(songMarks(states.slice(0, 25), 672).per, 1)
  const { marks, per } = songMarks(states, 672)
  assert.equal(per, 5)
  assert.equal(marks.length, 60)
  assert.equal(marks.filter((m) => m === 'now').length, 1)
})

test('an old count of the library is not shown as the count of now', () => {
  const run = { countBefore: 100, countAfter: 75 }
  assert.equal(countNow({ ...run, status: 'stopped' }, 25), 75)
  assert.equal(countNow({ ...run, status: 'stopped' }, 31), null, 'six more songs went after the last count')
  assert.equal(countNow({ ...run, status: 'done' }, 26), 75, 'iCloud brought one back, and this count is new')
  assert.equal(countNow({ status: 'stopped', countBefore: 100, countAfter: null }, 3), null)
})
