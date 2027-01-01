import assert from 'node:assert/strict'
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

test('the colour of a cover is its main strong colour, light and never red or blue', () => {
  // The strongest group wins, not the biggest grey area.
  const yellow = colour(fill(150, [20, 20, 20]), fill(80, [245, 184, 31]), fill(20, [60, 160, 100]))!
  assert.match(yellow, /^#[0-9a-f]{6}$/)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(yellow.slice(i, i + 2), 16))
  assert.ok(r > g && g > b, yellow)

  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  // Red turns to pink or orange, blue to violet or light blue: these two mean "removed" and "kept".
  for (const taken of [[236, 69, 38], [35, 64, 224]] as Rgb[]) {
    const found = colour(fill(256, taken))!
    assert.ok(Math.min(...rgb(found)) > 90, `${found} is light`)
    assert.ok(Math.hypot(...rgb(found).map((c, i) => c - taken[i])) > 100, `${found} is far from ${taken}`)
  }
  // A dark cover gives a light colour too.
  assert.ok(Math.max(...rgb(colour(fill(256, [10, 50, 25]))!)) > 180)

  // No colour: grey, black, nothing, or a few strong pixels only.
  assert.equal(colour(fill(256, [128, 128, 128])), null)
  assert.equal(colour(fill(256, [0, 0, 0])), null)
  assert.equal(colour([]), null)
  assert.equal(colour(fill(250, [128, 128, 128]), fill(6, [245, 184, 31])), null)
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
  const clips = createClips(store, { fetch: fakeFetch, gapMs: 1, retryMs: 1 })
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
