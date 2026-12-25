import { motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ReviewSong, ReviewView, RunView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Cover } from './Cover.tsx'
import { Icon } from './Icon.tsx'
import * as sound from './sound.ts'
import { Button, Empty, field, Notice, spring } from './ui.tsx'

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
    <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <header className="flex items-center gap-4">
        <Button kind="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">Marked for deletion</h1>
      </header>
      {error && (
        <Notice key={error}>
          <p>{error}</p>
        </Notice>
      )}
      {!view && !error && <p className="text-muted">Loading…</p>}
      {view && !rows.length && (
        <Empty icon="keep" title="Nothing to review">
          <p className="text-muted">Swipe left on a song to mark it. It then waits here.</p>
          <Button kind="primary" className="mt-3" onClick={onExit}>
            Back to the start page
          </Button>
        </Empty>
      )}
      {rows.length > 0 && (
        <p className="text-muted">Untick a song to keep it. {real ? 'Real deletion is on. I ask once more before deleting.' : 'This is only a dry run, nothing gets deleted.'}</p>
      )}

      <ul className="divide-y divide-line">
        {rows.map((s, index) => {
          const playing = now.songId === s.id && now.playing
          const going = ticked.has(s.id)
          return (
            <motion.li
              key={s.id}
              className="flex items-center gap-4 py-2.5"
              // Only the rows on the first screen, so a long list is not slow.
              initial={index < 12 ? { opacity: 0, x: -24 } : false}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...spring, delay: index * 0.03 }}
            >
              <Button
                kind="bare"
                className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg"
                onClick={() => sound.toggle(s)}
                aria-label={`${playing ? 'Pause' : 'Play'} ${s.title} by ${s.artist}`}
              >
                <Cover key={s.clip?.artworkUrl} id={s.id} src={s.clip?.artworkUrl} small playing={playing} className={`transition duration-300 ${going ? 'brightness-60' : 'brightness-60 saturate-0'}`} />
                <Icon name={playing ? 'pause' : 'play'} className="relative size-6" />
              </Button>
              <label className="flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <span className="grid min-w-0 flex-1 text-[0.95rem] leading-snug wrap-anywhere">
                  <b className={`font-semibold line-through transition-colors duration-300 ${going ? 'decoration-transparent' : 'text-muted decoration-current'}`}>{s.title}</b>
                  <span>{s.artist}</span>
                  <span className="text-muted">{s.album}</span>
                  {!going && <span className="text-keep">Will be kept</span>}
                  {going && s.lastVersion && <span className="text-warn">⚠ No version of this song will be left</span>}
                  {going && s.trusted && <span className="text-warn">⚠ Liked on both Spotify and YouTube</span>}
                  {now.songId === s.id && now.note && <span className="text-muted">{now.note}</span>}
                </span>
                <span className="relative mr-1 grid size-7 shrink-0 place-items-center">
                  <input
                    type="checkbox"
                    className="peer absolute inset-0 cursor-pointer appearance-none rounded-lg border-2 border-muted transition-colors checked:border-remove checked:bg-remove"
                    checked={going}
                    disabled={starting}
                    onChange={(e) => load('review', { songId: s.id, remove: e.target.checked })}
                    aria-label={`Delete ${s.title} by ${s.artist}`}
                  />
                  <Icon name="remove" className="pointer-events-none relative size-5 scale-50 stroke-3 text-ink opacity-0 transition duration-200 peer-checked:scale-100 peer-checked:opacity-100" />
                </span>
              </label>
            </motion.li>
          )
        })}
      </ul>

      {rows.length > 0 && (
        <footer className="sticky bottom-0 bg-linear-to-b from-transparent to-ink to-35% pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button kind={real ? 'danger' : 'primary'} className="w-full" disabled={!n || starting} onClick={() => dialog.current?.showModal()}>
            {real ? `Delete ${count(n)}…` : `Dry run for ${count(n)}`}
          </Button>
        </footer>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="confirm-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md scale-95 rounded-3xl bg-sleeve p-6 text-paper opacity-0 transition-all transition-discrete duration-200 ease-out backdrop:bg-black/0 backdrop:transition-all backdrop:transition-discrete backdrop:duration-200 open:scale-100 open:opacity-100 open:backdrop:bg-black/75 starting:open:scale-95 starting:open:opacity-0 starting:open:backdrop:bg-black/0 motion-reduce:scale-100 motion-reduce:starting:open:scale-100"
      >
        <form onSubmit={run} className="grid gap-4">
          <h2 id="confirm-title" className="text-2xl leading-tight font-bold tracking-tight">
            {real ? `Delete ${count(n)} from your library?` : `Dry run for ${count(n)}?`}
          </h2>
          {real ? (
            <>
              <p className="text-warn">⚠ This can't be undone. The songs also leave your playlists, iCloud and your iPhone.</p>
              {(lastVersions > 0 || trusted > 0) && (
                <ul className="list-disc pl-5">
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
            <p className="text-warn">
              ⚠ {count(view.noLinkYet)} without an Apple Music link so far. Wait about {Math.ceil((view.noLinkYet * 5) / 60)} min to get the links into the backup.
            </p>
          )}
          {view && n > view.limit && (
            <label className="grid gap-3">
              This is more than {view.limit} songs. Type {n} to continue.
              <input className={field} name="typed" inputMode="numeric" pattern={String(n)} required autoComplete="off" />
            </label>
          )}
          <div className="mt-1 grid grid-cols-2 gap-3">
            <Button type="button" className="min-h-14" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button kind={real ? 'danger' : 'primary'} className="px-2!">
              {real ? `Delete ${count(n)}` : `Dry-run ${count(n)}`}
            </Button>
          </div>
        </form>
      </dialog>
    </main>
  )
}
