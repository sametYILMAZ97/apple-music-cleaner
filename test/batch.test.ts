import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { cancelBatch, lastVersions, runBatch as run } from '../server/batch.ts'
import { openStore, type Store } from '../server/db.ts'
import { indexLibrary } from '../server/deck.ts'
import { FakeBridge, MusicError, type MusicBridge, type Song } from '../server/music.ts'
import type { SeedSong } from '../server/seed.ts'

const song = (id: string, more: Partial<Song> = {}): Song => ({
  id, title: `Title ${id}`, artist: 'A', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: 'subscription', ...more,
})

type Options = { store: Store; bridge: MusicBridge; backupRoot: string; real?: boolean; waitMs?: number }

/** Marks the songs, saves a batch and runs it. */
function runBatch(songs: Song[], { real = false, ...rest }: Options) {
  for (const s of songs) rest.store.addReviewDecision(s.id, 'remove', 'mac')
  return run(rest.store.createBatch(songs, !real), rest)
}

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const songs = [song('S0', { title: 'Söz, "iki" İşçi' }), song('S1', { artist: 'Цой' }), song('S2'), song('S3')]
  return { songs, bridge: new FakeBridge(structuredClone(songs)), store: openStore(':memory:'), backupRoot: join(dir, 'backups') }
}

test('the report lists exactly the marked songs, and nothing changes in Music', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  store.saveClip('S0', { status: 'match', previewUrl: null, artworkUrl: 'cover', catalogId: 7, link: 'https://music.apple.com/x' })
  const report = await runBatch(songs.slice(0, 2), { store, bridge, backupRoot })

  assert.deepEqual(report.items.map((i) => [i.songId, i.state, i.artworkUrl]), [['S0', 'planned', 'cover'], ['S1', 'planned', null]])
  assert.deepEqual([report.status, report.problem, report.countBefore, report.countAfter, report.withoutLink], ['done', null, 4, 4, 1])
  assert.deepEqual(bridge.songs, songs)

  const read = (name: string) => readFileSync(join(report.backupDir!, name), 'utf8')
  assert.equal(
    read('songs.csv'),
    '\uFEFFid,title,artist,album,durationSec,link\r\n"S0","Söz, ""iki"" İşçi","A","","200","https://music.apple.com/x"\r\n"S1","Title S1","Цой","","200",""\r\n',
  )
  assert.deepEqual(JSON.parse(read('songs.json')).map((s: { id: string; catalogId: number }) => [s.id, s.catalogId]), [['S0', 7], ['S1', null]])
  assert.deepEqual(JSON.parse(read('library.json')), songs)
})

test('a missing or changed song is skipped and reported', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  bridge.songs = [{ ...songs[0], title: 'Other' }, ...songs.slice(2)]
  const { items, status } = await runBatch(songs.slice(0, 3), { store, bridge, backupRoot })
  assert.equal(status, 'done')
  assert.deepEqual(items.map((i) => i.state), ['failed', 'failed', 'planned'])
  assert.match(items[0].note!, /"Other"/)
  assert.match(items[1].note!, /Not in the library/)
})

test('no backup, no run', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  writeFileSync(backupRoot, 'a file where the folder should be')
  let looked = 0
  bridge.find = async () => { looked++; return null }
  const report = await runBatch(songs, { store, bridge, backupRoot })
  assert.deepEqual([report.status, report.backupDir, looked], ['stopped', null, 0])
  assert.match(report.problem!, /backup failed/)
})

test('it stops when Music stops answering, and notices a library that changes meanwhile', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  let asked = 0
  bridge.find = async (id) => {
    if (++asked === 2) throw new MusicError('no answer')
    return songs.find((s) => s.id === id)!
  }
  const stopped = await runBatch(songs, { store, bridge, backupRoot })
  assert.deepEqual([stopped.status, stopped.problem, asked, stopped.items.length], ['stopped', 'no answer', 2, 4])
  assert.ok(existsSync(join(stopped.backupDir!, 'songs.csv')))

  bridge.find = async (id) => {
    bridge.songs[3].starred = false
    return songs.find((s) => s.id === id)!
  }
  assert.match((await runBatch(songs, { store, bridge, backupRoot })).problem!, /changed during/)
  assert.equal(readdirSync(backupRoot).length, 2)
})

