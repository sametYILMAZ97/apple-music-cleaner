import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, request, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createApp, type HomeView, type ReviewView, type RunView, type SessionView } from '../server/app.ts'
import { createClips } from '../server/clips.ts'
import { openStore } from '../server/db.ts'
import { FakeBridge, MusicError, type Place, type Song } from '../server/music.ts'

const songs: Song[] = Array.from({ length: 10 }, (_, i) => ({
  id: `S${i}`, title: `Title ${i}`, artist: 'A', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: 'subscription',
}))
const noClips = { want() {}, onColour() {}, get: async () => undefined }

async function start(t: TestContext, path = ':memory:', bridge = new FakeBridge(songs), recheckMs?: number) {
  const store = openStore(path)
  const app = createApp({ store, bridge, seed: [], clips: noClips, files: new Map(), backupRoot: `${path}-backups`, phonePort: 0, phoneAddress: () => '127.0.0.1', recheckMs })
  await app.refresh()
  const server = createServer(app.handle).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  const { port } = server.address() as AddressInfo
  const stop = () => {
    app.stopPhone()
    server.closeAllConnections()
    server.close()
    store.close()
  }
  t.after(() => server.listening && stop())
  const call = async <T = SessionView>(path: string, body?: object) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/${path}`, body && { method: 'POST', body: JSON.stringify(body) })
    return { status: res.status, body: (await res.json()) as T }
  }
  const status = (headers: Record<string, string>) =>
    new Promise<number>((resolve) => request({ port, host: '127.0.0.1', path: '/api/home', headers }, (r) => resolve(r.resume().statusCode!)).end())
  return { call, status, stop, bridge, app, store }
}
type Call = Awaited<ReturnType<typeof start>>['call']
const undo = async (call: Call) => call('undo', { songId: (await call('session')).body.last?.songId })

async function finished(call: Call) {
  for (;;) {
    const { body } = await call<RunView>('run')
    const { body: home } = await call<HomeView>('home')
    if (body.status !== 'running' && !home.deletion?.running) return body
    await new Promise((r) => setTimeout(r, 2))
  }
}
const queue = (s: SessionView) => s.queue.map((c) => c.id).join(' ')

test('a session continues after a restart, undo included', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const db = join(dir, 'app.db')

  const a = await start(t, db)
  await a.call('session', { size: 3 })
  await a.call('decide', { songId: 'S0', decision: 'remove' })
  await a.call('decide', { songId: 'S1', decision: 'later' })
  a.stop()

  const b = await start(t, db)
  let { body } = await b.call('session')
  assert.deepEqual([queue(body), body.done, body.total, body.marked], ['S2 S1', 1, 3, 1])
  ;({ body } = await undo(b.call))
  ;({ body } = await undo(b.call))
  assert.deepEqual([queue(body), body.done, body.marked, body.last], ['S0 S1 S2', 0, 0, null])
  assert.equal((await undo(b.call)).status, 409)
})

test('the next round uses the same choice, and kept songs do not repeat forever', async (t) => {
  const { call } = await start(t)
  let { body } = await call('session', { size: 4 })
  assert.equal(body.more, 0)
  for (const id of ['S0', 'S1', 'S2', 'S3']) ({ body } = await call('decide', { songId: id, decision: 'keep' }))
  assert.deepEqual([queue(body), body.more], ['', 4])
  ;({ body } = await call('session', { again: true }))
  assert.deepEqual([queue(body), body.done], ['S4 S5 S6 S7', 0])
  for (const id of ['S4', 'S5', 'S6', 'S7']) ({ body } = await call('decide', { songId: id, decision: 'keep' }))
  assert.equal(body.more, 2)

  await call('session', { size: 1, group: 'kept' })
  ;({ body } = await call('decide', { songId: 'S0', decision: 'keep' }))
  assert.deepEqual([queue(body), body.more], ['', 0])
})

test('only the top card can be decided, and decided songs do not come back', async (t) => {
  const { call } = await start(t)
  await call('session', { size: 2 })
  assert.equal((await call('decide', { songId: 'S1', decision: 'remove' })).status, 409)
  assert.equal((await call('decide', { songId: 'S0', decision: 'delete' })).status, 400)
  await call('decide', { songId: 'S0', decision: 'keep' })
  assert.equal((await call('decide', { songId: 'S0', decision: 'remove' })).status, 409)
  assert.equal(queue((await call('session', { size: 2 })).body), 'S1 S2')
  assert.equal(queue((await call('session', { group: 'kept' })).body), 'S0')
})

test('statistics: kept and removed in the session, deleted songs, and the usual time for one song', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'app.db')
  const store = openStore(path)
  const real = store.createBatch([{ ...songs[0], id: 'GONE' }, songs[1]], false)
  const dry = store.createBatch([{ ...songs[0], id: 'DRY' }], true)
  // S1 is back in the library, and a dry run deletes nothing.
  for (const [id, song] of [[real, 'GONE'], [real, 'S1'], [dry, 'DRY']] as const) store.setItem(id, song, 'deleted', null)
  store.updateBatch(real, { status: 'done' })
  store.close()

  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  const { call } = await start(t, path)
  let { body: home } = await call<HomeView>('home')
  assert.deepEqual([home.deleted, home.secondsPerSong], [1, 8])

  await call('session', { size: 10 })
  for (let i = 0; i < 9; i++) {
    await call('decide', { songId: `S${i}`, decision: i < 3 ? 'remove' : 'keep' })
    // One long break must not change the estimate.
    t.mock.timers.tick(i === 4 ? 3_600_000 : 5000)
  }
  await undo(call)
  await call('decide', { songId: 'S8', decision: 'later' })
  t.mock.timers.tick(5000)
  await call('decide', { songId: 'S9', decision: 'keep' })
  const { body } = await call('session')
  assert.deepEqual([body.done, body.removed], [9, 3])
  ;({ body: home } = await call<HomeView>('home'))
  assert.equal(Math.round(home.secondsPerSong), 5)
})

test('a song that left the library disappears from the session', async (t) => {
  const { call, bridge, app } = await start(t)
  await call('session', { size: 3 })
  bridge.songs = songs.slice(1)
  await app.refresh()
  const { body } = await call('session')
  assert.deepEqual([queue(body), body.total], ['S1 S2', 2])
})

test('a much smaller library or a failed read keeps the old snapshot', async (t) => {
  const { call, bridge, app } = await start(t)
  bridge.songs = songs.slice(0, 5)
  await app.refresh()
  let { body } = await call<HomeView>('home')
  assert.deepEqual([body.songs, body.smaller], [10, { before: 10, now: 5 }])
  ;({ body } = await call<HomeView>('refresh', { acceptSmaller: true }))
  assert.deepEqual([body.songs, body.smaller], [5, null])

  bridge.readLibrary = async () => { throw new MusicError('denied') }
  ;({ body } = await call<HomeView>('refresh', {}))
  assert.deepEqual([body.songs, body.problem], [5, 'denied'])
})

test('review: unticked songs are kept, and only the confirmed list runs', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call } = await start(t, join(dir, 'app.db'))
  await call('session', { size: 4 })
  for (const songId of ['S0', 'S1', 'S2']) await call('decide', { songId, decision: 'remove' })

  assert.equal((await call('review', { songId: 'S9', remove: true })).status, 409)
  const { body } = await call<ReviewView>('review', { songId: 'S1', remove: false })
  assert.deepEqual(body.songs.map((s) => s.id), ['S0', 'S2'])

  assert.equal((await call('run', { real: false, songIds: ['S0', 'S1', 'S2'] })).status, 409)
  assert.equal((await call('run', { real: false, songIds: ['S0'] })).status, 409)
  assert.equal((await call('run', { real: false, songIds: ['S2', 'S0'] })).status, 200)
  assert.deepEqual((await finished(call)).items.map((i) => i.songId), ['S0', 'S2'])

  // The review log does not replace the session, and undo there still cancels the last swipe.
  const session = (await call('session')).body
  assert.deepEqual([queue(session), session.done, session.last?.songId], ['S3', 3, 'S2'])
  assert.equal((await undo(call)).body.marked, 1)
})

test('real deletion needs the switch, and an open deletion blocks a new one', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call, bridge } = await start(t, join(dir, 'app.db'))
  await call('session', { size: 3 })
  for (const songId of ['S0', 'S1']) await call('decide', { songId, decision: 'remove' })
  const songIds = ['S0', 'S1']

  assert.equal((await call('run', { songIds, real: true })).status, 409)
  await call('settings', { realDeletion: true })
  // A tab that still says "Dry run", or says nothing, must not delete.
  assert.equal((await call('run', { songIds, real: false })).status, 409)
  assert.equal((await call('run', { songIds })).status, 409)
  assert.equal(bridge.songs.length, 10)

  const del = bridge.delete
  bridge.delete = async () => { throw new MusicError('no answer') }
  await call('run', { songIds, real: true })
  assert.equal((await finished(call)).status, 'stopped')
  assert.equal((await call('run', { songIds, real: true })).status, 409)
  assert.equal((await call<HomeView>('home')).body.deletion?.left, 2)

  bridge.delete = del
  await call('settings', { realDeletion: false })
  assert.equal((await call('run/continue', {})).status, 409)
  assert.equal(bridge.songs.length, 10)
  await call('settings', { realDeletion: true })
  await call('run/continue', {})
  assert.deepEqual((await finished(call)).items.map((i) => i.state), ['deleted', 'deleted'])
  const { body } = await call<HomeView>('home')
  assert.deepEqual([body.songs, body.marked, body.deletion], [8, 0, null])
  // The last swiped song is gone, so there is nothing to undo.
  assert.equal((await call('session')).body.last, null)
  assert.equal((await call('undo', { songId: 'S1' })).status, 409)
  assert.equal((await call('run/continue', {})).status, 404)
})

test('a deleted song that comes back later is found again, but not deleted by itself', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call, bridge } = await start(t, join(dir, 'app.db'), undefined, 60)
  let reads = 0
  const read = bridge.readLibrary.bind(bridge)
  bridge.readLibrary = () => (reads++, read())
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  await call('session', { size: 3 })
  await call('decide', { songId: 'S0', decision: 'remove' })

  // A dry run deletes nothing, so there is nothing to look for.
  await call('run', { songIds: ['S0'], real: false })
  await finished(call)
  await wait(20)
  const afterDry = reads
  await wait(150)
  assert.equal(reads, afterDry)

  await call('settings', { realDeletion: true })
  await call('run', { songIds: ['S0'], real: true })
  await finished(call)
  bridge.songs.push({ ...songs[0], starred: false })
  let home = (await call<HomeView>('home')).body
  assert.deepEqual([home.marked, home.deleted], [0, 1])
  await wait(200)
  home = (await call<HomeView>('home')).body
  assert.deepEqual([home.songs, home.marked, home.deleted, bridge.songs.length], [10, 1, 0, 10])

  // It never reads in the middle of the next run.
  await call('run', { songIds: ['S0'], real: true })
  await finished(call)
  await call('decide', { songId: 'S1', decision: 'remove' })
  const find = bridge.find.bind(bridge)
  let go = () => {}
  const held = new Promise<void>((r) => (go = r))
  bridge.find = async (id) => (await held, find(id))
  await call('run', { songIds: ['S1'], real: true })
  await wait(20)
  const during = reads
  await wait(150)
  assert.equal(reads, during)
  go()
  assert.equal((await finished(call)).status, 'done')
  // Let the last check finish before the database closes.
  await wait(150)
  assert.equal(bridge.songs.length, 8)
})

test('a killed app shows the open deletion after a restart and does not continue by itself', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'app.db')
  const before = openStore(path)
  before.createBatch(songs.slice(0, 3), false)
  before.close()
  const { call, bridge } = await start(t, path)
  assert.deepEqual((await call<HomeView>('home')).body.deletion, { running: false, problem: 'The app closed during the run.', total: 3, left: 3 })
  assert.equal(bridge.songs.length, 10)
})

test('more than 200 songs need the typed number', async (t) => {
  const many = Array.from({ length: 201 }, (_, i) => ({ ...songs[0], id: `M${i}` }))
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call } = await start(t, join(dir, 'app.db'), new FakeBridge(many))
  await call('session', { size: 201 })
  for (const { id } of many) await call('decide', { songId: id, decision: 'remove' })
  const songIds = many.map((s) => s.id)
  assert.equal((await call('run', { real: false, songIds })).status, 400)
  assert.equal((await call('run', { real: false, songIds, typed: 201 })).status, 200)
})

test('other websites cannot use the server', async (t) => {
  const { status } = await start(t)
  assert.equal(await status({}), 200)
  assert.equal(await status({ host: 'evil.example:80' }), 403)
  assert.equal(await status({ origin: 'https://evil.example' }), 403)
})

/** Sends a raw request, so the test can set any header. */
function raw(url: string, { method = 'GET', headers = {}, body = '' }: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const { hostname, port, pathname, search } = new URL(url)
  return new Promise<{ status: number; headers: IncomingMessage['headers']; text: string }>((resolve, reject) =>
    request({ host: hostname, port, path: pathname + search, method, headers }, async (res) => {
      let text = ''
      for await (const chunk of res) text += chunk
      resolve({ status: res.statusCode!, headers: res.headers, text })
    })
      .on('error', reject)
      .end(body),
  )
}

async function pair(call: Call) {
  const { phoneUrl } = (await call<HomeView>('phone', { on: true })).body
  const base = new URL(phoneUrl!).origin
  const cookie = (await raw(phoneUrl!)).headers['set-cookie']![0].split(';')[0]
  const phone = async <T = SessionView>(path: string, body?: object, headers: Record<string, string> = {}) => {
    const res = await raw(`${base}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { cookie, ...headers }, body: body && JSON.stringify(body) })
    return { status: res.status, body: JSON.parse(res.text) as T }
  }
  return { phoneUrl: phoneUrl!, base, cookie, phone }
}

