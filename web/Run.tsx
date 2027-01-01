import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Disc, RunView } from '../server/app.ts'
import type { ReportItem } from '../server/batch.ts'
import { api, message } from './api.ts'
import { Control } from './Control.tsx'
import { Heap } from './Heap.tsx'
import { KeptBox } from './KeptBox.tsx'
import { number, songs } from './measure.ts'
import { Notice, Panel, Shell, Top } from './Panel.tsx'
import { RunIndex, type Part } from './RunIndex.tsx'
import { countNow, staysFor, type SongState } from './RunMeasure.ts'
import { Folder, Now, SongMarks } from './RunParts.tsx'
import { Fit, Words } from './RunWords.tsx'
import { calm, Numeral, Warn } from './ui.tsx'
import './Run.css'

/** While songs go, the words leave at least this much room in px. So the first records break below them, and not behind them. */
const FLOOR = 64

const disc = (i: ReportItem): Disc => ({ id: i.songId, artworkUrl: i.artworkUrl, colour: null })

/** The headline, as large as the panel allows, and the line below it. */
const Title = ({ children }: { children: ReactNode }) => (
  <div>
    <Fit as="h1" share={0.15} most={190} className="ru-title">
      {children}
    </Fit>
    <hr />
  </div>
)
/** A count, and what it counts on its base line. */
const Count = ({ as = 'div', value, children }: { as?: 'div' | 'h1'; value: ReactNode; children: ReactNode }) => (
  <Fit as={as} share={0.18} most={220} className="ru-so">
    {value} <span>{children}</span>
  </Fit>
)
/** What the numbers mean, and the controls at the right end. */
const Tell = ({ acts, children }: { acts: ReactNode; children?: ReactNode }) => (
  <div className="ru-tell">
    <div>{children}</div>
    <div className="ru-acts">{acts}</div>
  </div>
)

