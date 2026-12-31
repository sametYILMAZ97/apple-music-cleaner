import { motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ReviewSong, ReviewView, RunView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Cover, paper } from './Sleeves.tsx'
import { Icon } from './Icon.tsx'
import * as sound from './sound.ts'
import { Button, Empty, field, Notice, spring } from './ui.tsx'
import { hue, Thumb } from './Vinyl.tsx'

export const count = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`

export function Review({ onExit, onSwipe, onRun }: { onExit: () => void; onSwipe: () => void; onRun: () => void }) {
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

  function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void run(Number(new FormData(e.currentTarget).get('typed')))
  }

  /** Only shows the delete button. It still asks before it deletes. */
  async function allow() {
    try {
      await api('settings', { realDeletion: true })
      await load('review')
    } catch (err) {
      setError(message(err))
    }
  }

  async function run(typed: number) {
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
    <main className="mx-auto grid max-w-2xl gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 lg:max-w-[84rem] lg:px-10 lg:pt-6">
      <header className="flex items-center gap-4">
        <Button kind="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </Button>
        <h1 className="text-3xl font-bold tracking-tight">{n ? `${count(n)} marked` : 'Marked songs'}</h1>
      </header>
      {error && (
        <Notice key={error}>
          <p>{error}</p>
        </Notice>
      )}
      {!view && !error && <p className="text-muted">Loading…</p>}
      {view && !rows.length && (
        <Empty icon="keep" title="No songs are marked">
          <p className="text-muted">Swipe left on a song to mark it. It then waits here until you delete it.</p>
          <Button kind="primary" className="mt-3" onClick={onSwipe}>
            Swipe songs
          </Button>
        </Empty>
      )}

      {rows.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-12">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-x-8 gap-y-9">
            {rows.map((s, index) => {
              const playing = now.songId === s.id && now.playing
              const going = ticked.has(s.id)
              const art = s.clip?.artworkUrl
              return (
                <motion.li
                  key={s.id}
                  className="grid content-start gap-2.5"
                  // Only the first ones, so a long list is not slow.
                  initial={index < 18 ? { opacity: 0, y: 16 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...spring, delay: Math.min(index, 18) * 0.025 }}
                >
                  <Button
                    kind="bare"
                    className="group relative block aspect-[1.4/1] w-full rounded-sm"
                    onClick={() => sound.toggle(s)}
                    aria-label={`${playing ? 'Pause' : 'Play'} ${s.title} by ${s.artist}`}
                  >
                    {/* The record looks out of its sleeve. It comes out further while it plays, and goes back in when I keep the song. */}
                    <span
                      className={`absolute inset-y-[3%] right-0 aspect-square transition-transform duration-500 ease-out motion-reduce:transition-none ${
                        !going ? '-translate-x-[45%]' : playing ? 'translate-x-[6%]' : ''
                      }`}
                    >
                      <Thumb id={s.id} art={art} broken={going} className={playing ? 'animate-turn motion-reduce:animate-none' : ''} />
                    </span>
                    <span
                      className={`absolute inset-y-0 left-0 grid aspect-square place-items-center overflow-hidden rounded-[3px] shadow-[5px_2px_10px_#000a] transition-[filter] duration-300 *:[grid-area:1/1] ${going ? '' : 'brightness-55 saturate-50'}`}
                      style={{ background: paper(hue(s.id)) }}
                    >
                      <Cover art={art?.replace('600x600bb', '300x300bb')} />
                      <span className={`z-1 grid size-12 place-items-center rounded-full bg-black/55 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${playing ? '' : 'opacity-0'}`}>
                        <Icon name={playing ? 'pause' : 'play'} className="size-6" />
                      </span>
                    </span>
                  </Button>
                  <div className={`min-w-0 text-[0.95rem] leading-snug transition-colors duration-300 ${going ? '' : 'text-muted'}`}>
                    <b className="line-clamp-2 font-semibold wrap-anywhere">{s.title}</b>
                    <span className="block truncate">{s.artist}</span>
                    <span className="block truncate text-sm text-muted">{s.album}</span>
                    {!going && <span className="block text-sm text-keep">Stays in your library</span>}
                    {going && s.lastVersion && <span className="block text-sm text-warn">⚠ No version of this song will be left</span>}
                    {going && s.trusted && <span className="block text-sm text-warn">⚠ Liked on both Spotify and YouTube</span>}
                    {now.songId === s.id && now.note && <span className="block text-sm text-muted">{now.note}</span>}
                  </div>
                  <Button
                    className={`min-h-10! justify-self-start px-4! text-sm ${going ? '' : 'bg-transparent! text-muted'}`}
                    disabled={starting}
                    onClick={() => load('review', { songId: s.id, remove: !going })}
                    aria-label={going ? `Keep ${s.title} by ${s.artist}` : `Undo, mark ${s.title} by ${s.artist} again`}
                  >
                    {going ? 'Keep' : 'Undo'}
                  </Button>
                </motion.li>
              )
            })}
          </ul>

          {/* Next to the list on a wide window, below it on a narrow one. Always in reach. */}
          <aside className="sticky bottom-0 z-2 -mx-4 bg-linear-to-b from-transparent to-room to-25% px-4 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:top-6 lg:bottom-auto lg:mx-0 lg:bg-none lg:p-0">
            <div className="panel grid gap-4 p-5">
              <div className="grid gap-3 max-lg:hidden">
                <h2 className="text-xl font-bold tracking-tight">Before you delete</h2>
                <p className="text-muted">Click a sleeve to listen again. Press Keep to take a song off the list.</p>
                {(lastVersions > 0 || trusted > 0) && (
                  <ul className="grid gap-1 text-warn">
                    {lastVersions > 0 && <li>⚠ {count(lastVersions)}: no other version will be left</li>}
                    {trusted > 0 && <li>⚠ {count(trusted)}: liked on both Spotify and YouTube</li>}
                  </ul>
                )}
              </div>
              {real ? (
                <Button kind="danger" className="w-full" disabled={!n || starting} onClick={() => dialog.current?.showModal()}>
                  Delete {count(n)}…
                </Button>
              ) : (
                <>
                  <p className="text-sm text-muted">
                    <b className="font-semibold text-paper">Deleting is off.</b> You can test first: the app checks every song and saves a backup, but deletes nothing.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    <Button kind="primary" className="px-3!" disabled={!n || starting} onClick={() => run(n)}>
                      Test with {count(n)}
                    </Button>
                    <Button className="min-h-14 px-3!" disabled={!n || starting} onClick={allow}>
                      Allow deleting
                    </Button>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="confirm-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md scale-95 rounded-3xl bg-sleeve p-6 text-paper opacity-0 transition-all transition-discrete duration-200 ease-out backdrop:bg-black/0 backdrop:transition-all backdrop:transition-discrete backdrop:duration-200 open:scale-100 open:opacity-100 open:backdrop:bg-black/75 starting:open:scale-95 starting:open:opacity-0 starting:open:backdrop:bg-black/0 motion-reduce:scale-100 motion-reduce:starting:open:scale-100"
      >
        <form onSubmit={confirm} className="grid gap-4">
          <h2 id="confirm-title" className="text-2xl leading-tight font-bold tracking-tight">
            Delete {count(n)} from your library?
          </h2>
          <p className="text-warn">⚠ This can't be undone. The songs also leave your playlists, iCloud and your iPhone.</p>
          {(lastVersions > 0 || trusted > 0) && (
            <ul className="list-disc pl-5">
              {lastVersions > 0 && <li>{count(lastVersions)}: no other version will be left</li>}
              {trusted > 0 && <li>{count(trusted)}: liked on both Spotify and YouTube</li>}
            </ul>
          )}
          <p>
            A backup is saved first. Deleting takes about {Math.max(1, Math.round((n * 1.2) / 60))} min.
          </p>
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
            <Button kind="danger" className="px-2!">
              Delete {count(n)}
            </Button>
          </div>
        </form>
      </dialog>
    </main>
  )
}
