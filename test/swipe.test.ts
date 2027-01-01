import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card, SessionView } from '../server/app.ts'
import { advance, landed, likedLabel, markedLine, readout } from '../web/SwipeState.ts'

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
  assert.deepEqual([markedLine(0, 0), markedLine(3, 3), markedLine(1234, 3)], ['Throw a record to the left to mark its song.', 'Marked, not deleted yet.', '1,234 marked in all. Not deleted yet.'])
  // Some of this round were deleted for real, or taken off the list.
  assert.deepEqual([markedLine(0, 16), markedLine(1, 17)], ['No songs are marked now.', '1 marked in all. Not deleted yet.'])
  const label = (group: string, likedOn: Card['likedOn']) => likedLabel({ group, likedOn })
  assert.deepEqual(
    [label('new', null), label('other', null), label('check', ['spotify']), label('check', ['youtube']), label('trusted', ['spotify', 'youtube']), label('check', [])],
    ['New in your library', '', 'Liked on Spotify only', 'Liked on YouTube only', 'Liked on Spotify and YouTube', 'Not liked on Spotify or YouTube'],
  )
})