/** Progress and report of the last run, a test or a real deletion. */
export function Run({ onExit, onReview }: { onExit: () => void; onReview: () => void }) {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  /** The deletion is over, but its last record still falls. */
  const [falls, setFalls] = useState(false)
  /** How many songs are deleted, and when the last one went. */
  const gone = useRef({ count: Infinity, at: 0 })
  const record = useRef<HTMLDivElement>(null)
  /** How high the heap may get, and how high it lies now. */
  const [high, setHigh] = useState<number>()
  const [top, setTop] = useState<number>()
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
        const count = next.items.filter((i) => i.state === 'deleted').length
        if (count !== gone.current.count) gone.current = { count, at: count > gone.current.count ? Date.now() : 0 }
        again = next.status === 'running'
        const stays = again || calm() ? 0 : staysFor(gone.current.at, Date.now())
        setFalls(stays > 0)
        if (stays) timer = window.setTimeout(() => setFalls(false), stays)
        setRun(next)
        setError('')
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
      <Shell kind="result" top={<Top onBack={onExit} />} notices={error && <Notice key={error}>{error}</Notice>}>
        {/* Not red yet: it can be a test. */}
        <Panel area="now" as="main" className="ru-field" />
        <Panel area="index" as="aside" className="p-(--pad)">
          {!error && (
            <p className="quiet text-[13px]" role="status">
              Loading…
            </p>
          )}
        </Panel>
      </Shell>
    )

  const by = (...states: ReportItem['state'][]) => run.items.filter((i) => states.includes(i.state))
  const deleted = by('deleted')
  const failed = by('failed')
  const open = by('planned', 'unstarred')
  const total = run.items.length
  const running = run.status === 'running' || falls
  const stopped = run.status === 'stopped' && !falls
  // A test does not say which song it checks now.
  const current = running && !falls && !run.dry ? open[0] : undefined
  opened.current ??= current?.songId ?? 'none'

  const { countBefore } = run
  const countAfter = countNow(run, deleted.length)

  // No song is left, and the app reads the library again. There is nothing to stop.
  const checking = !run.dry && !open.length
  const stop = (
    <Control icon="stop" className="min-w-(--w)" onClick={() => act('run/stop')} disabled={busy || run.stopping || checking || falls}>
      {run.stopping && !checking ? 'Stopping after this song…' : 'Stop'}
    </Control>
  )

  function words(run: RunView) {
    if (run.dry && running)
      return (
        <>
          <Title>Testing {songs(total)}…</Title>
          <Tell acts={stop}>
            <p className="strong">Nothing gets deleted.</p>
          </Tell>
        </>
      )
    if (run.dry)
      return (
        <>
          <Title>{stopped ? 'Test stopped' : 'Test finished'}</Title>
          {!stopped && <Count value={<span className="num">{number(open.length)}</span>}>of {songs(total)} can be deleted</Count>}
          <Tell
            acts={
              <Control tone="blue" end="right" onClick={onReview}>
                Back to the list
              </Control>
            }
          >
            {stopped && <p className="strong">The test did not finish.</p>}
            <p className="say quiet">This was only a test. Your library did not change.</p>
          </Tell>
        </>
      )
    if (running) {
      const left = open.length - (current ? 1 : 0)
      return (
        <>
          {/* Above the songs, so no record breaks over this warning. */}
          <div>
            <p className="ru-cap">Deleting {songs(total)}…</p>
            <p className="ru-care say">Don't change your library in Music now. You can close this tab, but keep the app running.</p>
          </div>
          <Count as="h1" value={<Numeral value={deleted.length} />}>
            of {number(total)} deleted
          </Count>
          <SongMarks
            label={[`${number(deleted.length)} deleted`, failed.length > 0 && `${number(failed.length)} skipped`, `${number(left)} left`].filter(Boolean).join(', ')}
            states={run.items.map((i): SongState => (i === current ? 'now' : i.state === 'deleted' ? 'deleted' : i.state === 'failed' ? 'skipped' : 'left'))}
          />
          <p role="status" className="ru-left">
            <span className="sr-only">{number(deleted.length)} deleted, </span>
            {failed.length > 0 && (
              <span>
                <i />
                {number(failed.length)} skipped
              </span>
            )}
            <span>
              <i className="short" />
              {number(left)} left
            </span>
          </p>
          <hr />
          <Now song={current} end={open.length ? 'Stopping' : 'Checking your library'} first={opened.current === current?.songId} from={record} stop={stop} />
        </>
      )
    }
    return (
      <>
        <Title>{stopped ? 'Deletion stopped' : deleted.length ? `${songs(deleted.length)} deleted` : 'No songs deleted'}</Title>
        {countBefore !== null && (
          <Fit
            share={0.17}
            most={210}
            className="ru-went"
            label={countAfter === null ? `${number(countBefore)} songs before` : `Your library went from ${number(countBefore)} to ${songs(countAfter)}.`}
          >
            <span className={countAfter === null ? undefined : 'old'}>{number(countBefore)}</span>
            {countAfter !== null && (
              <>
                <svg viewBox="0 0 66 50" fill="none" stroke="currentColor" strokeWidth={10} aria-hidden>
                  <path d="M0 25H58M37 3.5 59 25 37 46.5" />
                </svg>
                <span>{number(countAfter)}</span>
              </>
            )}
          </Fit>
        )}
        <Tell
          acts={
            !stopped ? (
              <Control tone="blue" end="right" onClick={onExit}>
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
              <Control tone="blue" onClick={() => act('run/continue')} disabled={busy}>
                Check the library again
              </Control>
            )
          }
        >
          {countBefore !== null &&
            (countAfter === null ? (
              <p className="strong less">Your library had {songs(countBefore)} before.</p>
            ) : (
              <p className="strong">
                Your library went from {number(countBefore)} to {songs(countAfter)}.
              </p>
            ))}
          {deleted.length > 0 && <p className="say">iCloud can bring songs back. Keep the app running: it looks again after 5 minutes and marks them for you.</p>}
        </Tell>
      </>
    )
  }

  const all: Part = {
    title: 'Songs',
    text: run.dry ? undefined : 'A record falls on the heap when Music has deleted it.',
    items: run.items,
    look: (i) => (i.state === 'failed' ? 'skipped' : run.dry ? 'plain' : i.state === 'deleted' ? 'deleted' : i === current ? 'now' : 'left'),
  }
  // The heads say what happened, so these rows say only the reason.
  const lists: Part[] = [
    { title: 'Skipped', items: failed, look: () => 'plain' },
    { title: 'Deleted', text: run.backupDir ? 'All of them are in the backup.' : undefined, items: deleted, look: () => 'plain' },
    { title: !run.dry ? 'Not deleted yet' : stopped ? 'Not checked' : 'Can be deleted', items: open, look: () => 'plain' },
  ]
  const backup = run.backupDir
    ? running ? 'The backup was saved before the first song. It is in this folder:' : 'Titles, artists and Apple Music links are saved in this folder:'
    : running ? 'The backup is saved before the first song.' : 'No backup was saved.'
  const said = run.dry ? (running ? 'Testing. Nothing gets deleted.' : 'This was a test.') : running ? 'Deleting. Keep the app running.' : stopped ? 'The deletion stopped.' : 'The deletion is finished.'
  const state = `${run.dry} ${running}`
  began.current ||= state

  return (
    <Shell
      kind="result"
      top={<Top onBack={onExit} right={<span className="quiet">{said}</span>} />}
      notices={[error && <Notice key={`error ${error}`}>{error}</Notice>, run.problem && <Notice key={`problem ${run.problem}`}>{run.problem}</Notice>].filter(Boolean)}
    >
      {/* Nothing is deleted in a test, so nothing is red and nothing is broken. */}
      <Panel area="now" as="main" red={!run.dry} className={run.dry ? 'ru-field test' : 'ru-field'}>
        {/* The heap waits until the words know how much room it has. */}
        {!run.dry && high !== undefined && <Heap form="field" songs={deleted.map(disc)} from={record} high={high} onLevel={({ top }) => setTop(Math.round(top / 4) * 4)} />}
        {/* The text changes at the end. The heap, the songs and the panels do not move. */}
        {/* Not `initial={false}` on the AnimatePresence: that would also stop the next song of now from coming in. */}
        <AnimatePresence mode="popLayout">
          <motion.div key={state} className="relative flex-none" initial={began.current === state ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: calm() ? 0 : 0.2 }}>
            <Words top={top !== undefined && running ? Math.max(top, FLOOR) : top} onRoom={run.dry ? undefined : setHigh}>
              {words(run)}
            </Words>
          </motion.div>
        </AnimatePresence>
        {/* It stays empty until the test is finished: before that no song is checked for sure. */}
        {run.dry && (
          <div className="well min-h-0 flex-1 max-lg:flex-none">
            <KeptBox songs={run.status === 'done' ? open.map(disc) : []} />
          </div>
        )}
      </Panel>
      <Panel area="index" as="aside" className="ru-index">
        <RunIndex key={state} parts={running ? [all] : lists} now={current?.songId} />
        <section className="ru-backup">
          <h2 className="head s">Backup</h2>
          <p className="say quiet">{backup}</p>
          {run.backupDir && <Folder path={run.backupDir} />}
          {run.withoutLink > 0 && <Warn className="mt-2.5 text-[14px]">{songs(run.withoutLink)} without an Apple Music link. The title, artist and album are saved.</Warn>}
        </section>
      </Panel>
    </Shell>
  )
}
