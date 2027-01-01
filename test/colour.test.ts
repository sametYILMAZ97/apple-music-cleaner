import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { createClips } from '../server/clips.ts'
import { pngPixels, songColour } from '../server/colour.ts'
import { openStore } from '../server/db.ts'
import type { Song } from '../server/music.ts'

type Rgb = [number, number, number]
const fill = (n: number, colour: Rgb) => Array.from({ length: n }, () => colour).flat()
const colour = (...parts: number[][]) => songColour(new Uint8Array(parts.flat()))

/** A PNG file without checksums. The reader does not look at them. */
function png(width: number, kind: number, lines: number[][], palette?: number[], depth = 8) {
  const chunk = (name: string, body: Uint8Array) => {
    const size = Buffer.alloc(4)
    size.writeUInt32BE(body.length)
    return Buffer.concat([size, Buffer.from(name), body, Buffer.alloc(4)])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(lines.length, 4)
  head.set([depth, kind], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []),
    chunk('IDAT', deflateSync(Buffer.from(lines.flat()))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

test('the colour of a cover is its main strong colour, as it is', () => {
  // Nothing is made lighter or turned away: also not pale, dark, red or blue.
  for (const [hex, name] of [['#f5b81f', 'yellow'], ['#ec4526', 'red'], ['#2340e0', 'blue'], ['#0a3219', 'dark green'], ['#f3d3d9', 'pale pink'], ['#00ff00', 'green']]) {
    assert.equal(colour(fill(256, rgb(hex) as Rgb)), hex, name)
  }
  // The strongest group wins, not the biggest grey area and not a smaller strong one.
  assert.equal(colour(fill(150, [20, 20, 20]), fill(80, [245, 184, 31]), fill(20, [60, 160, 100])), '#f5b81f')
  // Red lies on both sides of hue 0 in its group, and is one colour.
  const [r, g, b] = rgb(colour(fill(128, [230, 30, 60]), fill(128, [230, 30, 110]))!)
  assert.ok(r > 200 && g < 60 && b > 60 && b < 110, `${[r, g, b]}`)
  // A dull shade around a strong colour does not make it muddy.
  assert.ok(rgb(colour(fill(128, [236, 69, 38]), fill(128, [70, 45, 40]))!)[0] > 190)
})

test('a cover with no colour gives none', () => {
  assert.equal(colour(fill(256, [128, 128, 128])), null)
  assert.equal(colour(fill(256, [0, 0, 0])), null)
  // Black with a little noise in it is still black.
  assert.equal(colour(fill(200, [12, 3, 6]), fill(56, [240, 240, 238])), null)
  assert.equal(colour([]), null)
  assert.equal(colour(fill(250, [128, 128, 128]), fill(6, [245, 184, 31])), null)
})

test('colours from an older rule are forgotten once, and nothing else', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'colours-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'app.db')
  const clip = { status: 'match' as const, previewUrl: 'p', artworkUrl: 'https://is1-ssl.mzstatic.com/a/600x600bb.jpg', catalogId: 1, link: 'l' }
  let store = openStore(path)
  store.saveClip('A', clip)
  store.saveColour('A', '#aabbcc')
  store.setRealDeletion(true)
  store.close()
  // Opened again with the same rule: the colour stays.
  store = openStore(path)
  assert.equal(store.clip('A')?.colour, '#aabbcc')
  store.close()

  // A database from before the rule had a number.
  const db = new DatabaseSync(path)
  db.exec("DELETE FROM settings WHERE key = 'colourRule'")
  db.close()
  store = openStore(path)
  assert.deepEqual({ ...store.clip('A') }, { ...clip, colour: null })
  assert.ok(store.colourMissing('A'))
  assert.ok(store.realDeletion())
  store.saveColour('A', '#112233')
  store.close()
  store = openStore(path)
  assert.equal(store.clip('A')?.colour, '#112233')
  store.close()
})

test('many missing colours are asked for one by one, with a gap', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  const songs = Array.from({ length: 5 }, (_, i): Song => ({ id: `S${i}`, title: 'T', artist: 'X', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: '' }))
  for (const s of songs) store.saveClip(s.id, { status: 'match', previewUrl: null, artworkUrl: `https://is1-ssl.mzstatic.com/${s.id}/600x600bb.jpg`, catalogId: 1, link: null })
  const at: number[] = []
  let open = 0
  let most = 0
  const fakeFetch = async () => {
    at.push(performance.now())
    most = Math.max(most, ++open)
    await new Promise((r) => setTimeout(r, 2))
    open--
    return new Response(null, { status: 404 })
  }
  createClips(store, { fetch: fakeFetch, coverGapMs: 20 }).want(songs)
  while (songs.some((s) => store.colourMissing(s.id))) await new Promise((r) => setTimeout(r, 2))
  // The last gap must end before the store closes.
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(most, 1)
  assert.equal(at.length, 5)
  assert.ok(at[4] - at[0] >= 70, `${at[4] - at[0]} ms`)
})

test('the pixels of a small PNG, with every way a line can be packed', () => {
  // The same two pixels in each line: 10 20 30, 40 50 60.
  const packed = [
    [0, 10, 20, 30, 40, 50, 60],
    [1, 10, 20, 30, 30, 30, 30],
    [2, 0, 0, 0, 0, 0, 0],
    [3, 5, 10, 15, 15, 15, 15],
    [4, 0, 0, 0, 0, 0, 0],
  ]
  assert.deepEqual([...pngPixels(png(2, 2, packed))!], Array(5).fill([10, 20, 30, 40, 50, 60]).flat())
  assert.deepEqual([...pngPixels(png(2, 6, [[0, 1, 2, 3, 255, 4, 5, 6, 0]]))!], [1, 2, 3, 4, 5, 6])
  assert.deepEqual([...pngPixels(png(2, 0, [[0, 7, 8]]))!], [7, 7, 7, 8, 8, 8])
  assert.deepEqual([...pngPixels(png(2, 3, [[0, 1, 0]], [1, 2, 3, 4, 5, 6]))!], [4, 5, 6, 1, 2, 3])

  // Everything else is refused and never throws.
  const good = png(2, 2, packed)
  for (const bad of [Buffer.from('<html>'), Buffer.alloc(0), good.subarray(0, 50), png(2, 2, packed, undefined, 16), png(2, 3, [[0, 1, 0]]), png(2, 2, [[9, 0, 0, 0, 0, 0, 0]]), png(9999, 2, packed)]) {
    assert.equal(pngPixels(bad), undefined)
  }
})

test('covers: only the cover server is asked, old clips get their colour, and trouble is tried again later', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  t.mock.method(console, 'warn', () => {})
  const songs = ['A', 'B', 'C', 'D'].map((id): Song => ({ id, title: id, artist: 'X', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: '' }))
  const clip = (artworkUrl: string) => ({ status: 'match' as const, previewUrl: null, artworkUrl, catalogId: 1, link: null })
  store.saveClip('A', clip('https://is1-ssl.mzstatic.com/a/600x600bb.jpg'))
  store.saveClip('B', clip('https://evil.example/b/600x600bb.jpg'))
  store.saveClip('C', clip('https://is1-ssl.mzstatic.com/c/600x600bb.jpg'))
  const asked: string[] = []
  const told: string[] = []
  let broken = false
  const yellow = png(16, 2, Array.from({ length: 16 }, () => [0, ...fill(16, [245, 184, 31])]))
  const fakeFetch = async (url: URL | string | Request) => {
    asked.push(String(url))
    if (broken) return new Response(null, { status: 503 })
    return String(url).includes('/a/') ? new Response(new Uint8Array(yellow)) : new Response(null, { status: 404 })
  }
  const clips = createClips(store, { fetch: fakeFetch, gapMs: 1, coverGapMs: 1, retryMs: 1 })
  clips.onColour((id) => told.push(id))
  const until = async (done: () => boolean) => { while (!done()) await new Promise((r) => setTimeout(r, 2)) }

  broken = true
  clips.want([songs[0]])
  await until(() => asked.length > 0)
  await new Promise((r) => setTimeout(r, 5))
  // Trouble is not an answer.
  assert.ok(store.colourMissing('A'))
  broken = false
  asked.length = 0
  clips.want(songs.slice(0, 3))
  await until(() => !store.colourMissing('A') && !store.colourMissing('B') && !store.colourMissing('C'))

  assert.deepEqual(asked, ['https://is1-ssl.mzstatic.com/a/16x16bb.png', 'https://is1-ssl.mzstatic.com/c/16x16bb.png'])
  assert.deepEqual([store.clip('A')?.colour, store.clip('B')?.colour, store.clip('C')?.colour], [colour(fill(256, [245, 184, 31])), null, null])
  assert.deepEqual(told, ['A'])
  // Known for good.
  clips.want(songs.slice(0, 3))
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(asked.length, 2)
})

