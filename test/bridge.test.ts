import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { createQueue, explain, FakeBridge, toSongs, type RawLibrary, type Song } from '../server/music.ts'
import { compare, loadSeed } from '../server/seed.ts'

const raw = (ids: string[], idsAfter = ids): RawLibrary => ({
  ids,
  idsAfter,
  columns: {
    title: ids.map((id) => `Acem Kızı "${id}"`),
    artist: ids.map(() => 'Цой'),
    album: ids.map(() => ''),
    durationSec: ids.map(() => 200.4),
    year: ids.map(() => 0),
    genre: ids.map(() => ''),
    starred: ids.map((_, i) => i === 0),
    cloudStatus: ids.map(() => 'subscription'),
  },
})

test('columns become songs and keep their own values', () => {
  const [a, b] = toSongs(raw(['A', 'B']))
  assert.equal(a.title, 'Acem Kızı "A"')
  assert.deepEqual([a.id, a.starred, b.id, b.starred], ['A', true, 'B', false])
})

test('an unsafe read is refused', () => {
  assert.throws(() => toSongs(raw(['A', 'B'], ['B', 'A'])), /changed while/)
  assert.throws(() => toSongs(raw(['A', 'A'])), /twice/)
  assert.throws(() => toSongs(raw([])), /empty library/)
  const short = raw(['A', 'B'])
  short.columns.starred.pop()
  assert.throws(() => toSongs(short), /changed while/)
})

test('a denied permission says where to turn it on', () => {
  const err = explain('x.js: execution error: Error: Not authorized to send Apple events to Music. (-1743)\n')
  assert.equal(err.code, -1743)
  assert.match(err.message, /Automation/)
})

test('errors from Music are shown in plain words', () => {
  assert.match(explain("x.js: execution error: Error: Error: Application isn't running. (-600)\n").message, /Open it/)
  assert.equal(explain("/a/b/find-track.js: execution error: Error: Error: Can't get object. (-1728)\n").message, "Can't get object. (-1728)")
  assert.equal(explain('').message, 'Music did not answer.')
})

test('the queue runs one task at a time, survives failures and skips aborted tasks', async () => {
  const enqueue = createQueue()
  const log: string[] = []
  const slow = enqueue(async () => {
    log.push('slow start')
    await new Promise((r) => setTimeout(r, 10))
    log.push('slow end')
    throw new Error('boom')
  })
  const abort = new AbortController()
  const swiped = enqueue(async () => log.push('swiped'), abort.signal)
  const next = enqueue(async () => log.push('next'))
  abort.abort()
  await assert.rejects(slow, /boom/)
  await assert.rejects(swiped, { name: 'AbortError' })
  await next
  assert.deepEqual(log, ['slow start', 'slow end', 'next'])
})

test('compare finds missing, added and changed songs', async () => {
  const seed = loadSeed('deck-seed.example.json').slice(0, 3)
  const live = (s: (typeof seed)[number]): Song => ({
    ...s,
    album: s.album ?? '',
    year: s.year ?? 0,
    starred: true,
    cloudStatus: 'subscription',
  })
  const bridge = new FakeBridge([
    { ...live(seed[0]), durationSec: seed[0].durationSec + 0.9 },
    { ...live(seed[1]), title: 'Other' },
    { ...live(seed[2]), id: 'NEW' },
  ])
  const diff = compare(await bridge.readLibrary(), seed)
  assert.deepEqual(diff.missing.map((s) => s.id), [seed[2].id])
  assert.deepEqual(diff.added.map((s) => s.id), ['NEW'])
  assert.deepEqual(diff.changed.map((s) => s.id), [seed[1].id])
})

test('the song list is optional', () => assert.deepEqual(loadSeed('no-such-file.json'), []))

test('a song that disappears while it is being read counts as gone, other errors still stop', () => {
  const script = readFileSync(new URL('../server/find-track.js', import.meta.url), 'utf8')
  const fail = (errorNumber: number) => () => {
    throw Object.assign(new Error("Can't get object."), { errorNumber })
  }
  /** Each answer is what one search in Music returns. The last one repeats. */
  const find = (...answers: object[][]) => {
    const whose = () => () => (answers.length > 1 ? answers.shift() : answers[0])
    const Application = () => ({ libraryPlaylists: [{ tracks: { whose } }] })
    return JSON.parse(runInNewContext(`${script}; run(['A'])`, { Application, delay() {} }))
  }
  const track = { name: () => 'Song', artist: () => 'Artist', favorited: () => true }

  assert.equal(find([{ ...track, name: fail(-1728) }], []), null)
  assert.deepEqual(find([{ ...track, favorited: fail(-1728) }], [track]), { title: 'Song', artist: 'Artist', starred: true })
  assert.throws(() => find([{ ...track, name: fail(-1728) }]), /Can't get object/)
  assert.throws(() => find([{ ...track, name: fail(-1743) }], []), /Can't get object/)
  assert.throws(() => find([track, track]), /2 songs/)
})
