import { useEffect, useState } from 'react'
import type { HomeView } from '../server/app.ts'
import { api, message, onChange, onPhone } from './api.ts'
import { Band, Page, Strip, Strips, Zone } from './Band.tsx'
import { Control } from './Control.tsx'
import { Now } from './HomeNow.tsx'
import { NONE, Other } from './HomeOther.tsx'
import { Settings } from './HomeSettings.tsx'
import { number, songWord } from './measure.ts'
import { RedZone } from './RedZone.tsx'
import { cls, Warn } from './ui.tsx'

/** The three counts of the library: in the band, or as a row of its own in one column. */
const Counts = ({ home, className }: { home: HomeView; className: string }) => (
  <dl className={cls('[&>div]:flex [&>div]:items-baseline [&>div]:gap-2.25 [&>div]:border-hair [&_dd]:text-[25px]/none [&_dt]:text-[13px]/none [&_dt]:text-grey', className)}>
    <div>
      <dt>Library</dt>
      <dd className="measure">{number(home.songs)}</dd>
    </div>
    <div>
      <dt>Kept</dt>
      <dd className="measure text-blue">{number(home.kept)}</dd>
    </div>
    <div>
      <dt>Deleted</dt>
      <dd className="measure text-red">{number(home.deleted)}</dd>
    </div>
  </dl>
)

type Props = { onOpen: (filter?: object) => void; onReview: () => void; onRun: () => void; error: string }

export function Home({ onOpen, onReview, onRun, error }: Props) {
  const [home, setHome] = useState<HomeView | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(path: string, body?: object) {
    // Only my own clicks block the controls, not a refresh in the background.
    if (body) setBusy(true)
    setProblem('')
    let view: HomeView | null = null
    try {
      view = await api<HomeView>(path, body)
      setHome(view)
    } catch (err) {
      setProblem(message(err))
    }
    if (body) setBusy(false)
    return view
  }
  useEffect(() => {
    void load('home')
    return onChange(() => load('home'))
  }, [])

  // An empty choice is said next to the choice.
  const alert = (error === NONE ? '' : error) || problem

  // The page before its first answer: the zones in their colours, still empty.
  if (!home) {
    return (
      <Page kind="start">
        <Band />
        <Strips>{alert && <Strip key="error">{alert}</Strip>}</Strips>
        <Zone as="aside" tone="red" className="side" />
        <Zone as="main" className="p-(--pad)">
          {!alert && (
            <p className="small quiet" role="status">
              Loading…
            </p>
          )}
        </Zone>
        <Zone className="border-ink max-lg:hidden lg:border-l" />
        <Zone className="border-t border-ink max-lg:hidden lg:col-span-2 lg:min-h-90" />
      </Page>
    )
  }

  const count = (group: string): number => (group === 'kept' ? home.kept : group ? (home.left[group] ?? 0) : first + trusted)
  const first = count('new') + count('check') + count('other')
  const trusted = count('trusted')
  const beginner = !home.checked && !home.kept && !home.marked && !home.deleted && !home.session
  const empty = !home.songs
  const { smaller, deletion } = home
  const again = (
    <Control onClick={() => load('refresh', {})} disabled={busy}>
      Read the library again
    </Control>
  )

  return (
    <Page kind="start">
      <Band className="lg:pr-(--pad)">
        <p className="small quiet max-xl:hidden">Your Apple Music library, one record at a time</p>
        <Counts home={home} className="ml-auto flex max-lg:hidden [&>div]:border-l [&>div]:px-5.5 [&>div:last-child]:pr-0" />
      </Band>
      <Strips>
        {alert && !empty && (
          <Strip key={alert} reveal>
            {alert}
          </Strip>
        )}
        {home.problem && !empty && (
          <Strip key="problem" actions={!onPhone && again}>
            {home.problem}
          </Strip>
        )}
        {!onPhone && smaller && (
          <Strip
            key="smaller"
            actions={
              <>
                {again}
                <Control onClick={() => load('refresh', { acceptSmaller: true })} disabled={busy}>
                  {number(smaller.now)} is correct
                </Control>
              </>
            }
          >
            Music shows {number(smaller.now)} songs now, but {number(smaller.before)} last time. It may still be syncing, so I kept the old list.
          </Strip>
        )}
        {!onPhone && deletion && (
          <Strip key="deletion" actions={<Control onClick={onRun}>{deletion.running ? 'Show it' : 'Continue or cancel'}</Control>}>
            {deletion.running ? 'Songs are being deleted now.' : `The deletion stopped with ${number(deletion.left)} of ${number(deletion.total)} songs left. ${deletion.problem ?? ''}`}
          </Strip>
        )}
      </Strips>

      <RedZone
        className="max-lg:order-3"
        songs={home.markedDiscs}
        value={home.marked}
        rise
        head={`${songWord(home.marked)} marked`}
        line={!home.marked ? 'Swipe left on a song to mark it.' : onPhone ? 'Check the list on your Mac.' : 'Not deleted yet.'}
        onCheck={home.marked && !onPhone ? onReview : undefined}
      />

      {empty ? (
        <>
          {/* First start, before Music was read once. */}
          <Zone as="main" className="flex flex-col items-start justify-center gap-3 p-(--pad)">
            <h1 className="head text-[clamp(26px,2.5vw,40px)]">No songs yet</h1>
            {alert || home.problem ? (
              <div role="alert">
                <Warn className="text-[15px]/[1.35] wrap-anywhere">{alert || home.problem}</Warn>
              </div>
            ) : (
              <p className="font-display text-[15px]/[1.3] font-medium text-grey">Your Music library is still being read.</p>
            )}
            {onPhone ? (
              <p className="text-[15px]/[1.35] text-grey">Check the app on your Mac.</p>
            ) : (
              <Control tone="ink" end="right" className="mt-1 w-65 max-w-full" onClick={() => load('refresh', {})} disabled={busy}>
                {busy ? 'Reading…' : 'Read the library again'}
              </Control>
            )}
          </Zone>
          <Zone className="border-ink max-lg:hidden lg:border-l" />
          <Zone className="border-t border-ink max-lg:hidden lg:col-span-2 lg:min-h-90" />
        </>
      ) : (
        <>
          <Now home={home} first={first} trusted={trusted} beginner={beginner} onOpen={onOpen} />
          <Counts home={home} className="order-4 flex flex-wrap justify-between gap-x-6 gap-y-3 border-b border-ink px-(--pad) py-4 lg:hidden" />
          <div
            className={cls(
              'grid min-w-0 border-ink pb-[env(safe-area-inset-bottom)] max-lg:order-5 lg:col-span-2 lg:border-t',
              !onPhone && 'xl:grid-cols-[minmax(0,1fr)_clamp(330px,23vw,440px)]',
            )}
          >
            <Other home={home} count={count} error={error} onOpen={onOpen} />
            {!onPhone && <Settings home={home} busy={busy} onSet={load} onRun={onRun} />}
          </div>
        </>
      )}
    </Page>
  )
}
