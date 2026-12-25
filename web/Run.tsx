import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { RunView } from '../server/app.ts'
import type { ReportItem } from '../server/batch.ts'
import { api, message } from './api.ts'
import { Disc } from './Disc.tsx'
import { Icon } from './Icon.tsx'
import { count } from './Review.tsx'
import { Pile, Shatter, Whole } from './Shatter.tsx'
import { Button, calm, Count, Notice, spring, Stat, Stats } from './ui.tsx'

type ListProps = { title: string; items: ReportItem[]; icon: 'keep' | 'remove' | 'undo' | 'later' }

const COLORS = { keep: 'text-keep', remove: 'text-remove', undo: 'text-warn', later: 'text-later' }

function List({ title, items, icon }: ListProps) {
  if (!items.length) return null
  return (
    <section>
      <h2 className="text-xl font-semibold tracking-tight">
        {title} <span className="font-normal text-muted">{items.length}</span>
      </h2>
      <ul className="mt-1 divide-y divide-line wrap-anywhere">
        {items.map((i) => (
          <li key={i.songId} className="flex items-center gap-4 py-3">
            <Icon name={icon} className={`size-5 ${COLORS[icon]}`} />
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

/** Progress and report of the last run, dry or real. */
export function Run({ onExit }: { onExit: () => void }) {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)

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
        <h1 className="text-2xl font-bold tracking-tight">{run.dry ? `Checking ${count(total)}…` : `Deleting ${count(total)}…`}</h1>
        {error && <p role="alert" className="text-warn">{error}</p>}
        {run.dry ? (
          <p className="text-muted">Nothing gets deleted.</p>
        ) : (
          <>
            <div className="w-full max-w-76">
              <Disc value={total - open.length} max={total} label="Deletion progress">
                <b className="text-6xl font-bold tracking-tighter"><Count value={total - open.length} /></b>
                <span className="text-sm font-medium">of {count(total)}</span>
              </Disc>
            </div>
            {/* The record of the song that goes now. It breaks when Music confirms. */}
            <div className="relative size-24" aria-hidden>
              {current && <Whole key={current.songId} id={current.songId} art={current.artworkUrl} />}
              {last && !calm() && <Shatter key={`broken-${last.songId}`} id={last.songId} art={last.artworkUrl} delay={0} className="absolute inset-0" />}
            </div>
            {/* Its title moves out to the left, like a card. */}
            <div className="grid w-full items-center overflow-hidden" aria-hidden>
              <AnimatePresence initial={false}>
                {current && (
                  <motion.p
                    key={current.songId}
                    className="col-start-1 row-start-1 truncate"
                    initial={{ x: 60, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -120, opacity: 0 }}
                    transition={spring}
                  >
                    <b className="font-semibold">{current.title}</b> <span className="text-muted">by {current.artist}</span>
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            <p role="status" className="tabular-nums">
              {deleted.length} deleted, {failed.length} skipped, {open.length} left
            </p>
            <p className="text-muted">Don't change your library in Music now. You can close this tab, but keep the app running.</p>
          </>
        )}
        <Button className="min-h-14 w-full" onClick={() => act('run/stop')} disabled={busy || run.stopping}>
          {run.stopping ? 'Stopping after this song…' : 'Stop'}
        </Button>
      </main>
    )
  }

  const stopped = run.status === 'stopped'
  const name = run.dry ? 'Dry run' : 'Deletion'
  return (
    <main className="mx-auto grid max-w-2xl gap-6 overflow-x-clip px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-8">
      <header className="flex items-center gap-4">
        <Button kind="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">
          {name} {stopped ? 'stopped' : 'finished'}
        </h1>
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
      {run.dry && <p>Nothing was deleted and no star was removed.</p>}
      {!run.dry && deleted.length > 0 && <Pile songs={deleted} />}
      <Stats className="max-sm:grid-flow-row max-sm:grid-cols-2 max-sm:gap-y-5 max-sm:divide-x-0 max-sm:[&>div]:px-0">
        <Stat label={run.dry ? 'Would be deleted' : 'Deleted'} value={run.dry ? open.length : deleted.length} tone="remove" />
        <Stat label={run.dry ? 'Would be skipped' : 'Skipped'} value={failed.length} />
        <Stat label="Library before" value={run.countBefore} />
        <Stat label={run.dry ? 'After a real deletion' : 'Library after'} value={run.countAfter === null ? null : run.dry ? run.countAfter - open.length : run.countAfter} />
      </Stats>
      <div className="grid gap-3 text-[0.95rem]">
        {!run.dry && deleted.length > 0 && (
          <p>iCloud can bring deleted songs back. Keep the app running: it looks again after 5 minutes and puts them back in your review list.</p>
        )}
        <p>
          <span className="text-muted">Backup folder:</span> <span className="wrap-anywhere select-all">{run.backupDir ?? 'not saved'}</span>
        </p>
        {run.withoutLink > 0 && (
          <p className="text-warn">⚠ {count(run.withoutLink)} without an Apple Music link. The title, artist and album are saved.</p>
        )}
      </div>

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

      <List title="Skipped" items={failed} icon="undo" />
      <List title="Deleted" items={deleted} icon="remove" />
      <List title={run.dry ? 'Would be deleted' : 'Not deleted yet'} items={open} icon="later" />
      <Button kind={stopped && !run.dry ? 'quiet' : 'primary'} className="min-h-14" onClick={onExit}>
        Done
      </Button>
    </main>
  )
}