test('the phone server needs the token, the right host and the right origin', async (t) => {
  const { call } = await start(t)
  assert.equal((await call<HomeView>('home')).body.phoneUrl, null)
  const { phoneUrl, base, cookie, phone } = await pair(call)

  for (const path of ['/', '/api/home', '/api/events', '/?token=', '/?token=wrong', `/?token=${'a'.repeat(32)}`, `/?token=${'%C3%BC'.repeat(32)}`, '/api/home?token=x']) {
    assert.equal((await raw(base + path)).status, 403, path)
  }
  assert.equal((await raw(`${base}/api/home`, { headers: { cookie: 'token=wrong' } })).status, 403)
  assert.equal((await raw(phoneUrl, { headers: { host: 'evil.example' } })).status, 403)
  assert.equal((await phone('home', undefined, { host: 'evil.example' }).catch(() => ({ status: 403 }))).status, 403)
  assert.equal((await phone('home', undefined, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await phone('home')).status, 200)

  // The token leaves the address bar, and scripts cannot read it.
  const first = await raw(phoneUrl)
  assert.deepEqual([first.status, first.headers.location], [303, '/'])
  assert.match(first.headers['set-cookie']![0], /HttpOnly/)

  // Malformed addresses must not end the app.
  const { hostname, port } = new URL(base)
  for (const path of ['//', '/%', '/?%', 'http://']) {
    await new Promise((resolve) => request({ host: hostname, port, path, headers: { cookie } }, (r) => r.resume().on('end', () => resolve(0))).on('error', resolve).end())
  }
  assert.equal((await phone('home')).status, 200)

  // Off locks the phone out, and the next code is a new one.
  await call('phone', { on: false })
  await assert.rejects(raw(phoneUrl))
  const again = await pair(call)
  assert.notEqual(new URL(again.phoneUrl).search, new URL(phoneUrl).search)
  assert.equal((await raw(`${again.base}/api/home`, { headers: { cookie } })).status, 403)
})

test('the phone can swipe and undo, but never delete', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call, bridge } = await start(t, join(dir, 'app.db'))
  await call('settings', { realDeletion: true })
  await call('session', { size: 3 })
  const { phone } = await pair(call)

  assert.equal((await phone('decide', { songId: 'S0', decision: 'keep' })).status, 200)
  assert.equal((await undo(phone)).status, 200)
  assert.equal((await phone('decide', { songId: 'S0', decision: 'remove' })).body.marked, 1)

  const forbidden: [string, object?][] = [
    ['run', { songIds: ['S0'], real: true }], ['run'], ['run/continue', {}], ['run/cancel', {}], ['run/stop', {}],
    ['review'], ['review', { songId: 'S0', remove: true }], ['settings', { realDeletion: true }], ['phone', { on: false }], ['refresh', { acceptSmaller: true }],
  ]
  // What the phone may ask besides swiping only reads.
  assert.deepEqual((await phone<{ songs: number }>('count', {})).body, { songs: 9 })
  assert.deepEqual((await phone<{ place: Place | null }>('music', { action: 'position' })).body, { place: null })
  for (const [path, body] of forbidden) {
    // Pretending to be the Mac does not help either.
    for (const headers of [{} as Record<string, string>, { 'x-device': 'mac', 'x-forwarded-for': '127.0.0.1' }]) {
      assert.equal((await phone(path, body && { ...body, device: 'mac' }, headers)).status, 403, path)
    }
  }
  assert.equal(bridge.songs.length, 10)
})

