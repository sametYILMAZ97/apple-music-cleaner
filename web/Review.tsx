import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReviewSong, ReviewView, RunView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Band, Page, Strip, Strips, Zone } from './Band.tsx'
import { Control } from './Control.tsx'
import { songWord } from './measure.ts'
import { RedZone } from './RedZone.tsx'
import { ReviewAsk, ReviewBefore } from './ReviewBefore.tsx'
import { ReviewRows } from './ReviewRows.tsx'
import { isNow, ReviewDisplay } from './ReviewSound.tsx'
import * as sound from './sound.ts'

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
    <Page kind="list">
      <Band onBack={onExit} off={starting} right={rows.length > 0 && <span className={song ? 'max-md:hidden' : ''}>Nothing is deleted yet.</span>}>
        {song && <ReviewDisplay key={song.id} now={now} song={song} />}
      </Band>
      <Strips>
        {error && <Strip key={error}>{error}</Strip>}
        {now.failed && rows.some((s) => s.id === now.songId) && <Strip key="sound">{now.note}</Strip>}
      </Strips>

      {view ? (
        <RedZone
          songs={view.songs.map(({ id, clip }) => ({ id, artworkUrl: clip?.artworkUrl ?? null, colour: clip?.colour ?? null }))}
          value={n}
          head={`${songWord(n)} marked`}
          line={n ? 'They wait here until you delete them.' : ''}
        />
      ) : (
        <Zone as="aside" tone="red" className="side" />
      )}

      {/* One box for both zones under 1,024 px, so the lower one can stay at the edge of the window. */}
      <div className="lg:contents">
        {!view ? (
          <>
            <Zone as="main" className="p-(--pad)">
              {!error && (
                <p className="small quiet" role="status">
                  Loading…
                </p>
              )}
            </Zone>
            <Zone as="aside" className="border-ink lg:border-l" />
          </>
        ) : rows.length ? (
          <>
            <Zone as="main" className="@container flex flex-col">
              <h1 className="sr-only">Marked songs</h1>
              <ReviewRows rows={rows} going={going} off={starting} onMark={mark} />
            </Zone>
            <ReviewBefore view={view} off={starting} onAsk={() => setAsk(true)} onTest={() => void run(n)} onAllow={() => void allow()} />
          </>
        ) : (
          <Zone as="main" className="col-span-2 grid content-center justify-items-start gap-4 p-(--pad) max-lg:py-12">
            <h1 className="poster text-[clamp(40px,7vw,110px)] text-balance">No songs are marked</h1>
            <p className="max-w-[46ch] font-display text-[clamp(19px,1.7vw,26px)] leading-tight font-bold">Swipe left on a song to mark it. It then waits here until you delete it.</p>
            <Control tone="ink" end="right" className="mt-2 w-75 max-w-full" onClick={onSwipe}>
              Swipe songs
            </Control>
          </Zone>
        )}
      </div>
      {view && <ReviewAsk view={view} open={ask} onClose={() => setAsk(false)} onDelete={(typed) => void run(typed)} />}
    </Page>
  )
}
