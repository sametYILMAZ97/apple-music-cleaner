import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Store } from './db.ts'
import type { Library } from './deck.ts'
import { sameArtist } from './match.ts'
import { MusicError, type MusicBridge, type Song } from './music.ts'

export type ReportItem = { songId: string; title: string; artist: string; state: 'planned' | 'unstarred' | 'deleted' | 'failed'; note: string | null; artworkUrl: string | null }
export type Report = {
  dry: boolean
  status: 'running' | 'done' | 'stopped'
  /** Why it stopped, or what is wrong at the end. */
  problem: string | null
  backupDir: string | null
  withoutLink: number
  countBefore: number | null
  countAfter: number | null
  items: ReportItem[]
}

/** After this many songs the whole library is checked. */
const CHUNK = 25

/**
 * Songs of which I had more than one version by the same artist, and none would be left.
 * A song that never had a second version is not listed: that would be a warning on nearly every row.
 */
export function lastVersions(library: Library, marked: Song[]): Set<string> {
  const going = new Set(marked.map((s) => s.id))
  const deleted = [...library.seedById.values()].filter((s) => !library.byId.has(s.id))
  return new Set(
    marked
      .filter((song) => {
        const live = library.related(song).filter((r) => sameArtist(r.artist, song.artist))
        // The seed file links a duplicate to the kept song, but not always the other way round.
        const related = library.seedById.get(song.id)?.related ?? []
        const hadMore = deleted.some((d) => (related.includes(d.id) || d.related.includes(song.id)) && sameArtist(d.artist, song.artist))
        return (live.length > 0 || hadMore) && live.every((r) => going.has(r.id))
      })
      .map((s) => s.id),
  )
}

