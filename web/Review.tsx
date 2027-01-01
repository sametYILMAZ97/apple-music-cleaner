import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReviewSong, ReviewView, RunView } from '../server/app.ts'
import { api, message } from './api.ts'
import { BandHeap } from './BandHeap.tsx'
import { Control } from './Control.tsx'
import { songs } from './measure.ts'
import { Notice, Panel, Shell, Top } from './Panel.tsx'
import './Review.css'
import { ReviewAsk, ReviewBefore } from './ReviewBefore.tsx'
import { ReviewRows } from './ReviewRows.tsx'
import { isNow, ReviewDisplay } from './ReviewSound.tsx'
import * as sound from './sound.ts'

/** One column, as in style.css. */
const ONE = '(max-width: 1023px)'
const useOneColumn = () =>
  useSyncExternalStore(
    (tell) => {
      const window = matchMedia(ONE)
      window.addEventListener('change', tell)
      return () => window.removeEventListener('change', tell)
    },
    () => matchMedia(ONE).matches,
  )

/** The red band: the headline at the left, the low heap at its right end. In one column the heap has its own box below. `heap`: there is or was a song. */
function RedBand({ view, one, heap }: { view: ReviewView; one: boolean; heap: boolean }) {
  const headline = useRef<HTMLHeadingElement>(null)
  const going = view.songs.map(({ id, clip }) => ({ id, artworkUrl: clip?.artworkUrl ?? null, colour: clip?.colour ?? null }))
  return (
    <>
      {/* Before the heap in the page: the heap measures it as soon as it is there. */}
      <h1 ref={headline} className="big rv-head">
        {songs(going.length)} <span>marked</span>
      </h1>
      {!one && <BandHeap songs={going} beside={headline} />}
      {one && heap && (
        <div className="relative h-35">
          <BandHeap songs={going} />
        </div>
      )}
    </>
  )
}

/** The old song when nothing in it changed, so its row is not drawn again. */
const same = (old: ReviewSong, next: ReviewSong) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)

export function Review({ onExit, onSwipe, onRun }: { onExit: () => void; onSwipe: () => void; onRun: () => void }) {
  const [view, setView] = useState<ReviewView | null>(null)
  // Songs I took off the list stay visible until I leave, so a wrong click is easy to repair.
  const [rows, setRows] = useState<ReviewSong[]>([])
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const [ask, setAsk] = useState(false)
  const asking = useRef(false)
  asking.current = ask
  /** Counts the questions to the server. An answer that is older than the list on the page is not used. */
  const asked = useRef(0)
  const shown = useRef(0)
  /** The error of the questions in the background. Only this one goes away by itself. */
  const lost = useRef('')
  const now = sound.useSound()
  const one = useOneColumn()

  function show(next: ReviewView, turn: number) {
    if (turn < shown.current) return
    shown.current = turn
    setView(next)
    setRows((old) => {
      const fresh = new Map(next.songs.map((s) => [s.id, s]))
      const known = new Set(old.map((s) => s.id))
      return [...old.map((s) => same(s, fresh.get(s.id) ?? { ...s, lastVersion: false })), ...next.songs.filter((s) => !known.has(s.id))]
    })
  }
  const load = (body?: object) => {
    const turn = ++asked.current
    return api<ReviewView>('review', body).then(
      (v) => {
        setError('')
        show(v, turn)
      },
      (err) => setError(message(err)),
    )
  }

  useEffect(() => {
    void load()
    return sound.stop
  }, [])

  // Links are found one by one. Ask again until the backup would have them all.
  useEffect(() => {
    if (!view?.noLinkYet) return
    const timer = setInterval(() => {
      // Never while the question is open: the list I confirm must not change under my finger.
      if (asking.current) return
      const turn = ++asked.current
      api<ReviewView>('review').then(
        (v) => {
          if (asking.current) return
          setError((old) => (old === lost.current ? '' : old))
          show(v, turn)
        },
        (err) => setError((old) => old || (lost.current = message(err))),
      )
    }, 3000)
    return () => clearInterval(timer)
  }, [view])

  const real = view?.real ?? false
  const going = new Set(view?.songs.map((s) => s.id))
  const n = going.size

  const mark = useCallback((s: ReviewSong, remove: boolean) => void load({ songId: s.id, remove }), [])

  /** Only shows the delete control. It still asks before it deletes. */
  async function allow() {
    try {
      await api('settings', { realDeletion: true })
      await load()
    } catch (err) {
      setError(message(err))
    }
  }

  async function run(typed: number) {
    setAsk(false)
    sound.stop()
    setStarting(true)
    try {
      await api<RunView>('run', { songIds: [...going], typed, real })
      onRun()
    } catch (err) {
      await load()
      setError(message(err))
      setStarting(false)
    }
  }

  const song = rows.find((s) => isNow(now, s.id))
  return (
    <Shell
      kind="list"
      top={
        <Top onBack={onExit} off={starting} right={rows.length > 0 && !(song && one) && 'Nothing is deleted yet.'}>
          {song && <ReviewDisplay key={song.id} now={now} song={song} />}
        </Top>
      }
      notices={[
        error && <Notice key={error}>{error}</Notice>,
        now.failed && rows.some((s) => s.id === now.songId) && <Notice key="sound">{now.note}</Notice>,
      ]}
    >
      <Panel area="band" red>
        {view && <RedBand view={view} one={one} heap={rows.length > 0} />}
      </Panel>

      {/* One box for both panels under 1,024 px, so the lower one can stay at the edge of the window. */}
      <div className="flex min-w-0 flex-col gap-(--gap) max-lg:[grid-area:2/1/4/2] lg:contents">
        {!view ? (
          <>
            <Panel as="main" area="songs" className="p-(--pad)">
              {!error && (
                <p className="quiet text-[13px]" role="status">
                  Loading…
                </p>
              )}
            </Panel>
            <Panel as="aside" area="before" className="max-lg:hidden" />
          </>
        ) : rows.length ? (
          <>
            <ReviewRows rows={rows} going={going} off={starting} onMark={mark} />
            <ReviewBefore view={view} off={starting} onAsk={() => setAsk(true)} onTest={() => void run(n)} onAllow={() => void allow()} />
          </>
        ) : (
          <Panel as="main" className="grid content-center justify-items-start gap-4 p-(--pad) max-lg:py-12 lg:[grid-area:2/1/3/-1]">
            <h2 className="big text-[clamp(40px,7vw,110px)] whitespace-normal text-balance">No songs are marked</h2>
            <p className="max-w-[46ch] text-[clamp(19px,1.7vw,26px)] leading-tight font-bold text-balance">Swipe left on a song to mark it. It then waits here until you delete it.</p>
            <Control tone="blue" end="right" className="mt-2 w-75 max-w-full" onClick={onSwipe}>
              Swipe songs
            </Control>
          </Panel>
        )}
      </div>
      {view && <ReviewAsk view={view} open={ask} onClose={() => setAsk(false)} onDelete={(typed) => void run(typed)} />}
    </Shell>
  )
}
