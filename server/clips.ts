import { setTimeout as sleep } from 'node:timers/promises'
import { pngPixels, songColour } from './colour.ts'
import type { Clip, Store } from './db.ts'
import { bareTitle, pickMatch, type SearchResult } from './match.ts'
import type { Song } from './music.ts'

type Found = Omit<Clip, 'colour'>
const NOT_FOUND: Found = { status: 'none', previewUrl: null, artworkUrl: null, catalogId: null, link: null }

/** A very small copy of the cover is enough for its colour. Only the cover server of Apple is asked. */
function smallCover(artworkUrl: string | null): URL | undefined {
  const small = artworkUrl?.replace(/\/\d+x\d+bb\.\w+$/, '/16x16bb.png')
  if (!small || small === artworkUrl || !URL.canParse(small)) return undefined
  const url = new URL(small)
  return url.protocol === 'https:' && url.hostname.endsWith('.mzstatic.com') ? url : undefined
}

export function createClips(store: Store, { fetch = globalThis.fetch, gapMs = 3100, coverGapMs = 100, retryMs = 30_000 } = {}) {
  let wanted: Song[] = []
  let running = false
  /** The search had trouble. No searches before this time, but colours go on. */
  let searchFrom = 0
  let failures = 0
  /** The cover server had trouble. No colours before this time. */
  let coloursFrom = 0
  let retry: NodeJS.Timeout | undefined
  let waiters: (() => void)[] = []
  let coloured: (songId: string) => void = () => {}
  const wake = () => {
    waiters.forEach((w) => w())
    waiters = []
  }

  async function search(song: Song, country: string): Promise<Found | undefined> {
    const url = new URL('https://itunes.apple.com/search')
    url.search = String(
      new URLSearchParams({ term: `${bareTitle(song.title)} ${song.artist}`, country, media: 'music', entity: 'song', limit: '25' }),
    )
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`iTunes search answered ${res.status}`)
    const match = pickMatch(song, ((await res.json()) as { results: SearchResult[] }).results)
    if (!match) return undefined
    const { result, sameLength } = match
    return {
      status: sameLength ? 'match' : 'other-length',
      previewUrl: result.previewUrl ?? null,
      artworkUrl: result.artworkUrl100?.replace('100x100bb', '600x600bb') ?? null,
      catalogId: result.trackId,
      link: result.trackViewUrl ?? null,
    }
  }

  /**
   * The colour of a cover, worked out here: the page may not read the pixels of a picture from another server.
   * Null: it has none. Undefined: the cover server has trouble. That must not stop the previews, so only the colours wait.
   */
  async function colour(artworkUrl: string | null): Promise<string | null | undefined> {
    const url = smallCover(artworkUrl)
    if (!url) return null
    try {
      // Short: the preview waits for this.
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
      // The server has no such picture. Asking again would not help.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return null
      if (!res.ok) throw new Error(`The cover server answered ${res.status}`)
      const file = new Uint8Array(await res.arrayBuffer())
      const pixels = file.length < 100_000 ? pngPixels(file) : undefined
      return pixels ? songColour(pixels) : null
    } catch (err) {
      console.warn(`Cover colours paused: ${err instanceof Error ? err.message : err}`)
      coloursFrom = Date.now() + retryMs
      return undefined
    }
  }

  /** One request at a time, with a gap after each request. Failures are retried later and never cached. */
  async function run() {
    if (running) return
    running = true
    clearTimeout(retry)
    let now = 0
    const next = () => {
      now = Date.now()
      return wanted.find((s) => (store.clip(s.id) ? now >= coloursFrom && store.colourMissing(s.id) : now >= searchFrom))
    }
    for (let song; (song = next()); ) {
      const known = store.clip(song.id)
      if (known) {
        // A clip with no colour yet, or with one from an older rule. There can be hundreds, so they go one by one with a short gap.
        const found = await colour(known.artworkUrl)
        if (found !== undefined) store.saveColour(song.id, found)
        if (found) coloured(song.id)
        if (smallCover(known.artworkUrl)) await sleep(coverGapMs)
        continue
      }
      try {
        let clip = await search(song, 'tr')
        if (!clip) {
          await sleep(gapMs)
          clip = await search(song, 'us')
        }
        // Both are saved together, so a page that waits for the clip gets its colour too.
        // While the cover server has trouble, the preview does not wait for it. The colour comes later.
        const found = Date.now() < coloursFrom ? undefined : await colour((clip ?? NOT_FOUND).artworkUrl)
        store.saveClip(song.id, clip ?? NOT_FOUND)
        if (found !== undefined) store.saveColour(song.id, found)
        failures = 0
        wake()
        await sleep(gapMs)
      } catch (err) {
        console.warn(`Preview search paused: ${err instanceof Error ? err.message : err}`)
        searchFrom = Date.now() + Math.min(retryMs * 2 ** failures++, 600_000)
        wake()
      }
    }
    running = false
    // Something may still wait for the end of a pause. Nobody else would start it again.
    const pauses = [searchFrom, coloursFrom].filter((from) => from > now)
    if (pauses.length) retry = setTimeout(run, Math.min(...pauses) - Date.now()).unref()
  }

  return {
    /** Calls back when a song that already had its clip gets its colour. */
    onColour(callback: (songId: string) => void) {
      coloured = callback
    },
    /** Looks these songs up in this order. Replaces the earlier list. */
    want(songs: Song[]) {
      wanted = songs
      void run()
    },
    /** Moves one song to the front and waits a moment. Undefined means: not known yet, use Music. */
    async get(song: Song, waitMs = 1200): Promise<Clip | undefined> {
      const known = store.clip(song.id)
      if (known || Date.now() < searchFrom) return known
      wanted = [song, ...wanted.filter((s) => s !== song)]
      void run()
      const deadline = AbortSignal.timeout(waitMs)
      while (!deadline.aborted && Date.now() >= searchFrom && !store.clip(song.id)) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve)
          deadline.addEventListener('abort', () => resolve(), { once: true })
        })
      }
      return store.clip(song.id)
    },
  }
}
