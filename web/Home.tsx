import { useEffect, useRef, useState } from 'react'
import type { HomeView } from '../server/app.ts'
import { api, message, onChange, onPhone } from './api.ts'
import { Control } from './Control.tsx'
import { useFit } from './HomeFit.ts'
import { Marked } from './HomeMarked.tsx'
import { Left, Library, Round } from './HomeNow.tsx'
import { NONE, Other } from './HomeOther.tsx'
import { Settings } from './HomeSettings.tsx'
import { number } from './measure.ts'
import { Col, Name, Notice, Panel, Shell } from './Panel.tsx'
import { Warn } from './ui.tsx'
import './Home.css'

type Props = { onOpen: (filter?: object) => void; onReview: () => void; onRun: () => void; error: string }

export function Home({ onOpen, onReview, onRun, error }: Props) {
  const [home, setHome] = useState<HomeView | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  useFit(page, home)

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

  // The page before its first answer: its panels, still empty.
  if (!home) {
    return (
      <Shell ref={page} kind="start" notices={alert && <Notice key="error">{alert}</Notice>}>
        <Col side="left">
          <Panel as="main" area="open" className="st-open">
            <Name large />
            {!alert && (
              <p className="quiet mb-auto text-[13px]" role="status">
                Loading…
              </p>
            )}
          </Panel>
          <Panel area="round" className="st-round max-lg:hidden" />
        </Col>
        <Panel area="other" className="max-lg:hidden" />
        <Col side="right">
          <Panel area="marked" className="max-lg:hidden" />
          <Panel area="settings" className="min-h-75 max-lg:hidden" />
        </Col>
      </Shell>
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
    <Shell
      ref={page}
      kind="start"
      notices={[
        alert && !empty && (
          <Notice key={alert} reveal>
            {alert}
          </Notice>
        ),
        home.problem && !empty && (
          <Notice key="problem" actions={!onPhone && again}>
            {home.problem}
          </Notice>
        ),
        !onPhone && smaller && (
          <Notice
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
          </Notice>
        ),
        !onPhone && deletion && (
          <Notice key="deletion" actions={<Control onClick={onRun}>{deletion.running ? 'Show it' : 'Continue or cancel'}</Control>}>
            {deletion.running ? 'Songs are being deleted now.' : `The deletion stopped with ${number(deletion.left)} of ${number(deletion.total)} songs left. ${deletion.problem ?? ''}`}
          </Notice>
        ),
      ]}
    >
      <Col side="left">
        {empty ? (
          // First start, before Music was read once.
          <Library home={home}>
            <div className="grid justify-items-start gap-3">
              <h1 className="st-head large">No songs yet</h1>
              {alert || home.problem ? (
                <div role="alert">
                  <Warn className="wrap-anywhere">{alert || home.problem}</Warn>
                </div>
              ) : (
                <p className="say">Your Music library is still being read.</p>
              )}
              {onPhone ? (
                <p>Check the app on your Mac.</p>
              ) : (
                <Control tone="blue" end="right" onClick={() => load('refresh', {})} disabled={busy}>
                  {busy ? 'Reading…' : 'Read the library again'}
                </Control>
              )}
            </div>
          </Library>
        ) : (
          <>
            <Left home={home} first={first} trusted={trusted} />
            <Round home={home} first={first} trusted={trusted} beginner={beginner} onOpen={onOpen} />
          </>
        )}
      </Col>
      {empty ? <Panel area="other" className="max-lg:hidden" /> : <Other home={home} count={count} error={error} onOpen={onOpen} />}
      <Col side="right">
        <Marked home={home} onReview={onReview} />
        {!onPhone && <Settings home={home} busy={busy} onSet={load} onRun={onRun} />}
      </Col>
    </Shell>
  )
}
