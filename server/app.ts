import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { cancelBatch, lastVersions, runBatch, type Report } from './batch.ts'
import type { createClips } from './clips.ts'
import type { Clip, Store } from './db.ts'
import { buildDeck, indexLibrary, replay, type DeckFilter, type DeckGroup } from './deck.ts'
import { MusicError, type MusicBridge, type Place, type Song } from './music.ts'
import { createPhone } from './phone.ts'
import type { SeedSong } from './seed.ts'

/** What a record on a heap or among the kept ones needs: the cover for its label, and the colour of the song. */
export type Disc = { id: string; artworkUrl: string | null; colour: string | null }
export type Mark = 'keep' | 'remove' | null
/** Another version of a song. Its clip has the cover. */
export type Related = Song & { clip: Clip | null }
export type Card = Song & { group: string; likedOn: SeedSong['likedOn'] | null; related: Related[]; clip: Clip | null }
export type SessionView = {
  total: number
  done: number
  /** Removed in this session. The rest of `done` was kept. */
  removed: number
  /**
   * One entry for each song of the round, for its ruler: first the decisions in the order I made them, then null for
   * each song to come. So the first null is the song of now, and a song set to "later" is among the last ones.
   */
  marks: Mark[]
  /** Removed in this round, the oldest first. The heap is built from these. */
  removedIds: string[]
  /** The same songs as `removedIds`, as records. */
  removedDiscs: Disc[]
  /** Kept in this round, the oldest first. */
  keptDiscs: Disc[]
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
  /** The open round. `next` is the song on top. */
  session: { total: number; done: number; removed: number; marks: Mark[]; next: Disc & { title: string; artist: string } } | null
  /** All marked songs. The heap of the start page is built from these. */
  markedIds: string[]
  /** The same songs as `markedIds`, as records. */
  markedDiscs: Disc[]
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
  // Only counts.
  'POST /api/count',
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
  /** The song this app started in Music. Only while there is one, Music is asked where it is. */
  let inMusic: string | null = null
  /** The last answer of Music about its place, and when I asked. */
  let read: { at: number; open: boolean; place: Promise<Place | null> } | undefined
  /** The choice of the last round. After a restart the next round uses the normal order. */
  let round: { filter: DeckFilter; size: number } = { filter: {}, size: 50 }
  store.markInterrupted()
  const phone = createPhone(handler('phone'), phonePort, phoneAddress)

  /** Open pages on both devices. They ask for the new state when something changes. */
  const listeners = new Set<ServerResponse>()
  const changed = () => listeners.forEach((l) => l.write('data:\n\n'))
  // Clips from before the app knew colours get theirs later. Only the next cards are in view.
  clips.onColour((id) => session()?.songs.slice(0, 3).some((s) => s.id === id) && changed())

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
    const { queue, done, removed, lastRow, marks, removedIds, keptIds } = replay(saved.songIds, saved.rows)
    // A song can leave the library while the app is open.
    const songs = queue.flatMap((id) => library.byId.get(id) ?? [])
    return {
      id: saved.id,
      songs,
      done,
      removed,
      total: done + songs.length,
      // Undo can't bring back a song that is already deleted.
      lastRow: lastRow && library.byId.has(lastRow.songId) ? lastRow : undefined,
      marks: [...marks, ...songs.map(() => null)] as Mark[],
      removedIds,
      keptIds,
    }
  }

  /** The cover and the colour stay known after the song is deleted. */
  function disc(id: string): Disc {
    const clip = store.clip(id)
    return { id, artworkUrl: clip?.artworkUrl ?? null, colour: clip?.colour ?? null }
  }

  /** Looks up previews before the cards are shown. */
  function prepare() {
    const open = session()?.songs
    const cards = open?.length ? open : buildDeck(library, store.verdicts()).slice(0, 10)
    const top = cards.slice(0, 3)
    // The other versions of the next cards show their covers. Marked songs come last. The backup needs their links.
    clips.want([...top, ...top.flatMap((s) => library.related(s).slice(0, 2)), ...cards, ...marked()])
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
      marks: s.marks,
      removedIds: s.removedIds,
      removedDiscs: s.removedIds.map(disc),
      keptDiscs: s.keptIds.map(disc),
      marked: marked().length,
      // Kept songs would come back forever.
      more: s.songs.length || round.filter.group === 'kept' ? 0 : Math.min(round.size, buildDeck(library, store.verdicts(), round.filter).length),
      last: s.lastRow ? { songId: s.lastRow.songId, decision: s.lastRow.decision } : null,
      queue: s.songs.slice(0, 50).map((song) => ({
        ...song,
        group: library.group(song.id),
        likedOn: library.seedById.get(song.id)?.likedOn ?? null,
        related: library.related(song).map((r) => ({ ...r, clip: store.clip(r.id) ?? null })),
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
    inMusic = null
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
    const markedIds = marked().map((x) => x.id)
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
      marked: markedIds.length,
      deleted: store.deletedCount(),
      secondsPerSong: store.swipeSeconds() ?? 8,
      session: s?.songs.length
        ? { total: s.total, done: s.done, removed: s.removed, marks: s.marks, next: { ...disc(s.songs[0].id), title: s.songs[0].title, artist: s.songs[0].artist } }
        : null,
      markedIds,
      markedDiscs: markedIds.map(disc),
      realDeletion: store.realDeletion(),
      phoneUrl: phone.url(),
      deletion: deletion(),
      artists: names('artist'),
      genres: names('genre'),
    }
  }

  /** The choice of songs on the start page. */
  const filterOf = (body: Record<string, unknown>): DeckFilter => ({
    group: GROUPS.find((g) => g === body.group),
    artist: text(body.artist),
    genre: text(body.genre),
    sameTitle: body.sameTitle === true,
  })

  /**
   * Where the song is that this app started in Music. Null when it does not play there any more.
   * Only reads. Music is asked once a second at most, also when two devices ask.
   */
  function where(): Promise<Place | null> {
    const started = inMusic
    if (!started || running) return Promise.resolve(null)
    // A slow answer is waited for, not asked for again.
    if (read && (read.open || Date.now() - read.at < 900)) return read.place
    const place = bridge.position().then((found) => {
      // Music plays something else, or nothing: the place of my song is not known.
      if (found?.songId === started) return found
      if (inMusic === started) inMusic = null
      return null
    })
    const mine = { at: Date.now(), open: true, place }
    read = mine
    const answered = () => void (mine.open = false)
    place.then(answered, answered)
    return place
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
      const filter = body.again === true ? round.filter : filterOf(body)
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

    /** How many songs a choice has, before a round is started with it. */
    'POST /api/count': (body) => ({ songs: buildDeck(library, store.verdicts(), filterOf(body)).length }),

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
      // A missing link counts for the backup, a missing colour does not. So the links come first.
      clips.want([...view.songs.filter((s) => !s.clip), ...view.songs])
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
      if (action === 'position') return { place: await where() }
      // The place changes with each of these, so the next question goes to Music again.
      read = undefined
      if (action === 'play') {
        const target = song(songId)
        playing.abort()
        inMusic = null
        if (target.cloudStatus === 'no longer available') throw new HttpError(404, 'Apple Music does not have this song any more.')
        playing = new AbortController()
        await bridge.play(target.id, percent === 0 ? 0 : 33, playing.signal)
        inMusic = target.id
      } else if (action === 'pause') {
        playing.abort()
        inMusic = null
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
