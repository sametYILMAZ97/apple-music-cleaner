import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { RunView } from '../server/app.ts'
import type { ReportItem } from '../server/batch.ts'
import { api, message } from './api.ts'
import { Ring } from './Disc.tsx'
import { Icon } from './Icon.tsx'
import { count } from './Review.tsx'
import { Button, calm, Notice, spring } from './ui.tsx'
import { Pile, Shatter, Thumb, Vinyl } from './Vinyl.tsx'

function List({ title, items, broken = false }: { title: string; items: ReportItem[]; broken?: boolean }) {
  if (!items.length) return null
  return (
    <section>
      <h2 className="text-xl font-semibold tracking-tight">
        {title} <span className="font-normal text-muted">{items.length}</span>
      </h2>
      <ul className="mt-1 divide-y divide-line wrap-anywhere">
        {items.map((i) => (
          <li key={i.songId} className="flex items-center gap-4 py-3">
            <span className="relative size-12 shrink-0">
              <Thumb id={i.songId} art={i.artworkUrl} broken={broken} />
            </span>
            <span className="grid min-w-0 text-[0.95rem] leading-snug">
              <b className="font-semibold">{i.title}</b>
              <span className="text-muted">{i.artist}</span>
              {i.note && <span className="text-warn">{i.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Progress and report of the last run, a test or a real deletion. */
export function Run({ onExit, onReview }: { onExit: () => void; onReview: () => void }) {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  /** Records that already lie on the pile. They must not fall again on the result screen. */
  const seen = useRef(0)
  useEffect(() => {
    seen.current = run?.items.filter((i) => i.state === 'deleted').length ?? 0
  }, [run])

  useEffect(() => {
    let left = false
    let timer = 0
    const poll = async () => {
      let again = true
      try {
        const next = await api<RunView>('run')
        if (left) return
        setRun(next)
        setError('')
        again = next.status === 'running'
      } catch (err) {
        if (!left) setError(message(err))
      }
      if (again && !left) timer = window.setTimeout(poll, 700)
    }
    void poll()
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [tick])

  async function act(path: string) {
    setBusy(true)
    try {
      await api(path, {})
      setTick((t) => t + 1)
    } catch (err) {
      setError(message(err))
    }
    setBusy(false)
  }

  if (!run) return <main className="p-6">{error ? <p role="alert" className="text-warn">{error}</p> : <p className="text-muted">Loading…</p>}</main>

  const by = (...states: ReportItem['state'][]) => run.items.filter((i) => states.includes(i.state))
  const deleted = by('deleted')
  const failed = by('failed')
  const open = by('planned', 'unstarred')
  const total = run.items.length

  if (run.status === 'running') {
    const current = open[0]
    const last = deleted.at(-1)
    return (
      <main className="mx-auto grid max-w-md justify-items-center gap-5 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-8 text-center">
        <h1 className="text-2xl font-bold tracking-tight">{run.dry ? `Testing ${count(total)}…` : `Deleting ${count(total)}…`}</h1>
        {error && <p role="alert" className="text-warn">{error}</p>}
        {run.dry ? (
          <p className="text-muted">Nothing gets deleted.</p>
        ) : (
          <>
            {/* The record of the song that goes now. It breaks when Music confirms, and the pieces land on the pile. */}
            <div className="w-full max-w-64 short:max-w-48">
              <Ring value={total - open.length} max={total} label="Deletion progress">
                {current && (
                  <motion.div
                    key={current.songId}
                    className="absolute inset-[5.5%]"
                    initial={{ scale: 0.6, rotate: -90, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    transition={{ ...spring, delay: last ? 0.25 : 0 }}
                  >
                    <Vinyl id={current.songId} art={current.artworkUrl} />
                  </motion.div>
                )}
                {last && !calm() && (
                  <div key={`broken-${last.songId}`} className="absolute inset-[5.5%] z-1">
                    <Shatter id={last.songId} art={last.artworkUrl} />
                  </div>
                )}
              </Ring>
            </div>
            {/* Its title moves out to the left, like a card. */}
            <div className="grid w-full items-center overflow-hidden" aria-hidden>
              <AnimatePresence initial={false}>
                {current && (
                  <motion.p
                    key={current.songId}
                    className="col-start-1 row-start-1 grid"
                    initial={{ x: 60, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -120, opacity: 0 }}
                    transition={spring}
                  >
                    <b className="truncate text-xl leading-snug font-semibold">{current.title}</b>
                    <span className="truncate text-muted">{current.artist}</span>
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            <p role="status" className="tabular-nums">
              <b className="font-semibold text-remove">{deleted.length} deleted</b>
              {failed.length > 0 && `, ${failed.length} skipped`}, {open.length} left
            </p>
            <Pile songs={deleted} total={total} seen={seen.current} wait={0.6} className="text-[0.62rem] sm:text-[0.8rem]" />
            <p className="text-sm text-muted">Don't change your library in Music now. You can close this tab, but keep the app running.</p>
          </>
        )}
        {/* Always in reach, also in a low window. */}
        <div className="sticky bottom-0 z-2 w-full bg-linear-to-b from-transparent to-ink to-35% pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button className="min-h-14 w-full" onClick={() => act('run/stop')} disabled={busy || run.stopping}>
            {run.stopping ? 'Stopping after this song…' : 'Stop'}
          </Button>
        </div>
      </main>
    )
  }

  const stopped = run.status === 'stopped'
  const title = stopped
    ? run.dry ? 'Test stopped' : 'Deletion stopped'
    : run.dry ? 'Test finished' : deleted.length ? `${count(deleted.length)} deleted` : 'No songs deleted'
  return (
    <main className="mx-auto grid max-w-2xl gap-6 overflow-x-clip px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-8">
      <header className="flex items-center gap-4">
        <Button kind="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      </header>
      {error && (
        <Notice key={error}>
          <p>{error}</p>
        </Notice>
      )}
      {run.problem && (
        <Notice>
          <p>{run.problem}</p>
        </Notice>
      )}
      {run.dry && (
        <div className="grid gap-4 rounded-3xl bg-sleeve p-5">
          <p>
            <b className="block text-lg font-semibold">
              {stopped ? 'The test did not finish.' : `${open.length} of ${count(total)} can be deleted.`}
            </b>
            This was only a test. Your library did not change.
          </p>
          <Button kind="primary" onClick={onReview}>
            Back to the list
          </Button>
        </div>
      )}
      {!run.dry && deleted.length > 0 && <Pile songs={deleted} total={deleted.length} seen={seen.current} />}
      {!run.dry && (
        <div className="grid gap-3 text-center">
          <p className="text-lg text-balance">
            {run.countAfter === null ? (
              run.countBefore !== null && <>Your library had {run.countBefore} songs before.</>
            ) : (
              <>
                Your library went from {run.countBefore} to <b className="font-semibold">{run.countAfter}</b> songs.
              </>
            )}
          </p>
          {deleted.length > 0 && (
            <p className="text-[0.95rem] text-balance text-muted">iCloud can bring songs back. Keep the app running: it looks again after 5 minutes and marks them for you.</p>
          )}
        </div>
      )}

      {stopped && !run.dry && (
        <div className="grid grid-cols-2 gap-3">
          <Button className="min-h-14 px-2!" onClick={() => act('run/cancel')} disabled={busy}>
            Keep the other {open.length}
          </Button>
          <Button kind="danger" className="px-2!" onClick={() => act('run/continue')} disabled={busy}>
            Delete the other {open.length}
          </Button>
        </div>
      )}

      {!run.dry && !stopped && (
        <Button kind="primary" onClick={onExit}>
          Back to the start page
        </Button>
      )}

      <List title="Skipped" items={failed} />
      <List title="Deleted" items={deleted} broken />
      <List title={!run.dry ? 'Not deleted yet' : stopped ? 'Not checked' : 'Can be deleted'} items={open} />
      <section className="text-[0.95rem]">
        <h2 className="text-xl font-semibold tracking-tight">Backup</h2>
        <p className="mt-1 text-muted">{run.backupDir ? 'Titles, artists and Apple Music links are saved in this folder:' : 'No backup was saved.'}</p>
        {run.backupDir && <p className="mt-1 wrap-anywhere select-all">{run.backupDir}</p>}
        {run.withoutLink > 0 && (
          <p className="mt-2 text-warn">⚠ {count(run.withoutLink)} without an Apple Music link. The title, artist and album are saved.</p>
        )}
      </section>
    </main>
  )
}
