import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Disc, RunView } from '../server/app.ts'
import type { ReportItem } from '../server/batch.ts'
import { api, message } from './api.ts'
import { Band, Page, Strip, Strips, Zone } from './Band.tsx'
import { Control } from './Control.tsx'
import { Heap } from './Heap.tsx'
import { Icon } from './Icon.tsx'
import { Rows } from './KeptZone.tsx'
import { RunIndex, type Part } from './RunIndex.tsx'
import { number, songs } from './measure.ts'
import { countNow, type SongState } from './RunMeasure.ts'
import { Fit, LibraryScale, SongMarks } from './RunParts.tsx'
import { calm, cls, Numeral, spring } from './ui.tsx'
import { Record } from './Vinyl.tsx'

const disc = (i: ReportItem): Disc => ({ id: i.songId, artworkUrl: i.artworkUrl, colour: null })
/** More whole records than this do not fit on the floor of a test. The numeral still counts all of them. */
const WHOLE = 300

const Title = ({ children }: { children: ReactNode }) => <h1 className="poster text-[clamp(40px,7.4cqw,84px)]/[0.95] [font-stretch:94%]">{children}</h1>
/** The line beside a numeral, on its base line. */
const beside = 'head text-[clamp(22px,0.26em,44px)]'
/** What is said about the result, and its controls at the right end. */
const Say = ({ acts, children }: { acts: ReactNode; children?: ReactNode }) => (
  <div className="mt-[clamp(8px,2cqh,18px)] grid items-end gap-x-(--pad) gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto]">
    <div className="small max-w-[46ch] text-[14px] text-pretty">{children}</div>
    <div className="flex flex-wrap gap-2 max-sm:*:min-w-fit max-sm:*:flex-1 sm:grid sm:auto-cols-fr sm:grid-flow-col sm:*:min-w-(--w)">{acts}</div>
  </div>
)

/** The song that goes now. When Music confirms, its record falls from the box of `from` on the heap and breaks there. */
function Now({ song, first, from, stop }: { song?: ReportItem; first: boolean; from: React.Ref<HTMLDivElement>; stop: ReactNode }) {
  return (
    <div className="mt-[clamp(10px,2.6cqh,26px)] grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[clamp(14px,2.4cqw,26px)] gap-y-3 border-t-2 border-b border-ink py-[clamp(10px,2cqh,18px)] xl:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div ref={from} className="aspect-square w-[clamp(84px,25cqh,230px)] max-sm:w-[clamp(84px,28cqw,140px)]">
        {song && (
          // The next one comes in from the left, after the last one fell.
          <motion.div key={song.songId} initial={first ? false : { x: '-130%' }} animate={{ x: 0 }} transition={{ ...spring, delay: 0.25 }}>
            <Record id={song.songId} art={song.artworkUrl} turn={20} className="w-full shadow-[0_2px_3px_rgb(60_10_0/0.5),0_10px_16px_-4px_rgb(80_14_0/0.4)]!" />
          </motion.div>
        )}
      </div>
      {/* After the last record flew over this place, or it would cover the new title. */}
      <motion.div key={song?.songId ?? 'end'} className="min-w-0 wrap-anywhere" initial={first ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: calm() ? 0 : 0.4 }}>
        <p className="small">Now</p>
        {/* After the last song the app reads the library again. */}
        <p className="my-0.75 font-display text-[clamp(20px,3.4cqw,34px)]/[1.05] font-extrabold tracking-[-0.02em] text-balance [font-stretch:94%]">{song ? song.title : 'Checking your library'}</p>
        {song && <p className="font-display text-[16px]/[1.2] font-semibold">{song.artist}</p>}
      </motion.div>
      <div className="grid max-xl:col-span-full">{stop}</div>
    </div>
  )
}

