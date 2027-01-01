import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checked, time } from '../web/HomeMeasure.ts'
import { libraryMarks, songs } from '../web/measure.ts'

test('checked is what was kept, marked or heard before, and nothing else', () => {
  assert.equal(checked({ kept: 286, marked: 23, left: { new: 212, trusted: 311, reviewed: 25, duplicate: 4 } }), 334)
  // A group with no songs has no key.
  assert.equal(checked({ kept: 0, marked: 0, left: {} }), 0)
})

test('one checked song in a large library shows one black mark, and a full library only black ones', () => {
  assert.equal(libraryMarks(checked({ kept: 1, marked: 0, left: { new: 12_344 } }), 12_345, 300).done, 1)
  const all = libraryMarks(checked({ kept: 3, marked: 1, left: {} }), 4, 300)
  assert.deepEqual([all.count, all.done], [4, 4])
})

test('the time that is left is a round estimate', () => {
  assert.deepEqual([0, 20, 60, 4800, 5400, 36_000].map(time), ['Less than 1 min', 'Less than 1 min', 'About 1 min', 'About 80 min', 'About 2 h', 'About 10 h'])
  assert.deepEqual([0, 1, 1105].map(songs), ['0 songs', '1 song', '1,105 songs'])
})
