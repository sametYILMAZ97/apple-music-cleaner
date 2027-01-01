import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { COLOUR_RULE } from './colour.ts'
import type { Song } from './music.ts'
import type { Report, ReportItem } from './batch.ts'
import type { Decision, DecisionRow } from './deck.ts'

export type Clip = {
  status: 'match' | 'other-length' | 'none'
  previewUrl: string | null
  artworkUrl: string | null
  catalogId: number | null
  link: string | null
  /** The main strong colour of the cover, as it is. The page makes the field from it. Null: not known, or the cover is grey. */
  colour: string | null
}

export type Store = ReturnType<typeof openStore>

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS songs (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, duration_sec REAL NOT NULL,
      year INTEGER NOT NULL, genre TEXT NOT NULL, starred INTEGER NOT NULL, cloud_status TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY, song_ids TEXT NOT NULL, created_at TEXT NOT NULL
    ) STRICT;
    -- Append-only. Undo adds a row that points at the row it cancels.
    CREATE TABLE IF NOT EXISTS decisions (
      id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES sessions(id), song_id TEXT NOT NULL,
      decision TEXT NOT NULL CHECK (decision IN ('keep', 'remove', 'later', 'undo')),
      undoes INTEGER UNIQUE REFERENCES decisions(id), at TEXT NOT NULL, device TEXT NOT NULL,
      CHECK ((decision = 'undo') = (undoes IS NOT NULL))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS clips (
      song_id TEXT PRIMARY KEY, status TEXT NOT NULL, preview_url TEXT, artwork_url TEXT, catalog_id INTEGER, link TEXT, at TEXT NOT NULL
    ) STRICT;
    -- The colour of a cover. An empty text means: looked at, it has none.
    CREATE TABLE IF NOT EXISTS colours (song_id TEXT PRIMARY KEY, colour TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY, dry_run INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('running', 'done', 'stopped')),
      problem TEXT, backup_dir TEXT, count_before INTEGER, count_after INTEGER, created_at TEXT NOT NULL
    ) STRICT;
    -- Title and artist as they were when I confirmed.
    CREATE TABLE IF NOT EXISTS batch_items (
      batch_id INTEGER NOT NULL REFERENCES batches(id), song_id TEXT NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('planned', 'unstarred', 'deleted', 'failed')), note TEXT,
      PRIMARY KEY (batch_id, song_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    -- The last keep or remove of each song that was not undone.
    CREATE VIEW IF NOT EXISTS verdicts AS
      SELECT song_id, decision, max(id) AS decision_id FROM decisions
      WHERE decision IN ('keep', 'remove') AND id NOT IN (SELECT undoes FROM decisions WHERE undoes IS NOT NULL)
      GROUP BY song_id;
  `)

  const now = () => new Date().toISOString()
  const insertSong = db.prepare(
    `INSERT INTO songs VALUES (:id, :title, :artist, :album, :durationSec, :year, :genre, :starred, :cloudStatus)`,
  )
  // Prepared once: a page asks for hundreds of clips at a time.
  const clipOf = db.prepare(
    `SELECT c.status, c.preview_url AS previewUrl, c.artwork_url AS artworkUrl, c.catalog_id AS catalogId, c.link, nullif(k.colour, '') AS colour
     FROM clips c LEFT JOIN colours k ON k.song_id = c.song_id WHERE c.song_id = ?`,
  )
  const noColour = db.prepare('SELECT 1 FROM clips WHERE song_id = ? AND artwork_url IS NOT NULL AND song_id NOT IN (SELECT song_id FROM colours)')

  function transaction<T>(work: () => T): T {
    db.exec('BEGIN')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  // Colours from an older rule are wrong now. They are only forgotten here: clips.ts finds them again when a song comes up.
  if (db.prepare("SELECT value FROM settings WHERE key = 'colourRule'").get()?.value !== String(COLOUR_RULE)) {
    transaction(() => {
      db.exec('DELETE FROM colours')
      db.prepare("INSERT OR REPLACE INTO settings VALUES ('colourRule', ?)").run(String(COLOUR_RULE))
    })
  }

  return {
    songs: () =>
      db
        .prepare(`SELECT id, title, artist, album, duration_sec AS durationSec, year, genre, starred, cloud_status AS cloudStatus FROM songs ORDER BY rowid`)
        .all()
        .map((r) => ({ ...r, starred: r.starred === 1 })) as Song[],

    replaceSongs: (songs: Song[]) =>
      transaction(() => {
        db.exec('DELETE FROM songs')
        for (const s of songs) insertSong.run({ ...s, starred: Number(s.starred) })
      }),

    verdicts: () =>
      new Map(
        db.prepare('SELECT song_id, decision FROM verdicts').all().map((r) => [r.song_id as string, r.decision as 'keep' | 'remove']),
      ),

    createSession: (songIds: string[]) =>
      db.prepare('INSERT INTO sessions (song_ids, created_at) VALUES (?, ?)').run(JSON.stringify(songIds), now()),

    lastSession(): { id: number; songIds: string[]; rows: DecisionRow[] } | undefined {
      const s = db.prepare("SELECT id, song_ids FROM sessions WHERE song_ids <> '[]' ORDER BY id DESC LIMIT 1").get()
      if (!s) return undefined
      const rows = db.prepare('SELECT id, song_id AS songId, decision, undoes FROM decisions WHERE session_id = ? ORDER BY id').all(s.id)
      return { id: s.id as number, songIds: JSON.parse(s.song_ids as string), rows: rows as unknown as DecisionRow[] }
    },

    addDecision: (sessionId: number, songId: string, decision: Decision | 'undo', device: string, undoes: number | null = null) =>
      db
        .prepare('INSERT INTO decisions (session_id, song_id, decision, undoes, at, device) VALUES (?, ?, ?, ?, ?, ?)')
        .run(sessionId, songId, decision, undoes, now(), device),

    /** Ticks on the review screen go in the same log, under one session without cards, so undo in the deck never touches them. */
    addReviewDecision(songId: string, decision: 'keep' | 'remove', device: string) {
      const review = db.prepare("SELECT id FROM sessions WHERE song_ids = '[]'").get()?.id ?? this.createSession([]).lastInsertRowid
      this.addDecision(Number(review), songId, decision, device)
    },

    createBatch: (songs: Song[], dry: boolean) =>
      transaction(() => {
        const id = Number(db.prepare("INSERT INTO batches (dry_run, status, created_at) VALUES (?, 'running', ?)").run(Number(dry), now()).lastInsertRowid)
        const add = db.prepare("INSERT INTO batch_items (batch_id, song_id, title, artist, state) VALUES (?, ?, ?, ?, 'planned')")
        for (const s of songs) add.run(id, s.id, s.title, s.artist)
        return id
      }),

    setItem: (batchId: number, songId: string, state: ReportItem['state'], note: string | null) =>
      db.prepare('UPDATE batch_items SET state = ?, note = ? WHERE batch_id = ? AND song_id = ?').run(state, note, batchId, songId),

    updateBatch(id: number, change: Partial<Pick<Report, 'status' | 'problem' | 'backupDir' | 'countBefore' | 'countAfter'>>) {
      const r = { ...this.report(id), ...change }
      db.prepare('UPDATE batches SET status = ?, problem = ?, backup_dir = ?, count_before = ?, count_after = ? WHERE id = ?').run(
        r.status, r.problem, r.backupDir, r.countBefore, r.countAfter, id,
      )
    },

    report(id: number): Report {
      const b = db
        .prepare('SELECT dry_run, status, problem, backup_dir AS backupDir, count_before AS countBefore, count_after AS countAfter FROM batches WHERE id = ?')
        .get(id)
      if (!b) throw new Error(`There is no batch ${id}.`)
      const { dry_run, ...rest } = b
      const items = db
        .prepare(
          `SELECT i.song_id AS songId, i.title, i.artist, i.state, i.note, c.artwork_url AS artworkUrl, c.link FROM batch_items i
           LEFT JOIN clips c ON c.song_id = i.song_id WHERE i.batch_id = ? ORDER BY i.rowid`,
        )
        .all(id) as unknown as (ReportItem & { link: string | null })[]
      return {
        ...(rest as Omit<Report, 'dry' | 'items' | 'withoutLink'>),
        dry: dry_run === 1,
        withoutLink: items.filter((i) => !i.link).length,
        items: items.map(({ link, ...i }) => i),
      }
    },

    lastBatch: () => db.prepare('SELECT id FROM batches ORDER BY id DESC LIMIT 1').get()?.id as number | undefined,

    /** A real deletion that did not get to its end. */
    unfinishedBatch: () => db.prepare("SELECT id FROM batches WHERE dry_run = 0 AND status <> 'done' ORDER BY id LIMIT 1").get()?.id as number | undefined,

    /** Call at start: nothing can be running yet. */
    markInterrupted: () =>
      db.prepare("UPDATE batches SET status = 'stopped', problem = 'The app closed during the run.' WHERE status = 'running'").run(),

    /** Songs deleted for real. A song that came back does not count. */
    deletedCount: () =>
      db
        .prepare(
          `SELECT count(DISTINCT i.song_id) AS n FROM batch_items i JOIN batches b ON b.id = i.batch_id
           WHERE b.dry_run = 0 AND i.state = 'deleted' AND i.song_id NOT IN (SELECT id FROM songs)`,
        )
        .get()!.n as number,

    /** Seconds between two swipes of the same session. The median, so a break does not count. */
    swipeSeconds(): number | undefined {
      const gaps = db
        .prepare(
          `SELECT gap FROM (
             SELECT (julianday(d.at) - julianday(lag(d.at) OVER (PARTITION BY d.session_id ORDER BY d.id))) * 86400 AS gap
             FROM decisions d JOIN sessions s ON s.id = d.session_id WHERE d.decision <> 'undo' AND s.song_ids <> '[]'
           ) WHERE gap IS NOT NULL ORDER BY gap`,
        )
        .all()
      return gaps.length < 10 ? undefined : (gaps[Math.floor(gaps.length / 2)].gap as number)
    },

    realDeletion: () => db.prepare("SELECT value FROM settings WHERE key = 'realDeletion'").get()?.value === 'on',
    setRealDeletion: (on: boolean) => db.prepare("INSERT OR REPLACE INTO settings VALUES ('realDeletion', ?)").run(on ? 'on' : 'off'),

    clip: (songId: string) => clipOf.get(songId) as Clip | undefined,

    saveClip: (songId: string, c: Omit<Clip, 'colour'>) =>
      db
        .prepare('INSERT OR REPLACE INTO clips VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(songId, c.status, c.previewUrl, c.artworkUrl, c.catalogId, c.link, now()),

    /** A cover that nobody looked at yet. */
    colourMissing: (songId: string) => noColour.get(songId) !== undefined,

    /** Null is an answer too: the cover has no colour, so nobody looks again. */
    saveColour: (songId: string, colour: string | null) => db.prepare('INSERT OR REPLACE INTO colours VALUES (?, ?)').run(songId, colour ?? ''),

    close: () => db.close(),
  }
}
