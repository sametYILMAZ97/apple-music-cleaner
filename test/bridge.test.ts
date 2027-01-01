import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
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

test('the place of the player is only read, and never opens Music', () => {
  const script = readFileSync(new URL('../server/player-position.js', import.meta.url), 'utf8')
  const asked: string[] = []
  const read = (music: Record<string, unknown>) => {
    const answer = (name: string) => () => {
      asked.push(name)
      const value = music[name]
      if (value instanceof Error) throw value
      return value
    }
    const Application = () => ({
      running: answer('running'),
      playerState: answer('state'),
      playerPosition: answer('seconds'),
      currentTrack: { persistentID: answer('id'), duration: answer('length') },
    })
    return JSON.parse(runInNewContext(`${script}; run([])`, { Application }))
  }
  const gone = Object.assign(new Error("Can't get object."), { errorNumber: -1728 })

  assert.deepEqual(read({ running: true, state: 'playing', seconds: 72.5, id: 'A', length: 217.3 }), { songId: 'A', seconds: 72.5, length: 217.3, playing: true })
  assert.equal(read({ running: true, state: 'paused', seconds: 3, id: 'A', length: 10 }).playing, false)
  assert.equal(read({ running: true, state: 'stopped', seconds: undefined }), null)
  assert.equal(read({ running: true, state: 'playing', seconds: 3, id: gone }), null)
  assert.throws(() => read({ running: true, state: Object.assign(new Error('Not authorized.'), { errorNumber: -1743 }) }), /Not authorized/)
  // A closed Music gets no other question: that one would open it.
  asked.length = 0
  assert.deepEqual([read({ running: false }), asked], [null, ['running']])
})

test('the invented player runs with the clock and stops at the end of the song', async (t: TestContext) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  const song: Song = { id: 'A', title: 'T', artist: 'A', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: 'subscription' }
  const bridge = new FakeBridge([song])
  const seconds = async () => (await bridge.position())?.seconds
  assert.equal(await bridge.position(), null)

  await bridge.play('A', 33)
  t.mock.timers.tick(4000)
  assert.deepEqual(await bridge.position(), { songId: 'A', seconds: 70, length: 200, playing: true })
  await bridge.skip(15)
  await bridge.toggle()
  t.mock.timers.tick(60_000)
  assert.deepEqual(await bridge.position(), { songId: 'A', seconds: 85, length: 200, playing: false })
  await bridge.toggle()
  t.mock.timers.tick(100_000)
  assert.equal(await seconds(), 185)
  t.mock.timers.tick(15_000)
  assert.equal(await bridge.position(), null)
  // It does not start again by itself.
  t.mock.timers.tick(1000)
  assert.equal(await bridge.position(), null)
})
