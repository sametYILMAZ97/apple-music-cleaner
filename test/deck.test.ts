import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDeck, indexLibrary, replay, type DecisionRow } from '../server/deck.ts'
import type { Song } from '../server/music.ts'
import type { Group, SeedSong } from '../server/seed.ts'

const song = (id: string, more: Partial<Song> = {}): Song => ({
  id, title: `Title ${id}`, artist: 'A', album: '', durationSec: 200, year: 0, genre: 'Pop', starred: true, cloudStatus: 'subscription', ...more,
})
const seedOf = (id: string, group: Group, related: string[] = []) => ({ ...song(id), group, related, likedOn: [] }) as SeedSong
const ids = (songs: Song[]) => songs.map((s) => s.id).join(' ')

const songs = ['T1', 'R1', 'O1', 'C1', 'D1', 'N1', 'T2', 'C2'].map((id) => song(id))
const seed = [
  seedOf('T1', 'trusted'), seedOf('T2', 'trusted'), seedOf('R1', 'reviewed'), seedOf('C1', 'check'),
  seedOf('C2', 'check'), seedOf('D1', 'duplicate'), seedOf('N1', 'new'),
]
const library = indexLibrary(songs, seed)

test('deck order: new, check, unknown, trusted. No duplicates and no reviewed songs', () => {
  assert.equal(ids(buildDeck(library, new Map(), {}, () => 0.99)), 'N1 C1 C2 O1 T1 T2')
  assert.equal(ids(buildDeck(library, new Map(), {}, () => 0)), 'N1 C1 C2 O1 T2 T1')
})

test('decided songs stay away, filters bring back what I ask for', () => {
  const verdicts = new Map([['N1', 'keep'], ['C1', 'remove']] as const)
  assert.equal(ids(buildDeck(library, verdicts, {}, () => 0.99)), 'C2 O1 T1 T2')
  assert.equal(ids(buildDeck(library, verdicts, { group: 'kept' })), 'N1')
  assert.equal(ids(buildDeck(library, verdicts, { group: 'reviewed' })), 'R1')
  assert.equal(ids(buildDeck(library, verdicts, { artist: 'B' })), '')
})

test('same title from another artist, also for songs that are not in the seed file', () => {
  const lib = indexLibrary(
    [song('X', { title: 'Masal' }), song('Y', { title: 'MASAL', artist: 'B' }), song('Z', { title: 'Solo' }), song('Z2', { title: 'Solo' })],
    [],
  )
  assert.equal(ids(buildDeck(lib, new Map(), { sameTitle: true })), 'X Y')
  assert.equal(ids(lib.related(lib.byId.get('Z')!)), 'Z2')
})

test('replay: later goes to the end, undo works back to the start', () => {
  const rows: DecisionRow[] = []
  const add = (songId: string, decision: DecisionRow['decision'], undoes: number | null = null) => rows.push({ id: rows.length + 1, songId, decision, undoes })
  const queue = () => replay(['A', 'B', 'C'], rows).queue.join('')
  const undo = () => add('-', 'undo', replay(['A', 'B', 'C'], rows).lastRow!.id)

  add('A', 'later')
  assert.equal(queue(), 'BCA')
  add('B', 'remove')
  add('C', 'later')
  assert.equal(queue(), 'AC')
  add('A', 'later')
  assert.equal(queue(), 'CA')
  add('C', 'keep')
  add('A', 'keep')
  assert.deepEqual([queue(), replay(['A', 'B', 'C'], rows).done], ['', 3])

  const steps = []
  while (replay(['A', 'B', 'C'], rows).lastRow) {
    undo()
    steps.push(queue())
  }
  assert.deepEqual(steps, ['A', 'CA', 'AC', 'CA', 'BCA', 'ABC'])
})

test('replay: the marks of the ruler, and the thrown songs in the order they were thrown', () => {
  const rows: DecisionRow[] = []
  const add = (songId: string, decision: DecisionRow['decision'], undoes: number | null = null) => rows.push({ id: rows.length + 1, songId, decision, undoes })
  const round = () => replay(['A', 'B', 'C', 'D'], rows)
  const ruler = () => round().marks.map((m) => m[0]).join('')

  assert.equal(ruler(), '')
  add('A', 'later')
  add('B', 'remove')
  // "Later" has no mark.
  assert.deepEqual([ruler(), round().queue[0]], ['r', 'C'])
  add('C', 'keep')
  add('D', 'remove')
  add('A', 'remove')
  // The "later" song comes last, so the marks before it stay where they are. The heap gets the songs in the order they fell.
  assert.deepEqual([ruler(), round().removedIds, round().keptIds], ['rkrr', ['B', 'D', 'A'], ['C']])
  add('-', 'undo', round().lastRow!.id)
  assert.deepEqual([ruler(), round().removedIds, round().removed], ['rkr', ['B', 'D'], 2])
})