test('a real run removes the star, deletes only the listed songs and saves each state', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  const steps: string[] = []
  const { unstar, delete: del } = bridge
  bridge.unstar = async (id) => { steps.push(`unstar ${id}`); await unstar.call(bridge, id) }
  bridge.delete = async (id) => { steps.push(`delete ${id}`); await del.call(bridge, id) }
  bridge.songs[1].title = 'Changed'
  const report = await runBatch(songs.slice(0, 3), { store, bridge, backupRoot, real: true, waitMs: 1 })
  assert.deepEqual(steps, ['unstar S0', 'delete S0', 'unstar S2', 'delete S2'])
  assert.deepEqual(report.items.map((i) => i.state), ['deleted', 'failed', 'deleted'])
  assert.deepEqual([report.status, report.problem, report.countBefore, report.countAfter], ['done', null, 4, 2])
  assert.deepEqual(bridge.songs.map((s) => [s.id, s.starred]), [['S1', true], ['S3', true]])
})

test('a real run stops when Music does not do what it should', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  const run = () => runBatch(songs, { store, bridge, backupRoot, real: true, waitMs: 1 })
  bridge.delete = async () => {}
  let report = await run()
  assert.match(report.problem!, /still in the library/)
  assert.deepEqual([report.status, ...report.items.map((i) => i.state)], ['stopped', 'unstarred', 'planned', 'planned', 'planned'])

  bridge.songs = structuredClone(songs)
  bridge.unstar = async () => {}
  bridge.delete = async () => assert.fail('must not delete a starred song')
  report = await run()
  assert.match(report.problem!, /star .* still there/)
  assert.equal(report.items[0].state, 'planned')
})

test('a crash at any step: continuing deletes the rest and nothing else', async (t) => {
  // Every call to Music is one place to crash, before and after it takes effect.
  for (const when of ['before', 'after']) {
    for (let crashAt = 1; ; crashAt++) {
      const { songs, bridge, store, backupRoot } = setup(t)
      let calls = 0
      const crashing = new Proxy(bridge, {
        get(target, name: keyof FakeBridge) {
          const value = target[name]
          if (typeof value !== 'function') return value
          return async (...args: never[]) => {
            const crash = ++calls === crashAt
            if (crash && when === 'before') throw new Error('crash')
            const result = await (value as (...a: never[]) => unknown).apply(target, args)
            if (crash) throw new Error('crash')
            return result
          }
        },
      })
      const quiet = t.mock.method(console, 'error', () => {})
      const first = await runBatch(songs.slice(0, 2), { store, bridge: crashing, backupRoot, real: true, waitMs: 1 })
      quiet.mock.restore()
      if (first.status === 'done') {
        assert.ok(crashAt > 10)
        break
      }
      const id = store.unfinishedBatch()!
      const second = await run(id, { store, bridge, backupRoot, waitMs: 1 })
      const label = `${when} call ${crashAt}`
      assert.deepEqual([second.status, second.problem, ...second.items.map((i) => i.state)], ['done', null, 'deleted', 'deleted'], label)
      assert.deepEqual(bridge.songs, songs.slice(2), label)
      assert.equal(second.countBefore, 4, label)
      assert.equal(store.unfinishedBatch(), undefined, label)
    }
  }
})

test('songs I decide to keep after confirming are not deleted', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  const find = bridge.find.bind(bridge)
  bridge.find = async () => { throw new MusicError('no answer') }
  await runBatch(songs.slice(0, 2), { store, bridge, backupRoot, real: true })
  bridge.find = find
  store.addReviewDecision('S1', 'keep', 'mac')
  const report = await run(store.unfinishedBatch()!, { store, bridge, backupRoot })
  assert.deepEqual(report.items.map((i) => i.state), ['deleted', 'failed'])
  assert.deepEqual(bridge.songs, songs.slice(1))
})