const csvCell = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`

/** Writes the backup, reads it back and returns its folder. Throws if anything is wrong. */
export function writeBackup(root: string, songs: Song[], fullLibrary: Song[], store: Store) {
  const dir = join(root, new Date().toISOString().replaceAll(':', '-'))
  mkdirSync(root, { recursive: true })
  mkdirSync(dir)
  const rows = songs.map((s) => {
    const clip = store.clip(s.id)
    return { ...s, catalogId: clip?.catalogId ?? null, link: clip?.link ?? null }
  })
  const columns = ['id', 'title', 'artist', 'album', 'durationSec', 'link'] as const
  const csv = [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n')
  const files = {
    // The BOM makes Excel and Numbers read Turkish and Cyrillic letters correctly.
    'songs.csv': `\uFEFF${csv}\r\n`,
    'songs.json': JSON.stringify(rows, null, 2),
    'library.json': JSON.stringify(fullLibrary, null, 2),
  }
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, { flag: 'wx', flush: true })
    if (readFileSync(join(dir, name), 'utf8') !== content) throw new Error(`${name} was not saved correctly.`)
  }
  return dir
}

/** The whole library before the deletion. Undefined when there is no backup, or its folder is gone. */
function readBackup(dir: string | null): Song[] | undefined {
  const file = dir && join(dir, 'library.json')
  return file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
}

/** True if the app took the star of this song. Without a backup only the saved state tells. */
const lostStar = (item: ReportItem, backup: Song[] | undefined) =>
  backup?.find((s) => s.id === item.songId)?.starred ?? item.state === 'unstarred'

/** Music needs a moment to apply a change. False means it did not happen. */
async function eventually(check: () => Promise<boolean>, waitMs: number) {
  for (const end = Date.now() + waitMs; ; await sleep(Math.min(250, waitMs))) {
    if (await check()) return true
    if (Date.now() >= end) return false
  }
}

type Options = { store: Store; bridge: MusicBridge; backupRoot: string; waitMs?: number; stopped?: () => boolean }

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))
const isOpen = (i: ReportItem) => i.state === 'planned' || i.state === 'unstarred'

/**
 * Runs or continues a saved batch. It only ever looks at songs saved in that batch.
 * A dry run does every step except removing the star and deleting. Stops at the first unexpected result.
 */
export async function runBatch(batchId: number, { store, bridge, backupRoot, waitMs = 5000, stopped = () => false }: Options): Promise<Report> {
  const { dry, items, backupDir } = store.report(batchId)
  const open = items.filter(isOpen)
  store.updateBatch(batchId, { status: 'running', problem: null })

  try {
    const before = await bridge.readLibrary()
    const backup = readBackup(backupDir)
    if (!backup) {
      const ids = new Set(open.map((i) => i.songId))
      try {
        const dir = writeBackup(backupRoot, before.filter((s) => ids.has(s.id)), before, store)
        store.updateBatch(batchId, { backupDir: dir, countBefore: before.length })
      } catch (err) {
        throw new MusicError(`The backup failed, so I stopped. ${message(err)}`)
      }
    }

    /** Everything except the songs deleted here must still be there, with its star. */
    const check = async () => {
      const after = await bridge.readLibrary()
      store.updateBatch(batchId, { countAfter: after.length })
      const deleted = new Set(store.report(batchId).items.flatMap((i) => (i.state === 'deleted' ? i.songId : [])))
      // iCloud can put a deleted song back a few minutes later. It stays marked, so I can delete it again.
      const back = after.filter((s) => deleted.has(s.id))
      for (const s of back) store.setItem(batchId, s.id, 'failed', 'Came back after I deleted it, without its star. It is still in your review list.')
      const others = (list: Song[]) => list.filter((s) => !deleted.has(s.id)).map((s) => `${s.id}${s.starred}`).sort().join()
      if (others(before) !== others(after)) return 'Other songs or stars in the library changed during the run. Check if Music is syncing.'
      return back.length ? `Came back after deleting: ${back.map((s) => `"${s.title}"`).join(', ')}. iCloud probably restored it. No other song changed.` : null
    }

    for (const [index, item] of open.entries()) {
      if (stopped()) throw new MusicError('You stopped the run.')
      if (!dry && index > 0 && index % CHUNK === 0) {
        const problem = await check()
        if (problem) throw new MusicError(problem)
      }

      const set = (state: ReportItem['state'], note: string | null = null) => store.setItem(batchId, item.songId, state, note)
      const found = await bridge.find(item.songId)
      if (!found) {
        // `unstarred` is saved before deleting, so a missing song was deleted right before a crash.
        if (item.state === 'unstarred') set('deleted')
        else set('failed', 'Not in the library any more.')
        continue
      }
      if (found.title !== item.title || found.artist !== item.artist) {
        set('failed', `Music now shows "${found.title}" by ${found.artist}.`)
        continue
      }
      if (store.verdicts().get(item.songId) !== 'remove') {
        // Songs run one by one, so only the first open one can be half done.
        if (index === 0 && !found.starred && lostStar(item, backup)) {
          await bridge.star(item.songId)
          await eventually(async () => (await bridge.find(item.songId))?.starred === true, waitMs)
          // My own change, so the check must expect it.
          for (const s of before) if (s.id === item.songId) s.starred = true
        }
        set('failed', 'You decided to keep this song.')
        continue
      }
      if (dry) continue

      // Star first: deleting a starred song can leave it in Favourite Songs. Each state is saved only after Music confirms it.
      await bridge.unstar(item.songId)
      if (!(await eventually(async () => (await bridge.find(item.songId))?.starred === false, waitMs))) {
        throw new MusicError(`The star of "${item.title}" is still there, so I did not delete it.`)
      }
      set('unstarred')
      await bridge.delete(item.songId)
      if (!(await eventually(async () => !(await bridge.find(item.songId)), waitMs))) {
        throw new MusicError(`"${item.title}" is still in the library after deleting it.`)
      }
      set('deleted')
    }

    store.updateBatch(batchId, { problem: await check(), status: 'done' })
  } catch (err) {
    if (!(err instanceof MusicError)) console.error(err)
    store.updateBatch(batchId, { status: 'stopped', problem: message(err) })
  }
  return store.report(batchId)
}

/** Ends a stopped deletion. A song that already lost its star but was not deleted gets it back. */
export async function cancelBatch(batchId: number, { store, bridge }: Pick<Options, 'store' | 'bridge'>): Promise<Report> {
  const { items, backupDir } = store.report(batchId)
  const open = items.filter(isOpen)
  // Songs run one by one, so only the first open one can be half done.
  const first = open[0]
  if (first) {
    const found = await bridge.find(first.songId)
    if (found && !found.starred && lostStar(first, readBackup(backupDir))) await bridge.star(first.songId)
    if (!found && first.state === 'unstarred') {
      store.setItem(batchId, first.songId, 'deleted', null)
      open.shift()
    }
  }
  for (const item of open) store.setItem(batchId, item.songId, 'failed', 'Cancelled. Not deleted.')
  store.updateBatch(batchId, { status: 'done', problem: null, countAfter: (await bridge.readLibrary()).length })
  return store.report(batchId)
}
