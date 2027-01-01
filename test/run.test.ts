import assert from 'node:assert/strict'
import { test } from 'node:test'
import { songs } from '../web/measure.ts'
import { countNow, fieldRoom, shared, songMarks, staysFor, type SongState } from '../web/RunMeasure.ts'

test('a count has its word and its comma', () => {
  assert.deepEqual([songs(0), songs(1), songs(12345)], ['0 songs', '1 song', '12,345 songs'])
})

test('the words of a deletion stay until its last record has come to rest', () => {
  const end = 1_000_000
  assert.ok(staysFor(end, end) > 1000)
  assert.equal(staysFor(end - 700, end), staysFor(end, end) - 700, 'it fell before the last answer')
  assert.equal(staysFor(end - 60_000, end), 0)
  assert.equal(staysFor(0, end), 0, 'the page opened after the end')
})

test('the words and the heap share the red field', () => {
  // The field of the page at 1280 x 760, with words that need 440 px.
  const room = fieldRoom(648, 440)
  assert.equal(room.high, 178)
  assert.equal(room.tight, false)
  assert.equal(room.tall(150), 648 - 150 - 34)
  assert.ok(room.tall(room.high) >= 436, 'a full heap still stays below the words')
  assert.equal(fieldRoom(1000, 300).high, 450, 'never more than 45 %')
  assert.equal(fieldRoom(648, 560).tight, true)
  assert.deepEqual([fieldRoom(400, 500).high, fieldRoom(400, 500).tall(0)], [0, 500], 'the words are never cut')
})

test('the rows in view share the room that is left', () => {
  assert.equal(shared([58, 58, 58], 30, 16), 68)
  assert.equal(shared([58, 78, 58], 30, 16), 73, 'a high row does not grow')
  assert.equal(shared([58, 58], 200, 16), 74, 'not more than 16 px')
  assert.equal(shared([58], 0, 16), 58)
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
