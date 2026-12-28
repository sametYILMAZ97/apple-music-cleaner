import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { cancelBatch, lastVersions, runBatch, type Report } from './batch.ts'
import type { createClips } from './clips.ts'
import type { Clip, Store } from './db.ts'
import { buildDeck, indexLibrary, replay, type DeckFilter, type DeckGroup } from './deck.ts'
import { MusicError, type MusicBridge, type Song } from './music.ts'
import { createPhone } from './phone.ts'
import type { SeedSong } from './seed.ts'

export type Card = Song & { group: string; likedOn: SeedSong['likedOn'] | null; related: Song[]; clip: Clip | null }
export type SessionView = {
  total: number
  done: number
  /** Removed in this session. The rest of `done` was kept. */
  removed: number
  marked: number
  last: { songId: string; decision: string } | null
  /** The next cards. Not all of them, because every swipe sends them again. */
  queue: Card[]
  /** Songs for another round with the same choice. Only counted when this round is finished. */
  more: number
}
export type ReviewSong = Song & { clip: Clip | null; trusted: boolean; lastVersion: boolean }
/** `noLinkYet` songs are still being looked up. Their link would be missing in the backup. */
export type ReviewView = { songs: ReviewSong[]; limit: number; real: boolean; noLinkYet: number }
export type RunView = Report & { stopping: boolean }
export type HomeView = {
  problem: string | null
  smaller: { before: number; now: number } | null
  songs: number
  left: Record<string, number>
  /** Decided songs from the groups I check first. Deleted ones count too. */
  checked: number
  kept: number
  marked: number
  deleted: number
  /** How long I need for one song. */
  secondsPerSong: number
  session: { total: number; done: number } | null
  realDeletion: boolean
  /** The address with the secret token while phone mode is on. */
  phoneUrl: string | null
  /** A deletion that runs now or stopped before its end. */
  deletion: { running: boolean; left: number; total: number; problem: string | null } | null
  artists: string[]
  genres: string[]
}

export type Device = 'mac' | 'phone'

/** All the phone may do. Everything else, above all deleting, needs the Mac. */
const PHONE_ROUTES = new Set([
  'GET /api/home',
  'GET /api/session',
  'GET /api/events',
  'POST /api/session',
  'POST /api/decide',
  'POST /api/undo',
  'POST /api/clip',
  'POST /api/music',
])

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Above this I have to type the number. */
const LIMIT = 200
const GROUPS: DeckGroup[] = ['new', 'check', 'other', 'trusted', 'reviewed', 'kept']
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

type Deps = { store: Store; bridge: MusicBridge; seed: SeedSong[]; clips: ReturnType<typeof createClips>; files: Map<string, { type: string; body: Buffer }>; backupRoot: string; phonePort: number; phoneAddress?: () => string | undefined; recheckMs?: number }