test('both devices share one session', async (t) => {
  const { call } = await start(t)
  await call('session', { size: 3 })
  const { base, cookie, phone } = await pair(call)

  // The phone hears about a swipe on the Mac.
  const events = await fetch(`${base}/api/events`, { headers: { cookie } })
  const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader()
  await reader.read()
  await call('decide', { songId: 'S0', decision: 'keep' })
  assert.match((await reader.read()).value!, /^data:/)

  assert.equal(queue((await phone('session')).body), 'S1 S2')
  assert.equal((await phone('decide', { songId: 'S0', decision: 'remove' })).status, 409)
  await phone('decide', { songId: 'S1', decision: 'remove' })
  // The Mac still thinks S0 was last, so its undo must not cancel the phone's swipe.
  assert.equal((await call('undo', { songId: 'S0' })).status, 409)
  assert.deepEqual([queue((await call('session')).body), (await call('session')).body.marked], ['S2', 1])
})

test('previews: Turkey first, then the US, cached for good, failures are not cached', async () => {
  const store = openStore(':memory:')
  const asked: string[] = []
  let fail = true
  const hit = { trackId: 7, trackName: 'Title 0', artistName: 'A', trackTimeMillis: 200_000, previewUrl: 'p', artworkUrl100: 'x/100x100bb.jpg' }
  const fetch = (async (input: URL) => {
    const country = input.searchParams.get('country')!
    asked.push(country)
    if (fail) {
      fail = false
      return new Response('', { status: 429 })
    }
    return Response.json({ results: country === 'us' && input.searchParams.get('term')!.startsWith('Title 0') ? [hit] : [] })
  }) as typeof globalThis.fetch
  const clips = createClips(store, { fetch, gapMs: 1, retryMs: 1 })
  clips.want(songs.slice(0, 2))
  while (!store.clip('S1')) await new Promise((r) => setTimeout(r, 2))

  assert.deepEqual(asked, ['tr', 'tr', 'us', 'tr', 'us'])
  assert.deepEqual({ ...store.clip('S0') }, { status: 'match', previewUrl: 'p', artworkUrl: 'x/600x600bb.jpg', catalogId: 7, link: null, colour: null })
  assert.equal((await clips.get(songs[1]))?.status, 'none')
  assert.equal(asked.length, 5)
})