test('a half done song that I keep looks as before, also without the backup', async (t) => {
  for (const starred of [true, false]) {
    for (const crash of ['unstar', 'delete'] as const) {
      for (const end of ['continue', 'cancel', 'cancel without backup']) {
        // Without the backup nobody knows if the star was there.
        if (end === 'cancel without backup' && (!starred || crash === 'unstar')) continue
        const { songs, bridge, store, backupRoot } = setup(t)
        songs[0].starred = bridge.songs[0].starred = starred
        const works = bridge[crash]
        bridge[crash] = async (id) => {
          if (crash === 'unstar') await works.call(bridge, id)
          throw new MusicError('no answer')
        }
        await runBatch(songs.slice(0, 1), { store, bridge, backupRoot, real: true, waitMs: 1 })
        bridge[crash] = works
        store.addReviewDecision('S0', 'keep', 'mac')
        if (end === 'cancel without backup') rmSync(backupRoot, { recursive: true })
        const id = store.unfinishedBatch()!
        const report = end === 'continue' ? await run(id, { store, bridge, backupRoot, waitMs: 1 }) : await cancelBatch(id, { store, bridge })
        const label = `${starred} ${crash} ${end}`
        assert.deepEqual([report.status, report.problem, report.items[0].state], ['done', null, 'failed'], label)
        assert.deepEqual(bridge.songs, songs, label)
      }
    }
  }
})

test('stop ends the run between two songs', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  for (const s of songs) store.addReviewDecision(s.id, 'remove', 'mac')
  const report = await run(store.createBatch(songs, false), { store, bridge, backupRoot, stopped: () => bridge.songs.length < 4 })
  assert.deepEqual([report.status, ...report.items.map((i) => i.state)], ['stopped', 'deleted', 'planned', 'planned', 'planned'])
  assert.deepEqual(bridge.songs, songs.slice(1))
})

test('cancel gives the star back to a half done song', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  bridge.delete = async () => { throw new MusicError('no answer') }
  await runBatch(songs.slice(0, 2), { store, bridge, backupRoot, real: true })
  assert.equal(bridge.songs[0].starred, false)
  const report = await cancelBatch(store.unfinishedBatch()!, { store, bridge })
  assert.deepEqual(report.items.map((i) => i.state), ['failed', 'failed'])
  assert.deepEqual(bridge.songs, songs)
  assert.equal(store.unfinishedBatch(), undefined)
})

test('it checks the library every 25 songs and stops if another song changed', async (t) => {
  const { store, backupRoot } = setup(t)
  const songs = Array.from({ length: 60 }, (_, i) => song(`N${i}`))
  const bridge = new FakeBridge(structuredClone(songs))
  const del = bridge.delete.bind(bridge)
  bridge.delete = async (id) => {
    await del(id)
    if (id === 'N3') await del('N59')
  }
  const report = await runBatch(songs.slice(0, 40), { store, bridge, backupRoot, real: true })
  assert.equal(report.status, 'stopped')
  assert.match(report.problem!, /Other songs/)
  assert.equal(report.items.filter((i) => i.state === 'deleted').length, 25)
})

test('a deleted song that comes back is reported by name and not counted as deleted', async (t) => {
  const { songs, bridge, store, backupRoot } = setup(t)
  const del = bridge.delete.bind(bridge)
  bridge.delete = async (id) => {
    await del(id)
    if (id === 'S1') bridge.songs.push({ ...songs[0], starred: false })
  }
  const report = await runBatch(songs.slice(0, 2), { store, bridge, backupRoot, real: true })
  assert.deepEqual([report.status, ...report.items.map((i) => i.state)], ['done', 'failed', 'deleted'])
  assert.match(report.problem!, /Came back.*Söz.*No other song changed/)

  // Another changed song is the more important message.
  bridge.songs = structuredClone(songs)
  bridge.delete = async (id) => {
    await del(id)
    if (id === 'S1') bridge.songs = [{ ...songs[0], starred: false }, songs[2]]
  }
  assert.match((await runBatch(songs.slice(0, 2), { store, bridge, backupRoot, real: true })).problem!, /Other songs/)
})

test('last version warning', () => {
  const old = (id: string, related: string[], artist = 'A') => ({ ...song(id, { title: 'Masal', artist }), related, group: 'check', likedOn: [] }) as SeedSong
  const lib = indexLibrary(
    [song('X1', { title: 'Solo' }), song('X2', { title: 'Solo' }), song('ONE'), song('M', { title: 'Masal' }), song('B', { title: 'Masal', artist: 'B' })],
    [old('M', ['B']), old('GONE', ['M']), old('B', ['M'], 'B')],
  )
  const last = (...ids: string[]) => [...lastVersions(lib, ids.map((id) => lib.byId.get(id)!))].join(' ')
  assert.equal(last('X1'), '')
  assert.equal(last('X1', 'X2'), 'X1 X2')
  assert.equal(last('ONE'), '')
  // Its other version was deleted earlier. The same title by another artist does not count.
  assert.equal(last('M', 'B'), 'M')
})