test('previews do not wait for a cover server that has trouble', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  t.mock.method(console, 'warn', () => {})
  const songs = ['A', 'B'].map((id): Song => ({ id, title: id, artist: 'X', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: '' }))
  let covers = 0
  const fakeFetch = async (url: URL | string | Request) => {
    if (String(url).includes('mzstatic')) return covers++, new Response(null, { status: 503 })
    const title = new URL(String(url)).searchParams.get('term')!.split(' ')[0]
    return Response.json({ results: [{ trackId: 1, trackName: title, artistName: 'X', trackTimeMillis: 200_000, previewUrl: 'p', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' }] })
  }
  const clips = createClips(store, { fetch: fakeFetch, gapMs: 1, retryMs: 60_000 })
  clips.want(songs)
  while (!store.clip('B')) await new Promise((r) => setTimeout(r, 2))
  clips.want([])
  await new Promise((r) => setTimeout(r, 20))
  // The second song does not ask again, and its colour is still to be found.
  assert.deepEqual([covers, store.clip('B')?.previewUrl, store.colourMissing('B')], [1, 'p', true])
})

const known = (id: string) => ({ status: 'match' as const, previewUrl: null, artworkUrl: `https://is1-ssl.mzstatic.com/${id}/600x600bb.jpg`, catalogId: 1, link: null })
const five = ['A', 'B', 'C', 'D', 'E'].map((id): Song => ({ id, title: id, artist: 'X', album: '', durationSec: 200, year: 0, genre: '', starred: true, cloudStatus: '' }))
/** True when it came true in time. */
async function soon(done: () => boolean) {
  const end = Date.now() + 2000
  while (!done() && Date.now() < end) await new Promise((r) => setTimeout(r, 2))
  return done()
}

test('after one failed cover the colours go on by themselves', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  t.mock.method(console, 'warn', () => {})
  for (const s of five) store.saveClip(s.id, known(s.id))
  let covers = 0
  createClips(store, { fetch: async () => new Response(null, { status: covers++ ? 404 : 503 }), coverGapMs: 1, retryMs: 20 }).want(five)
  assert.ok(await soon(() => !five.some((s) => store.colourMissing(s.id))))
  // The last gap must end before the store closes.
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(covers, 6)
})

test('while the search refuses, covers go on, and the search is tried again by itself', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  t.mock.method(console, 'warn', () => {})
  const others = five.filter((s) => s.id !== 'B')
  for (const s of others) store.saveClip(s.id, known(s.id))
  let searches = 0
  let refused = true
  const fakeFetch = async (url: URL | string | Request) => {
    if (String(url).includes('mzstatic')) return new Response(null, { status: 404 })
    searches++
    return refused ? new Response(null, { status: 403 }) : Response.json({ results: [] })
  }
  const clips = createClips(store, { fetch: fakeFetch, gapMs: 1, coverGapMs: 1, retryMs: 300 })
  clips.want(five)
  assert.ok(await soon(() => !others.some((s) => store.colourMissing(s.id))))
  assert.equal(searches, 1)
  // A new list does not end the pause, and a page does not wait for it.
  clips.want(five)
  assert.equal(await clips.get(five[1], 60_000), undefined)
  assert.equal(searches, 1)
  refused = false
  assert.ok(await soon(() => !!store.clip('B')))
  await new Promise((r) => setTimeout(r, 20))
  // Once in each country.
  assert.equal(searches, 3)
})