test('the list asks for missing links before missing colours', async (t) => {
  const { call, store } = await start(t)
  store.saveClip('S0', cover(0))
  await call('session', { size: 2 })
  await call('decide', { songId: 'S0', decision: 'remove' })
  await call('decide', { songId: 'S1', decision: 'remove' })
  let wanted: Song[] = []
  t.mock.method(noClips, 'want', (list: Song[]) => { wanted = list })
  await call('review')
  assert.equal(wanted[0].id, 'S1')
})

const cover = (n: number) => ({ status: 'match' as const, previewUrl: null, artworkUrl: `cover-${n}`, catalogId: n, link: null })

test('the round as the pages draw it: the marks of the ruler, the heap, the kept records and the next song', async (t) => {
  const { call, store, bridge, app } = await start(t)
  store.saveClip('S1', cover(1))
  store.saveColour('S1', '#aabbcc')
  store.saveClip('S3', cover(3))
  await call('session', { size: 5 })
  await call('decide', { songId: 'S0', decision: 'later' })
  await call('decide', { songId: 'S1', decision: 'remove' })
  await call('decide', { songId: 'S2', decision: 'keep' })
  await call('decide', { songId: 'S3', decision: 'remove' })
  let { body } = await undo(call)

  // S0 waits among the songs to come. The first place without a mark is the card on top.
  const marks = ['remove', 'keep', null, null, null]
  assert.deepEqual([body.marks, queue(body), body.removedIds], [marks, 'S3 S4 S0', ['S1']])
  assert.deepEqual(body.removedDiscs, [{ id: 'S1', artworkUrl: 'cover-1', colour: '#aabbcc' }])
  assert.deepEqual(body.keptDiscs, [{ id: 'S2', artworkUrl: null, colour: null }])

  let home = (await call<HomeView>('home')).body
  assert.deepEqual(home.session, { total: 5, done: 2, removed: 1, marks, next: { id: 'S3', title: 'Title 3', artist: 'A', artworkUrl: 'cover-3', colour: null } })
  assert.deepEqual([home.markedIds, home.markedDiscs], [['S1'], body.removedDiscs])

  // An open song that left the library has no place on the ruler. What was decided stays.
  bridge.songs = songs.filter((s) => s.id !== 'S4')
  await app.refresh()
  ;({ body } = await call('session'))
  assert.deepEqual([body.marks, body.total], [marks.slice(0, 4), 4])

  // A new round starts with an empty heap. The start page still shows every marked song.
  ;({ body } = await call('session', { size: 2 }))
  assert.deepEqual([body.marks, body.removedIds, body.removedDiscs, body.keptDiscs], [[null, null], [], [], []])
  home = (await call<HomeView>('home')).body
  assert.deepEqual([home.markedIds, home.session?.next.id], [['S1'], 'S0'])
  // A finished round is not an open round.
  await call('decide', { songId: 'S0', decision: 'keep' })
  await call('decide', { songId: 'S3', decision: 'keep' })
  assert.equal((await call<HomeView>('home')).body.session, null)
})

