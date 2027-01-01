import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export type Song = {
  id: string
  title: string
  artist: string
  album: string
  durationSec: number
  year: number
  genre: string
  starred: boolean
  cloudStatus: string
}

/** Where the player of Music is. `seconds` is the place in the song, `length` the length that Music knows. */
export type Place = { songId: string; seconds: number; length: number; playing: boolean }

/** The only door to the Music app. */
export interface MusicBridge {
  readLibrary(): Promise<Song[]>
  /** One song by persistent ID, read from Music now. */
  find(id: string): Promise<Pick<Song, 'title' | 'artist' | 'starred'> | null>
  star(id: string): Promise<void>
  unstar(id: string): Promise<void>
  /** Deletes the song from the library, iCloud and my iPhone. There is no undo. Refuses a song that still has its star. */
  delete(id: string): Promise<void>
  /** Resolves when the song is really playing. Stops after this one song. */
  play(id: string, startPercent: number, signal?: AbortSignal): Promise<void>
  pause(): Promise<void>
  toggle(): Promise<void>
  skip(seconds: number): Promise<void>
  /** Only reads. Null when nothing plays: the song ended, or Music is closed. */
  position(): Promise<Place | null>
}

export class MusicError extends Error {
  code: number | undefined
  constructor(message: string, code?: number) {
    super(message)
    this.code = code
  }
}

type Columns = { [K in keyof Omit<Song, 'id'>]: Song[K][] }
export type RawLibrary = { ids: string[]; columns: Columns; idsAfter: string[] }

export function toSongs({ ids, columns, idsAfter }: RawLibrary): Song[] {
  const lists = Object.values(columns)
  if (ids.join() !== idsAfter.join() || lists.some((l) => l.length !== ids.length)) {
    throw new MusicError('The library changed while I was reading it. Wait for the sync to finish and try again.')
  }
  if (ids.length === 0) throw new MusicError('Music returned an empty library. It may still be loading.')
  if (new Set(ids).size !== ids.length) throw new MusicError('Music returned the same song ID twice.')
  return ids.map((id, i) => ({
    id,
    title: columns.title[i],
    artist: columns.artist[i],
    album: columns.album[i],
    durationSec: columns.durationSec[i],
    year: columns.year[i],
    genre: columns.genre[i],
    starred: columns.starred[i],
    cloudStatus: columns.cloudStatus[i],
  }))
}

export function explain(stderr: string): MusicError {
  const code = Number(stderr.match(/\((-\d+)\)\s*$/)?.[1]) || undefined
  if (code === -1743) {
    return new MusicError(
      'macOS blocks access to Music. Turn it on in System Settings → Privacy & Security → Automation → (your terminal app) → Music.',
      code,
    )
  }
  // -600: not running. -609: it closed while I was talking to it.
  if (code === -600 || code === -609) return new MusicError('Music is closed. Open it and try again.', code)
  if (code === -1712) return new MusicError('Music did not answer in time. Check if it shows a dialog.', code)
  // Without the path of my script.
  return new MusicError(stderr.trim().replace(/^.*?execution error: (Error: )*/, '') || 'Music did not answer.', code)
}

/** Runs tasks one at a time. A task aborted while it waits never starts. */
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const result = last.then(() => {
      signal?.throwIfAborted()
      return task()
    })
    last = result.catch(() => {})
    return result
  }
}

export class OsascriptBridge implements MusicBridge {
  #enqueue = createQueue()

  async readLibrary() {
    return toSongs(JSON.parse(await this.#run('read-library.js', [])))
  }

  async find(id: string) {
    return JSON.parse(await this.#run('find-track.js', [id]))
  }

  async star(id: string) {
    await this.#run('edit-track.applescript', ['star', id])
  }
  async unstar(id: string) {
    await this.#run('edit-track.applescript', ['unstar', id])
  }
  async delete(id: string) {
    await this.#run('edit-track.applescript', ['delete', id])
  }

  async play(id: string, startPercent: number, signal?: AbortSignal) {
    await this.#run('player.applescript', ['play', id, String(startPercent)], signal, 15_000)
  }
  async pause() {
    await this.#run('player.applescript', ['pause'])
  }
  async toggle() {
    await this.#run('player.applescript', ['toggle'])
  }
  async skip(seconds: number) {
    await this.#run('player.applescript', ['skip', String(seconds)])
  }
  async position() {
    // Short: the page asks every second, and an old answer is worth nothing.
    return JSON.parse(await this.#run('player-position.js', [], undefined, 5000)) as Place | null
  }

  /** Values go in as arguments, never as script text. */
  #run(script: string, args: string[], signal?: AbortSignal, timeout = 60_000): Promise<string> {
    const path = fileURLToPath(new URL(script, import.meta.url))
    return this.#enqueue(
      () =>
        new Promise((resolve, reject) => {
          execFile('osascript', [path, ...args], { signal, timeout, maxBuffer: 64 * 1024 * 1024 }, (err, out, stderr) => {
            if (!err) return resolve(out)
            if (signal?.aborted) return reject(signal.reason)
            if (err.killed) return reject(new MusicError('Music did not answer in time. Check if it shows a dialog.'))
            reject(explain(stderr))
          })
        }),
      signal,
    )
  }
}

export class FakeBridge implements MusicBridge {
  songs: Song[]
  played: string[] = []
  /** The invented player: where the song was at the time `since`. It runs with the clock, like a real one. */
  #now: { song: Song; seconds: number; since: number; playing: boolean } | null = null
  constructor(songs: Song[]) {
    this.songs = songs
  }
  #seconds() {
    const now = this.#now
    return now ? now.seconds + (now.playing ? (Date.now() - now.since) / 1000 : 0) : 0
  }
  /** Keeps the place and starts to count from now. */
  #set(change: { seconds?: number; playing?: boolean }) {
    if (this.#now) this.#now = { ...this.#now, seconds: this.#seconds(), since: Date.now(), ...change }
  }
  async readLibrary() {
    return structuredClone(this.songs)
  }
  async find(id: string) {
    return this.songs.find((s) => s.id === id) ?? null
  }
  async star(id: string) {
    this.songs.find((s) => s.id === id)!.starred = true
  }
  async unstar(id: string) {
    this.songs.find((s) => s.id === id)!.starred = false
  }
  async delete(id: string) {
    this.songs = this.songs.filter((s) => s.id !== id)
  }
  async play(id: string, startPercent: number) {
    this.played.push(`${id}@${startPercent}`)
    const song = this.songs.find((s) => s.id === id)
    this.#now = song ? { song, seconds: (song.durationSec * startPercent) / 100, since: Date.now(), playing: true } : null
  }
  async pause() {
    this.played.push('pause')
    this.#set({ playing: false })
  }
  async toggle() {
    this.played.push('toggle')
    this.#set({ playing: !this.#now?.playing })
  }
  async skip(seconds: number) {
    this.played.push(`skip ${seconds}`)
    this.#set({ seconds: this.#seconds() + seconds })
  }
  async position() {
    const now = this.#now
    // Music stops at the end of the one song it was asked to play.
    if (!now || this.#seconds() >= now.song.durationSec) return (this.#now = null)
    return { songId: now.song.id, seconds: this.#seconds(), length: now.song.durationSec, playing: now.playing }
  }
}
