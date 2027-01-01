import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card, SessionView } from '../server/app.ts'
import { columnRecord, recordSize, roomAt } from '../web/SwipeMeasure.ts'
import { advance, canGo, landed, likedLabel, longFault, markedLine, otherArtist, readout } from '../web/SwipeState.ts'

const song = (id: string) => ({ id, title: `Title ${id}`, artist: 'A', album: '', durationSec: 217, year: 0, genre: '', starred: true, cloudStatus: 'subscription' })
const card = (id: string, related: string[] = []): Card => ({ ...song(id), group: 'check', likedOn: null, clip: null, related: related.map((r) => ({ ...song(r), durationSec: 242, clip: null })) })
const start = (...ids: string[]): SessionView => ({
  total: ids.length, done: 0, removed: 0, marks: ids.map(() => null), removedIds: [], removedDiscs: [], keptDiscs: [], marked: 2, last: null, queue: ids.map((id) => card(id)), more: 0,
})

test('the page is ahead of the server: counts, marks and records after each throw', () => {
  const later = advance(start('a', 'b', 'c'), 'later')
  assert.deepEqual([later.queue.map((c) => c.id), later.done, later.marks], [['b', 'c', 'a'], 0, [null, null, null]])
  const s = advance(advance(later, 'remove'), 'keep')
  assert.deepEqual([s.done, s.removed, s.marked, s.marks], [2, 1, 3, ['remove', 'keep', null]])
  assert.deepEqual([s.removedIds, s.removedDiscs.map((d) => d.id), s.keptDiscs.map((d) => d.id), s.last], [['b'], ['b'], ['c'], { songId: 'c', decision: 'keep' }])
})

test('a count changes when its record lands, and no mark of the ruler moves', () => {
  const s = ['keep', 'remove', 'keep'].reduce((s, d) => advance(s, d as 'keep'), start('a', 'b', 'c', 'd'))
  assert.deepEqual(landed(s, new Set()), { marks: ['keep', 'remove', 'keep', null], removed: 1, kept: 2, marked: 3 })
  // c is already there, but b before it still flies.
  assert.deepEqual(landed(s, new Set(['b'])), { marks: ['keep', null, null, null], removed: 0, kept: 2, marked: 2 })
  // An undone song may still be in the list of the air.
  assert.deepEqual(landed(s, new Set(['d'])).marks, s.marks)
})

test('the time shows only what is known about the sound', () => {
  const now = { songId: 'a', source: null, note: '', full: false, failed: false, placed: false } as const
  const a = card('a', ['b'])
  assert.deepEqual(readout(now, a), { seconds: 217, note: '', from: '', start: null })
  assert.deepEqual(readout({ ...now, source: 'preview', note: 'Press Space or click the record to play' }, a).from, '')
  assert.deepEqual(readout({ ...now, source: 'preview', note: 'Preview', placed: true }, a, 29.98), { seconds: 29.98, note: 'Preview', from: 'A preview is 30 s of the song', start: null })

  const music = readout({ ...now, source: 'music', note: 'Starting in Music…' }, a)
  assert.deepEqual([music.seconds, music.from, Math.round(music.start!)], [217, 'Music starts at one third of the song: 1:12', 72])
  assert.equal(Math.round(readout({ ...now, failed: true, note: 'No sound: …' }, a).start!), 72)
  assert.deepEqual([readout({ ...now, source: 'music', full: true }, a).from, readout({ ...now, source: 'music', full: true }, a).start], ['The full song, from the start', 0])

  // Another version plays: its name, and its own length.
  const other = readout({ ...now, songId: 'b', source: 'music', note: 'Playing in Music on this Mac' }, a)
  assert.deepEqual([other.seconds, other.note, Math.round(other.start!)], [242, 'Other version: Title b · Playing in Music on this Mac', 80])
})