test('the other versions of a card come with their covers', async (t) => {
  const { call, store } = await start(t, ':memory:', new FakeBridge([...songs, { ...songs[0], id: 'LIVE', title: 'Title 0 (feat. B)' }]))
  store.saveClip('LIVE', cover(7))
  store.saveColour('LIVE', null)
  const [card, other] = (await call('session', { size: 2 })).body.queue
  assert.deepEqual(card.related.map((r) => [r.id, r.title, r.clip]), [['LIVE', 'Title 0 (feat. B)', { ...cover(7), colour: null }]])
  // Not looked up yet: no cover, and the page shows the row without one.
  assert.deepEqual(other.related, [])
  store.saveClip('S0', cover(0))
  assert.equal((await call('session')).body.queue.find((c) => c.id === 'LIVE'), undefined)
})

test('a choice is counted before a round starts with it', async (t) => {
  const library = songs.map((s, i) => ({ ...s, artist: i < 3 ? 'B' : 'A', genre: i % 2 ? 'Pop' : 'Rock', title: i === 9 ? 'Title 0' : s.title }))
  const { call } = await start(t, ':memory:', new FakeBridge(library))
  const count = async (choice: object) => (await call<{ songs: number }>('count', choice)).body.songs

  assert.deepEqual([await count({}), await count({ artist: 'B' }), await count({ genre: 'Pop' }), await count({ artist: 'B', genre: 'Pop' })], [10, 3, 5, 1])
  // S0 and S9 have one title and two artists.
  assert.deepEqual([await count({ sameTitle: true }), await count({ artist: 'Nobody' }), await count({ group: 'kept' })], [2, 0, 0])
  // Counting starts nothing.
  assert.equal((await call('session')).status, 404)

  // The count is the same list a round would get.
  await call('session', { size: 2, artist: 'B' })
  await call('decide', { songId: 'S0', decision: 'keep' })
  await call('decide', { songId: 'S1', decision: 'remove' })
  assert.deepEqual([await count({ artist: 'B' }), await count({ group: 'kept' }), await count({})], [1, 1, 8])
  assert.equal(queue((await call('session', { artist: 'B' })).body), 'S2')
})

