import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ReviewSong, ReviewView, RunView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Icon } from './Icon.tsx'
import * as sound from './sound.ts'

export const count = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`

export function Review({ onExit, onRun }: { onExit: () => void; onRun: () => void }) {
  const [view, setView] = useState<ReviewView | null>(null)
  // Unticked songs stay visible until I leave, so a wrong click is easy to repair.
  const [rows, setRows] = useState<ReviewSong[]>([])
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const now = sound.useSound()

  function show(next: ReviewView) {
    setView(next)
    setRows((old) => {
      const fresh = new Map(next.songs.map((s) => [s.id, s]))
      const known = new Set(old.map((s) => s.id))
      return [...old.map((s) => fresh.get(s.id) ?? { ...s, lastVersion: false }), ...next.songs.filter((s) => !known.has(s.id))]
    })
  }
  const load = (path: string, body?: object) =>
    api<ReviewView>(path, body).then(
      (v) => {
        setError('')
        show(v)
      },
      (err) => setError(message(err)),
    )

  useEffect(() => {
    void load('review')
    return sound.stop
  }, [])

  // Links are found one by one. Ask again until the backup would have them all.
  useEffect(() => {
    if (!view?.noLinkYet) return
    // Never while the dialog is open: the list I confirm must not change under my finger.
    const timer = setInterval(() => dialog.current?.open || load('review'), 3000)
    return () => clearInterval(timer)
  }, [view])

  const real = view?.real ?? false
  const ticked = new Set(view?.songs.map((s) => s.id))
  const n = ticked.size
  const lastVersions = view?.songs.filter((s) => s.lastVersion).length ?? 0
  const trusted = view?.songs.filter((s) => s.trusted).length ?? 0

  async function run(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const typed = Number(new FormData(e.currentTarget).get('typed'))
    dialog.current?.close()
    sound.stop()
    setStarting(true)
    try {
      await api<RunView>('run', { songIds: [...ticked], typed, real })
      onRun()
    } catch (err) {
      await load('review')
      setError(message(err))
      setStarting(false)
    }
  }

  return (
    <main className="review">
      <header>
        <button className="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </button>
        <h1>Marked for deletion</h1>
      </header>
      {error && <p role="alert">{error}</p>}
      {!view && !error && <p>Loading…</p>}
      {view && !rows.length && (
        <section className="empty">
          <Icon name="keep" />
          <h2>Nothing to review</h2>
          <p className="muted">Swipe left on a song to mark it. It then waits here.</p>
          <button className="primary" onClick={onExit}>
            Back to the start page
          </button>
        </section>
      )}
      {rows.length > 0 && <p className="muted">Untick a song to keep it. {real ? 'Real deletion is on. I ask once more before deleting.' : 'This is only a dry run, nothing gets deleted.'}</p>}

      <ul className="songs">
        {rows.map((s) => {
          const playing = now.songId === s.id && now.playing
          return (
            <li key={s.id} className={ticked.has(s.id) ? '' : 'off'}>
              <button className="thumb" onClick={() => sound.toggle(s)} aria-label={`${playing ? 'Pause' : 'Play'} ${s.title} by ${s.artist}`}>
                {s.clip?.artworkUrl && <img src={s.clip.artworkUrl.replace('600x600bb', '120x120bb')} alt="" loading="lazy" />}
                <Icon name={playing ? 'pause' : 'play'} />
              </button>
              <label>
                <span className="text">
                  <b>{s.title}</b>
                  <span>{s.artist}</span>
                  <span className="muted">{s.album}</span>
                  {!ticked.has(s.id) && <span className="kept">✓ Will be kept</span>}
                  {ticked.has(s.id) && s.lastVersion && <span className="warn">⚠ No version of this song will be left</span>}
                  {ticked.has(s.id) && s.trusted && <span className="warn">⚠ Liked on both Spotify and YouTube</span>}
                  {now.songId === s.id && now.note && <span className="muted">{now.note}</span>}
                </span>
                <input
                  type="checkbox"
                  checked={ticked.has(s.id)}
                  disabled={starting}
                  onChange={(e) => load('review', { songId: s.id, remove: e.target.checked })}
                  aria-label={`Delete ${s.title} by ${s.artist}`}
                />
              </label>
            </li>
          )
        })}
      </ul>

      {rows.length > 0 && (
        <footer>
          <button className={real ? 'danger' : 'primary'} disabled={!n || starting} onClick={() => dialog.current?.showModal()}>
            {real ? `Delete ${count(n)}…` : `Dry run for ${count(n)}`}
          </button>
        </footer>
      )}

      <dialog ref={dialog} aria-labelledby="confirm-title">
        <form onSubmit={run}>
          <h2 id="confirm-title">{real ? `Delete ${count(n)} from your library?` : `Dry run for ${count(n)}?`}</h2>
          {real ? (
            <>
              <p className="warn">⚠ This can't be undone. The songs also leave your playlists, iCloud and your iPhone.</p>
              {(lastVersions > 0 || trusted > 0) && (
                <ul>
                  {lastVersions > 0 && <li>{count(lastVersions)}: no other version will be left</li>}
                  {trusted > 0 && <li>{count(trusted)}: liked on both Spotify and YouTube</li>}
                </ul>
              )}
              <p>A backup is saved first. The run takes about {Math.max(1, Math.round((n * 1.2) / 60))} min.</p>
            </>
          ) : (
            <p>This saves a backup and checks every song in Music. It doesn't remove stars and doesn't delete anything.</p>
          )}
          {view && view.noLinkYet > 0 && (
            <p className="warn">
              ⚠ {count(view.noLinkYet)} without an Apple Music link so far. Wait about {Math.ceil((view.noLinkYet * 5) / 60)} min to get the links into the backup.
            </p>
          )}
          {view && n > view.limit && (
            <label>
              This is more than {view.limit} songs. Type {n} to continue.
              <input name="typed" inputMode="numeric" pattern={String(n)} required autoComplete="off" />
            </label>
          )}
          <div className="actions">
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className={real ? 'danger' : 'primary'}>{real ? `Delete ${count(n)}` : `Dry-run ${count(n)}`}</button>
          </div>
        </form>
      </dialog>
    </main>
  )
}
