import { setTimeout as sleep } from 'node:timers/promises'
import type { Clip, Store } from './db.ts'
import { bareTitle, pickMatch, type SearchResult } from './match.ts'
import type { Song } from './music.ts'

const NOT_FOUND: Clip = { status: 'none', previewUrl: null, artworkUrl: null, catalogId: null, link: null }

export function createClips(store: Store, { fetch = globalThis.fetch, gapMs = 3100, retryMs = 30_000 } = {}) {
  let wanted: Song[] = []
  let running = false
  let resting = false
  let waiters: (() => void)[] = []
  const wake = () => {
    waiters.forEach((w) => w())
    waiters = []
  }

  async function search(song: Song, country: string): Promise<Clip | undefined> {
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

  /** One request at a time, with a gap after each. Failures are retried later and never cached. */
  async function run() {
    if (running) return
    running = true
    let failures = 0
    for (let song; (song = wanted.find((s) => !store.clip(s.id))); ) {
      try {
        let clip = await search(song, 'tr')
        if (!clip) {
          await sleep(gapMs)
          clip = await search(song, 'us')
        }
        store.saveClip(song.id, clip ?? NOT_FOUND)
        failures = 0
        wake()
        await sleep(gapMs)
      } catch (err) {
        console.warn(`Preview search paused: ${err instanceof Error ? err.message : err}`)
        resting = true
        wake()
        await sleep(Math.min(retryMs * 2 ** failures++, 600_000))
        resting = false
      }
    }
    running = false
  }

  return {
    /** Looks these songs up in this order. Replaces the earlier list. */
    want(songs: Song[]) {
      wanted = songs
      void run()
    },
    /** Moves one song to the front and waits a moment. Undefined means: not known yet, use Music. */
    async get(song: Song, waitMs = 1200): Promise<Clip | undefined> {
      const known = store.clip(song.id)
      if (known || resting) return known
      wanted = [song, ...wanted.filter((s) => s !== song)]
      void run()
      const deadline = AbortSignal.timeout(waitMs)
      while (!deadline.aborted && !resting && !store.clip(song.id)) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve)
          deadline.addEventListener('abort', () => resolve(), { once: true })
        })
      }
      return store.clip(song.id)
    },
  }
}