export function createApp({ store, bridge, seed, clips, files, backupRoot, phonePort, phoneAddress, recheckMs = 5 * 60_000 }: Deps) {
  let library = indexLibrary(store.songs(), seed)
  let problem: string | null = null
  let smaller: HomeView['smaller'] = null
  let playing = new AbortController()
  let running = false
  let stopping = false
  let recheck: NodeJS.Timeout | undefined
  /** The choice of the last round. After a restart the next round uses the normal order. */
  let round: { filter: DeckFilter; size: number } = { filter: {}, size: 50 }
  store.markInterrupted()
  const phone = createPhone(handler('phone'), phonePort, phoneAddress)

  /** Open pages on both devices. They ask for the new state when something changes. */
  const listeners = new Set<ServerResponse>()
  const changed = () => listeners.forEach((l) => l.write('data:\n\n'))

  /** Keeps the last good snapshot when Music fails or suddenly shows far fewer songs. */
  async function refresh(acceptSmaller = false) {
    problem = null
    smaller = null
    try {
      const songs = await bridge.readLibrary()
      const before = library.songs.length
      if (!acceptSmaller && songs.length < before * 0.8) {
        smaller = { before, now: songs.length }
      } else {
        store.replaceSongs(songs)
        library = indexLibrary(songs, seed)
      }
    } catch (err) {
      if (!(err instanceof MusicError)) throw err
      problem = err.message
    }
    prepare()
    changed()
  }

  function session() {
    const saved = store.lastSession()
    if (!saved) return undefined
    const { queue, done, removed, lastRow } = replay(saved.songIds, saved.rows)
    // A song can leave the library while the app is open.
    const songs = queue.flatMap((id) => library.byId.get(id) ?? [])
    // Undo can't bring back a song that is already deleted.
    return { id: saved.id, songs, done, removed, total: done + songs.length, lastRow: lastRow && library.byId.has(lastRow.songId) ? lastRow : undefined }
  }

  /** Looks up previews before the cards are shown. */
  function prepare() {
    const open = session()?.songs
    // Marked songs come last. The backup needs their links.
    clips.want([...(open?.length ? open : buildDeck(library, store.verdicts()).slice(0, 10)), ...marked()])
  }

  function marked(): Song[] {
    const verdicts = store.verdicts()
    return library.songs.filter((s) => verdicts.get(s.id) === 'remove')
  }

  function reviewView(): ReviewView {
    const songs = marked()
    const last = lastVersions(library, songs)
    return {
      limit: LIMIT,
      real: store.realDeletion(),
      noLinkYet: songs.filter((s) => !store.clip(s.id)).length,
      songs: songs.map((s) => ({
        ...s,
        clip: store.clip(s.id) ?? null,
        trusted: library.group(s.id) === 'trusted',
        lastVersion: last.has(s.id),
      })),
    }
  }

  function sessionView(): SessionView {
    const s = session()
    if (!s) throw new HttpError(404, 'There is no session yet.')
    return {
      total: s.total,
      done: s.done,
      removed: s.removed,
      marked: marked().length,
      // Kept songs would come back forever.
      more: s.songs.length || round.filter.group === 'kept' ? 0 : Math.min(round.size, buildDeck(library, store.verdicts(), round.filter).length),
      last: s.lastRow ? { songId: s.lastRow.songId, decision: s.lastRow.decision } : null,
      queue: s.songs.slice(0, 50).map((song) => ({
        ...song,
        group: library.group(song.id),
        likedOn: library.seedById.get(song.id)?.likedOn ?? null,
        related: library.related(song),
        clip: store.clip(song.id) ?? null,
      })),
    }
  }

  function deletion(): HomeView['deletion'] {
    const id = store.unfinishedBatch()
    if (id === undefined) return null
    const { items, problem } = store.report(id)
    return { running, problem, total: items.length, left: items.filter((i) => i.state === 'planned' || i.state === 'unstarred').length }
  }

  function runView(id = store.lastBatch()): RunView {
    if (id === undefined) throw new HttpError(404, 'There was no run yet.')
    return { ...store.report(id), stopping: stopping && running }
  }

  /**
   * iCloud can put deleted songs back a few minutes later. Reading again shows them in the review list. It deletes nothing.
   * shortcut: one look only, a song that returns later is seen at the next start. Look more often if that happens.
   */
  function recheckLater() {
    clearTimeout(recheck)
    recheck = setTimeout(() => (running ? recheckLater() : refresh().catch(console.error)), recheckMs).unref()
  }

  /** Runs in the background, so closing the browser tab does not stop it. */
  function startRun(id: number): RunView {
    running = true
    stopping = false
    playing.abort()
    runBatch(id, { store, bridge, backupRoot, stopped: () => stopping })
      .then((report) => {
        if (!report.dry && report.items.some((i) => i.state === 'deleted')) recheckLater()
        // A finished deletion explains why the library is smaller.
        return refresh(!report.dry && report.status === 'done' && !report.problem)
      })
      .catch(console.error)
      .finally(() => (running = false))
    return runView(id)
  }

  function idle() {
    if (running) throw new HttpError(409, 'A run is already in progress.')
  }

  function unfinished(): number {
    idle()
    const id = store.unfinishedBatch()
    if (id === undefined) throw new HttpError(404, 'There is no stopped deletion.')
    return id
  }

  function homeView(): HomeView {
    const verdicts = store.verdicts()
    const s = session()
    const left: Record<string, number> = {}
    for (const song of library.songs) {
      if (!verdicts.has(song.id)) left[library.group(song.id)] = (left[library.group(song.id)] ?? 0) + 1
    }
    const names = (key: 'artist' | 'genre') =>
      [...new Set(library.songs.map((x) => x[key]))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'))
    return {
      problem,
      smaller,
      songs: library.songs.length,
      left,
      checked: [...verdicts.keys()].filter((id) => ['new', 'check', 'other'].includes(library.group(id))).length,
      kept: library.songs.filter((x) => verdicts.get(x.id) === 'keep').length,
      marked: marked().length,
      deleted: store.deletedCount(),
      secondsPerSong: store.swipeSeconds() ?? 8,
      session: s?.songs.length ? { total: s.total, done: s.done } : null,
      realDeletion: store.realDeletion(),
      phoneUrl: phone.url(),
      deletion: deletion(),
      artists: names('artist'),
      genres: names('genre'),
    }
  }

  function song(id: unknown): Song {
    const found = library.byId.get(String(id))
    if (!found) throw new HttpError(404, 'This song is not in the library any more.')
    return found
  }

  const routes: Record<string, (body: Record<string, unknown>, device: Device) => unknown> = {
    'GET /api/home': homeView,
    'GET /api/session': sessionView,

    async 'POST /api/refresh'(body) {
      await refresh(body.acceptSmaller === true)
      return homeView()
    },

    'POST /api/session'(body) {
      const filter: DeckFilter = body.again === true ? round.filter : {
        group: GROUPS.find((g) => g === body.group),
        artist: text(body.artist),
        genre: text(body.genre),
        sameTitle: body.sameTitle === true,
      }
      const size = body.again === true ? round.size : Number(body.size ?? 50)
      if (!Number.isInteger(size) || size < 1 || size > 2000) throw new HttpError(400, 'Choose between 1 and 2000 songs.')
      const deck = buildDeck(library, store.verdicts(), filter).slice(0, size)
      if (!deck.length) throw new HttpError(404, 'There are no songs left for this choice.')
      round = { filter, size }
      store.createSession(deck.map((s) => s.id))
      prepare()
      changed()
      return sessionView()
    },

    'POST /api/decide'({ songId, decision }, device) {
      if (decision !== 'keep' && decision !== 'remove' && decision !== 'later') throw new HttpError(400, 'Unknown decision.')
      const s = session()
      // Only the card on top can be decided, so a double swipe never hits the next song.
      if (!s?.songs.length || s.songs[0].id !== songId) throw new HttpError(409, 'This card was already decided.')
      store.addDecision(s.id, s.songs[0].id, decision, device)
      prepare()
      changed()
      return sessionView()
    },

    'POST /api/undo'({ songId }, device) {
      const s = session()
      if (!s?.lastRow) throw new HttpError(409, 'Nothing to undo.')
      if (songId !== s.lastRow.songId) throw new HttpError(409, 'The last step changed on the other device.')
      store.addDecision(s.id, s.lastRow.songId, 'undo', device, s.lastRow.id)
      prepare()
      changed()
      return sessionView()
    },

    'GET /api/review'() {
      const view = reviewView()
      clips.want(view.songs)
      return view
    },

    'POST /api/review'({ songId, remove }) {
      const { id } = song(songId)
      if (typeof remove !== 'boolean') throw new HttpError(400, 'Unknown decision.')
      if (!store.verdicts().has(id)) throw new HttpError(409, 'This song is not on the review list any more.')
      store.addReviewDecision(id, remove ? 'remove' : 'keep', 'mac')
      changed()
      return reviewView()
    },

    'POST /api/settings'({ realDeletion }) {
      if (typeof realDeletion !== 'boolean') throw new HttpError(400, 'Unknown setting.')
      idle()
      store.setRealDeletion(realDeletion)
      return homeView()
    },

    async 'POST /api/phone'({ on }) {
      if (on === true) {
        await phone.start().catch((err: NodeJS.ErrnoException) => {
          throw new HttpError(500, err.code === 'EADDRINUSE' ? `Port ${phonePort} is used by another program.` : err.message)
        })
      } else phone.stop()
      return homeView()
    },

    'GET /api/run': () => runView(),

    'POST /api/run'({ songIds, typed, real }) {
      idle()
      if (store.unfinishedBatch() !== undefined) throw new HttpError(409, 'An earlier deletion is not finished. Continue or cancel it on the start page.')
      // An old tab must never delete when its button said "Dry run".
      if (real !== store.realDeletion()) throw new HttpError(409, 'The deletion setting changed. Check the list again.')
      const songs = marked()
      // The list I confirmed must be exactly the list on the server.
      const confirmed = new Set(Array.isArray(songIds) ? songIds : [])
      if (!songs.length || confirmed.size !== songs.length || !songs.every((s) => confirmed.has(s.id))) {
        throw new HttpError(409, 'The list changed. Check it again.')
      }
      if (songs.length > LIMIT && typed !== songs.length) throw new HttpError(400, `Type ${songs.length} to confirm.`)
      return startRun(store.createBatch(songs, !real))
    },

    'POST /api/run/continue'() {
      const id = unfinished()
      if (!store.realDeletion()) throw new HttpError(409, 'Deleting is off. Turn on "Allow deleting" on the start page first.')
      return startRun(id)
    },

    'POST /api/run/stop'() {
      stopping = running
      return runView()
    },

    async 'POST /api/run/cancel'() {
      const id = unfinished()
      running = true
      try {
        await cancelBatch(id, { store, bridge })
      } finally {
        running = false
      }
      await refresh()
      return homeView()
    },

    async 'POST /api/clip'({ songId }) {
      return { clip: (await clips.get(song(songId))) ?? null }
    },

    async 'POST /api/music'({ action, songId, percent }) {
      if (action === 'play') {
        const target = song(songId)
        playing.abort()
        if (target.cloudStatus === 'no longer available') throw new HttpError(404, 'Apple Music does not have this song any more.')
        playing = new AbortController()
        await bridge.play(target.id, percent === 0 ? 0 : 33, playing.signal)
      } else if (action === 'pause') {
        playing.abort()
        await bridge.pause()
      } else if (action === 'toggle') await bridge.toggle()
      else if (action === 'skip') await bridge.skip(15)
      else throw new HttpError(400, 'Unknown action.')
      return {}
    },
  }

  async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 100_000) throw new HttpError(413, 'Request is too big.')
    }
    try {
      const body = JSON.parse(raw || '{}')
      if (body && typeof body === 'object') return body
    } catch {}
    throw new HttpError(400, 'Request is not valid JSON.')
  }

  function handler(device: Device): RequestListener {
    return (req, res) => void handle(device, req, res)
  }

  async function handle(device: Device, req: IncomingMessage, res: ServerResponse) {
    const send = (status: number, body: unknown) =>
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body))
    try {
      // Stops other websites from reaching this server through my browser.
      const host = req.headers.host ?? ''
      // phone.ts has already checked the host and the token of the phone.
      if (device === 'mac' && !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new HttpError(403, 'Unknown host.')
      if (req.headers.origin && req.headers.origin !== `http://${host}`) throw new HttpError(403, 'Unknown origin.')

      const path = (req.url ?? '/').split('?')[0]
      const route = `${req.method} ${path}`
      if (device === 'phone' && path.startsWith('/api/') && !PHONE_ROUTES.has(route)) throw new HttpError(403, 'Only the Mac can do this.')
      if (route === 'GET /api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write('retry: 2000\n\n')
        listeners.add(res)
        res.on('close', () => listeners.delete(res))
        return
      }
      if (Object.hasOwn(routes, route)) return send(200, await routes[route](req.method === 'POST' ? await readBody(req) : {}, device))

      const file = req.method === 'GET' ? files.get(path === '/' ? '/index.html' : path) : undefined
      if (!file) throw new HttpError(404, 'Not found.')
      res.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-cache' }).end(file.body)
    } catch (err) {
      if (err instanceof HttpError) return send(err.status, { error: err.message })
      if (err instanceof MusicError) return send(502, { error: err.message })
      if (err instanceof Error && err.name === 'AbortError') return send(409, { error: 'Stopped.' })
      console.error(err)
      send(500, { error: 'Something went wrong. The terminal shows the details.' })
    }
  }

  return { handle: handler('mac'), refresh, stopPhone: phone.stop }
}