test('the place in Music: only for a song this app started there, and Music is asked once a second at most', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  const { call, bridge } = await start(t)
  let asks = 0
  const position = bridge.position.bind(bridge)
  bridge.position = () => (asks++, position())
  const place = async (ask: Call = call) => (await ask<{ place: Place | null }>('music', { action: 'position' })).body.place

  // Nothing was started here, so Music is not even asked.
  assert.deepEqual([await place(), asks], [null, 0])
  await call('music', { action: 'play', songId: 'S0' })
  assert.deepEqual(await place(), { songId: 'S0', seconds: 66, length: 200, playing: true })

  // Too soon for a new question, also from the other device: the last answer again.
  t.mock.timers.tick(500)
  const { phone } = await pair(call)
  assert.deepEqual([(await place())?.seconds, (await place(phone))?.seconds, asks], [66, 66, 1])
  t.mock.timers.tick(500)
  assert.deepEqual([(await place())?.seconds, asks], [67, 2])

  // A slow answer is waited for: no second question while one is open.
  t.mock.timers.tick(1000)
  let answer = () => {}
  const quick = bridge.position
  bridge.position = async () => (asks++, await new Promise<void>((r) => (answer = r)), position())
  const first = place()
  while (asks < 3) await new Promise((r) => setImmediate(r))
  t.mock.timers.tick(3000)
  const second = place()
  await call('home')
  answer()
  assert.deepEqual([(await first)?.seconds, (await second)?.seconds, asks], [71, 71, 3])
  bridge.position = quick

  // 15 s forward and a pause show at once.
  await call('music', { action: 'skip' })
  assert.equal((await place())?.seconds, 86)
  await call('music', { action: 'toggle' })
  t.mock.timers.tick(5000)
  assert.deepEqual(await place(), { songId: 'S0', seconds: 86, length: 200, playing: false })

  // Music plays another song than the one the app started: its place is not the place of my song.
  await bridge.play('S1', 0)
  t.mock.timers.tick(1000)
  assert.equal(await place(), null)
  // After that, and after the end of a song, Music is left alone.
  asks = 0
  t.mock.timers.tick(1000)
  assert.deepEqual([await place(), asks], [null, 0])
  await call('music', { action: 'play', songId: 'S2', percent: 0 })
  t.mock.timers.tick(199_000)
  assert.equal((await place())?.seconds, 199)
  t.mock.timers.tick(2000)
  assert.deepEqual([await place(), asks], [null, 2])
  t.mock.timers.tick(2000)
  assert.deepEqual([await place(), asks], [null, 2])

  // Pause from the app ends it too. A failed question is an error, not a place.
  await call('music', { action: 'play', songId: 'S3' })
  bridge.position = async () => { throw new MusicError('Music did not answer in time.') }
  assert.equal((await call('music', { action: 'position' })).status, 502)
  await call('music', { action: 'pause' })
  assert.equal(await place(), null)
})

test('a deletion never asks Music for the place of a song', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cleaner-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { call, bridge } = await start(t, join(dir, 'app.db'))
  let asks = 0
  const position = bridge.position.bind(bridge)
  bridge.position = () => (asks++, position())
  await call('session', { size: 3 })
  await call('decide', { songId: 'S0', decision: 'remove' })
  await call('settings', { realDeletion: true })

  const find = bridge.find.bind(bridge)
  let go = () => {}
  const held = new Promise<void>((r) => (go = r))
  bridge.find = async (id) => (await held, find(id))
  // Released also when a check fails, or the run would wait forever.
  t.after(go)
  await call('run', { songIds: ['S0'], real: true })
  // The swipe page on the phone can still play a song in the meantime.
  assert.equal((await call('music', { action: 'play', songId: 'S1' })).status, 200)
  assert.deepEqual((await call<{ place: Place | null }>('music', { action: 'position' })).body, { place: null })
  assert.equal(asks, 0)
  go()
  assert.equal((await finished(call)).status, 'done')
  assert.equal((await call<{ place: Place | null }>('music', { action: 'position' })).body.place?.songId, 'S1')
})