test('the small texts of the page', () => {
  assert.deepEqual([markedLine(0, 0), markedLine(3, 3), markedLine(1234, 3)], ['Throw a record to the left to mark its song.', 'Marked, not deleted yet.', 'Marked, not deleted yet.'])
  // Some of this round were deleted for real, or taken off the list.
  assert.deepEqual([markedLine(0, 16), markedLine(1, 17)], ['No songs are marked now.', '1 marked in all. Not deleted yet.'])
  const label = (group: string, likedOn: Card['likedOn']) => likedLabel({ group, likedOn })
  assert.deepEqual(
    [label('new', null), label('other', null), label('check', ['spotify']), label('check', ['youtube']), label('trusted', ['spotify', 'youtube']), label('check', [])],
    ['New in your library', '', 'Liked on Spotify only', 'Liked on YouTube only', 'Liked on Spotify and YouTube', 'Not liked on Spotify or YouTube'],
  )
})

test('a long error of the sound goes into a notice, and a long title of another version can go', () => {
  const now = { songId: 'b', source: null, note: '', full: false, failed: false, placed: false } as const
  const fault = 'No sound: Music did not answer in time. Check if it shows a dialog.'
  assert.equal(longFault({ failed: true, note: 'No sound: Music did not answer.' }), '')
  assert.equal(longFault({ failed: false, note: fault }), '')
  assert.equal(longFault({ failed: true, note: fault }), fault)
  assert.deepEqual([readout({ ...now, songId: 'a', failed: true, note: fault }, card('a')).note, readout({ ...now, songId: 'a', failed: true, note: fault }, card('a')).from], ['No sound', ''])
  // A pause that failed: the song is still in Music, so "No sound" would be false.
  assert.equal(readout({ ...now, songId: 'a', source: 'music', failed: true, note: fault }, card('a')).note, 'Music did not answer')
  assert.equal(readout({ ...now, note: 'Preview' }, card('a', ['b']), undefined, true).note, 'Other version · Preview')
})

test('only a note that the time repeats may go from the display', () => {
  const go = (note: string, failed = false, placed = true) => canGo({ note, failed, placed })
  assert.deepEqual([go('Playing in Music on this Mac'), go('Preview')], [true, true])
  assert.deepEqual([go('Preview may be another version'), go('Music is closed.', true), go('Press Space or click the record to play', false, false)], [false, false, false])
})

test('another version says its artist only when it is another one', () => {
  const by = (artist: string) => otherArtist({ artist: 'The Lantern Hours' }, { artist })
  assert.deepEqual([by('Copper Lungs'), by('The Lantern Hours'), by('The Lantern Hours & Odd Museum')], ['Copper Lungs', '', ''])
})

test('the record has the size of the design, and the free room of a corner ends before the ring', () => {
  // The stages of windows of 1280 x 760, 1440 x 820, 1512 x 900, 1890 x 1130 and 1024 x 760.
  assert.deepEqual([[839, 602, 12], [949, 654, 12], [998, 734, 12.1], [1258, 964, 15], [666, 602, 12]].map(([w, h, tick]) => recordSize(w, h, tick)), [427, 517, 543, 685, 339])
  // A wide and low stage: the numbers above and below the record stay on it.
  const low = recordSize(1258, 602, 15)
  assert.ok(low / 2 + 46 * 1.25 + 8 < 301)
  const stage = { width: 839, height: 602, inset: 20, clear: 300 }
  // At the edge there is more room than in the middle of the height, and never more than half of the stage.
  assert.ok(roomAt(stage, 0) > roomAt(stage, 100) && roomAt(stage, 100) > roomAt(stage, 301))
  assert.equal(roomAt(stage, 301), 839 / 2 - 20 - 300)
  assert.equal(roomAt({ ...stage, clear: 200 }, 50), 839 / 2 - 20)
})

test('one column: the ring fits beside the record, and gives way before the record gets too small', () => {
  assert.deepEqual(columnRecord(357, 500, 217), { size: 221, most: 221, ring: true })
  // Longer times need more room.
  assert.equal(columnRecord(357, 500, 4320).size, 179)
  assert.deepEqual(columnRecord(357, 200, 217), { size: 192, most: 221, ring: false })
  assert.equal(columnRecord(357, 0, 217).size, 0)
})