/** The folder of the backup. A click selects all of it. A long path wraps after a slash, so it is ruled text and not a control: those are all equally high. */
const Folder = ({ path }: { path: string }) => (
  <div className="mt-2 flex gap-2.5 border-y border-hair py-2">
    <Icon name="folder" className="mt-px size-4" />
    <span className="min-w-0 font-mono text-[13px]/[1.35] font-medium wrap-anywhere select-all">
      {path.split(/(?<=\/)/).map((part, i) => (
        <Fragment key={i}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </span>
  </div>
)

/** Progress and report of the last run, a test or a real deletion. */
export function Run({ onExit, onReview }: { onExit: () => void; onReview: () => void }) {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const record = useRef<HTMLDivElement>(null)
  /** The first song of now is there when the page opens. Later ones come in. */
  const opened = useRef<string | undefined>(undefined)
  /** What the page showed first. It is there at once. */
  const began = useRef('')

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

  if (!run)
    return (
      <Page kind="result">
        <Band onBack={onExit} />
        <Strips>{error && <Strip key={error}>{error}</Strip>}</Strips>
        <Zone as="main" tone="red" className="border-ink max-lg:min-h-30 max-lg:border-b lg:border-r" />
        <Zone as="aside" className="p-(--pad)">
          {!error && (
            <p className="small quiet" role="status">
              Loading…
            </p>
          )}
        </Zone>
      </Page>
    )

  const by = (...states: ReportItem['state'][]) => run.items.filter((i) => states.includes(i.state))
  const deleted = by('deleted')
  const failed = by('failed')
  const open = by('planned', 'unstarred')
  const total = run.items.length
  const running = run.status === 'running'
  const stopped = run.status === 'stopped'
  // A test does not say which song it checks now.
  const current = running && !run.dry ? open[0] : undefined
  opened.current ??= current?.songId ?? 'none'

  const { countBefore } = run
  const countAfter = countNow(run, deleted.length)

  // No song is left, and the app reads the library again. There is nothing to stop.
  const checking = !run.dry && !open.length
  const stop = (
    <Control icon="stop" className="min-w-(--w)" onClick={() => act('run/stop')} disabled={busy || run.stopping || checking}>
      {run.stopping && !checking ? 'Stopping after this song…' : 'Stop'}
    </Control>
  )

  function top(run: RunView) {
    if (run.dry && running)
      return (
        <>
          <Title>Testing {songs(total)}…</Title>
          <p className="mt-3 mb-5 text-[15px]">Nothing gets deleted.</p>
          {stop}
        </>
      )
    if (run.dry)
      return (
        <>
          <Title>{stopped ? 'Test stopped' : 'Test finished'}</Title>
          {stopped ? (
            <p className="mt-3 font-display text-[clamp(19px,3.4cqw,26px)]/[1.2] font-bold">The test did not finish.</p>
          ) : (
            <Fit className="mt-[clamp(8px,2cqh,18px)] items-baseline gap-3.5">
              <span className="num">{number(open.length)}</span>
              <h2 className={beside}>of {songs(total)} can be deleted</h2>
            </Fit>
          )}
          <Say
            acts={
              <Control tone="ink" end="right" onClick={onReview}>
                Back to the list
              </Control>
            }
          >
            <p className="text-[15px]">This was only a test. Your library did not change.</p>
          </Say>
        </>
      )
    if (running)
      return (
        <>
          <p className="font-display text-[clamp(17px,2.5cqw,24px)]/none font-bold">Deleting {songs(total)}…</p>
          <Fit className="mt-[clamp(8px,2cqh,18px)] items-baseline gap-3.5">
            <Numeral value={deleted.length} />
            <h1 className={beside}>of {number(total)} deleted</h1>
          </Fit>
          <SongMarks states={run.items.map((i): SongState => (i === current ? 'now' : i.state === 'deleted' ? 'deleted' : i.state === 'failed' ? 'skipped' : 'left'))} />
          <Now song={current} first={opened.current === current?.songId} from={record} stop={stop} />
          <p role="status" className="mt-[clamp(8px,1.8cqh,14px)] flex flex-wrap gap-x-4.5 font-display text-[15px]/[1.4] font-semibold">
            <span className="sr-only">{number(deleted.length)} deleted, </span>
            {failed.length > 0 && (
              <span className="inline-flex items-center gap-1.75">
                <i className="h-3.5 w-0.75 bg-paper" />
                {number(failed.length)} skipped
              </span>
            )}
            <span className="inline-flex items-center gap-1.75">
              <i className="mb-1 h-1.5 w-0.75 self-end bg-ink" />
              {number(open.length - (current ? 1 : 0))} left
            </span>
          </p>
          <p className="small mt-0.75 text-pretty">Don't change your library in Music now. You can close this tab, but keep the app running.</p>
        </>
      )
    return (
      <>
        <Title>{stopped ? 'Deletion stopped' : deleted.length ? `${songs(deleted.length)} deleted` : 'No songs deleted'}</Title>
        {countBefore !== null && (
          <Fit
            className="mt-[clamp(10px,2.4cqh,26px)] items-center gap-[0.16em] *:[.num]:pb-[0.1em]"
            label={countAfter === null ? `${number(countBefore)} songs before` : `Your library went from ${number(countBefore)} to ${songs(countAfter)}.`}
          >
            <span className={cls('num', countAfter !== null && 'text-ink/70')}>{number(countBefore)}</span>
            {countAfter !== null && (
              <>
                <svg viewBox="0 0 24 24" className="mb-[0.1em] size-[0.62em] flex-none" aria-hidden>
                  <path d="M13 4l8 8-8 8M20.5 12H2" fill="none" stroke="currentColor" strokeWidth={3.4} />
                </svg>
                <span className="num">{number(countAfter)}</span>
              </>
            )}
          </Fit>
        )}
        {countBefore !== null && countAfter !== null && countBefore > countAfter && <LibraryScale before={countBefore} after={countAfter} />}
        <Say
          acts={
            !stopped ? (
              <Control tone="ink" end="right" onClick={onExit}>
                Back to the start page
              </Control>
            ) : open.length ? (
              <>
                <Control onClick={() => act('run/cancel')} disabled={busy}>
                  Keep the other {number(open.length)}
                </Control>
                <Control tone="red" onClick={() => act('run/continue')} disabled={busy}>
                  Delete the other {number(open.length)}
                </Control>
              </>
            ) : (
              // It stopped while it read the library at the end. No song is left, so this only reads it again.
              <Control tone="ink" onClick={() => act('run/continue')} disabled={busy}>
                Check the library again
              </Control>
            )
          }
        >
          {countAfter === null && countBefore !== null && <p className="mb-1.25 font-display text-[clamp(17px,2.5cqw,22px)]/[1.2] font-bold">Your library had {songs(countBefore)} before.</p>}
          {deleted.length > 0 && <p>iCloud can bring songs back. Keep the app running: it looks again after 5 minutes and marks them for you.</p>}
        </Say>
      </>
    )
  }

  const all: Part = {
    title: 'Songs',
    text: run.dry ? undefined : 'A record falls on the heap when Music has deleted it.',
    items: run.items,
    look: (i) => (i.state === 'failed' ? 'skipped' : run.dry ? 'plain' : i.state === 'deleted' ? 'deleted' : i === current ? 'now' : 'left'),
  }
  const lists: Part[] = [
    { title: 'Skipped', items: failed, look: () => 'skipped' },
    { title: 'Deleted', text: run.backupDir ? 'All of them are in the backup.' : undefined, items: deleted, look: () => 'deleted' },
    { title: !run.dry ? 'Not deleted yet' : stopped ? 'Not checked' : 'Can be deleted', items: open, look: () => 'plain' },
  ]
  const backup = run.backupDir
    ? running ? 'The backup was saved before the first song. It is in this folder:' : 'Titles, artists and Apple Music links are saved in this folder:'
    : running ? 'The backup is saved before the first song.' : 'No backup was saved.'
  const state = `${run.dry} ${running}`
  began.current ||= state

  return (
    <Page kind="result">
      <Band onBack={onExit} right={run.dry ? (running ? 'Testing. Nothing gets deleted.' : 'This was a test.') : running ? 'Deleting. Keep the app running.' : stopped ? 'The deletion stopped.' : 'The deletion is finished.'} />
      <Strips>
        {error && <Strip key={`error ${error}`}>{error}</Strip>}
        {run.problem && <Strip key={`problem ${run.problem}`}>{run.problem}</Strip>}
      </Strips>
      {/* Nothing is deleted in a test, so nothing is red and nothing is broken. */}
      <Zone as="main" tone={run.dry ? 'paper' : 'red'} className="@container flex flex-col border-ink px-(--pad) pt-(--pad) max-lg:border-b lg:border-r lg:[container-type:size]">
        {/* The text changes at the end. The heap, the index and the grid do not move. */}
        {/* Not `initial={false}` on the AnimatePresence: that would also stop the next song of now from coming in. */}
        <AnimatePresence mode="popLayout">
          <motion.div key={state} className="flex-none" initial={began.current === state ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: calm() ? 0 : 0.2 }}>
            {top(run)}
          </motion.div>
        </AnimatePresence>
        {run.dry ? (
          <div className="relative mt-6 mb-(--pad) min-h-0 flex-1 max-lg:h-60 max-lg:flex-none">{run.status === 'done' && <Rows songs={open.slice(0, WHOLE).map(disc)} />}</div>
        ) : (
          <div className="relative -mx-(--pad) mt-7.5 min-h-0 flex-1 max-lg:h-40 max-lg:flex-none">
            <Heap songs={deleted.map(disc)} from={record} />
          </div>
        )}
      </Zone>
      <Zone as="aside" className="flex flex-col p-(--pad)">
        <RunIndex key={state} parts={running ? [all] : lists} now={current?.songId} />
        <section className="mt-[clamp(12px,2vh,22px)] flex-none">
          <h2 className="head">Backup</h2>
          <p className="small quiet mt-1">{backup}</p>
          {run.backupDir && <Folder path={run.backupDir} />}
          {run.withoutLink > 0 && <p className="small mt-1.5 text-warn">{songs(run.withoutLink)} without an Apple Music link. The title, artist and album are saved.</p>}
        </section>
      </Zone>
    </Page>
  )
}
