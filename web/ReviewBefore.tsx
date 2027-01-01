import { useLayoutEffect, useRef, useState } from 'react'
import type { ReviewView } from '../server/app.ts'
import { Sheet, Zone } from './Band.tsx'
import { Control, Field } from './Control.tsx'
import { number, songs, songWord } from './measure.ts'
import { cls, Fact, Ruled, Warn } from './ui.tsx'

/** How long the deletion takes, in minutes. */
const minutes = (n: number) => Math.max(1, Math.round((n * 1.2) / 60))
/** How long it takes until the backup would have all links. */
const wait = (view: ReviewView) => Math.ceil((view.noLinkYet * 5) / 60)

type Warning = { n: number; text: string; why: string }
const warnings = ({ songs: list }: ReviewView): Warning[] => {
  const last = list.filter((s) => s.lastVersion).length
  const trusted = list.filter((s) => s.trusted).length
  return [
    { n: last, text: `${songWord(last)}: no other version will be left`, why: 'You had more than one version. All of them go.' },
    { n: trusted, text: `${songWord(trusted)}: liked on both Spotify and YouTube`, why: `You liked ${trusted === 1 ? 'it' : 'them'} on two services.` },
  ].filter((w) => w.n > 0)
}

/**
 * The warnings share the free height. Their numerals have one size: the biggest at which each text keeps 150 px beside its numeral.
 * `beside`: changes when the rest of the zone gets another height.
 */
function Warnings({ list, beside }: { list: Warning[]; beside: string }) {
  const box = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const fit = () => {
      const zone = box.current!.closest('aside')!
      const nums = [...box.current!.querySelectorAll<HTMLElement>('.num')]
      for (let size = Math.max(60, Math.min(innerHeight * 0.15, 168)); ; size -= 4) {
        for (const num of nums) num.style.fontSize = `${size}px`
        if (size <= 28) break
        if (nums.every((num) => num.nextElementSibling!.clientWidth >= 150) && zone.scrollHeight <= zone.clientHeight) break
      }
    }
    fit()
    void document.fonts.ready.then(() => box.current && fit())
    // A notice makes the zone lower, and not only the window.
    const watch = new ResizeObserver(fit)
    watch.observe(box.current!.closest('aside')!)
    return () => watch.disconnect()
  }, [list.map((w) => w.n).join(), beside])
  return (
    <ul ref={box} className="mt-[clamp(14px,2.2vh,24px)] grid flex-1 divide-y divide-hair border-t-2 border-ink">
      {list.map(({ n, text, why }) => (
        <li key={text} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 py-[clamp(9px,1.5vh,14px)]">
          <span className="num -ml-[3px]">{number(n)}</span>
          <p className="font-display text-[15px] leading-tight font-semibold text-balance">
            {text}
            <span className="mt-0.5 block font-sans text-[13px] leading-[1.35] font-normal text-grey">{why}</span>
          </p>
        </li>
      ))}
      {!list.length && <li className="small quiet py-3.5">No warnings.</li>}
    </ul>
  )
}

type Props = {
  view: ReviewView
  /** Something runs: all controls are off. */
  off: boolean
  onAsk: () => void
  onTest: () => void
  onAllow: () => void
}

/** What I should know before I delete, and the one red control. Under 1,024 px only the controls are left, and they stay at the lower edge. */
export function ReviewBefore({ view, off, onAsk, onTest, onAllow }: Props) {
  const n = view.songs.length
  return (
    <Zone as="aside" className="flex flex-col overflow-y-auto border-ink bg-paper p-(--pad) max-lg:sticky max-lg:bottom-0 max-lg:z-2 max-lg:border-t max-lg:pt-3 max-lg:pb-[max(12px,env(safe-area-inset-bottom))] lg:border-l">
      <div className="contents max-lg:hidden">
        <h2 className="head">Before you delete</h2>
        <p className="small quiet mt-2 text-balance">Click a cover to listen again. Press Keep to take a song off the list.</p>
        <Warnings list={warnings(view)} beside={`${view.real} ${view.noLinkYet > 0}`} />
        <Ruled right>
          <Fact label="A backup is saved first">Titles, artists, links</Fact>
          {view.real && n > 0 && <Fact label="Deleting takes">About {number(minutes(n))} min</Fact>}
          {view.noLinkYet > 0 && (
            <Fact label="Without a link so far" warn>
              {songs(view.noLinkYet)}, wait about {number(wait(view))} min
            </Fact>
          )}
        </Ruled>
      </div>
      {view.real ? (
        <>
          <Control tone="red" end="right" wide className="flex-none lg:mt-3.5" disabled={!n || off} onClick={onAsk}>
            Delete {songs(n)}…
          </Control>
          <Warn className="small mt-2 text-balance">You confirm once more. Then it can't be undone.</Warn>
        </>
      ) : (
        <>
          <p className="text-[14px] leading-[1.4] text-pretty lg:mt-3.5">
            <b className="mb-0.5 block font-display text-[16px] leading-tight font-bold">Deleting is off.</b>
            You can test first: the app checks every song and saves a backup, but deletes nothing.
          </p>
          <div className={cls('mt-3.5 grid flex-none gap-2', 'max-lg:sm:grid-cols-2')}>
            <Control tone="ink" end="right" wide disabled={!n || off} onClick={onTest}>
              Test with {songs(n)}
            </Control>
            <Control end="right" wide disabled={!n || off} onClick={onAllow}>
              Allow deleting
            </Control>
          </div>
        </>
      )}
    </Zone>
  )
}

/** The question before deleting. For many songs I have to type their number. */
export function ReviewAsk({ view, open, onClose, onDelete }: { view: ReviewView; open: boolean; onClose: () => void; onDelete: (typed: number) => void }) {
  const [typed, setTyped] = useState('')
  const n = view.songs.length
  const many = n > view.limit
  // 12,345 and 12345 are the same number.
  const right = !many || typed.trim().replaceAll(',', '') === String(n)
  const close = () => {
    setTyped('')
    onClose()
  }
  const go = () => {
    if (!right) return
    setTyped('')
    onDelete(n)
  }
  const list = warnings(view)
  return (
    <Sheet
      open={open}
      onClose={close}
      locked={many}
      title={`Delete ${songs(n)} from your library?`}
      actions={
        <>
          <Control onClick={close}>Cancel</Control>
          <Control tone="red" disabled={!right} onClick={go}>
            Delete {songs(n)}
          </Control>
        </>
      }
    >
      <Warn>This can't be undone. The songs also leave your playlists, iCloud and your iPhone.</Warn>
      {list.length > 0 && (
        <ul>
          {list.map((w) => (
            <li key={w.text}>
              <b>{number(w.n)}</b> {w.text}
            </li>
          ))}
        </ul>
      )}
      <p>
        A backup is saved first. Deleting takes about {number(minutes(n))} min.
      </p>
      {view.noLinkYet > 0 && (
        <Warn>
          {songs(view.noLinkYet)} without an Apple Music link so far. Wait about {number(wait(view))} min to get the links into the backup.
        </Warn>
      )}
      {many && (
        <>
          <p>
            This is more than {number(view.limit)} songs. Type {number(n)} to continue.
          </p>
          <Field label="Number of songs" autoFocus inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        </>
      )}
    </Sheet>
  )
}
