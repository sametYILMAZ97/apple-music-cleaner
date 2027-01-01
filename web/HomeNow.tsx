import { useLayoutEffect, useRef } from 'react'
import type { HomeView } from '../server/app.ts'
import { song, Zone } from './Band.tsx'
import { Control } from './Control.tsx'
import { LibraryMap, type MapRef } from './HomeMap.tsx'
import { time } from './HomeSquares.ts'
import { number, songs, songWord } from './measure.ts'
import { RoundRuler } from './Rulers.tsx'
import { cls, Numeral } from './ui.tsx'
import { Record } from './Vinyl.tsx'

const STEPS = [
  ['Listen', 'Each record plays a short part of one song.'],
  ['Swipe', 'Right keeps the song. Left marks it for deletion.'],
  ['Check the list', 'Nothing is deleted until you look at the list and confirm.'],
] as const

const GAP = 'mt-[clamp(10px,1.8vh,20px)]'

/** A numeral that counts up in the room of its last value, so nothing beside it moves. Its size comes from the parent. */
const Count = ({ value, className = '' }: { value: number; className?: string }) => (
  <span className="relative block w-fit">
    <span className={`num invisible ${className}`} aria-hidden>
      {number(value)}
    </span>
    <Numeral value={value} rise className={`absolute top-0 left-0 ${className}`} />
  </span>
)

/** Gives `line` the biggest size from 40 to `most` px at which `block` is not higher than `room` and the line not wider than the block. */
function grow(block: HTMLElement, line: HTMLElement, room: number, most: number) {
  let [low, high] = [40, Math.max(40, most)]
  for (let i = 0; i < 12; i++) {
    const size = (low + high) / 2
    line.style.fontSize = `${size}px`
    if (block.offsetHeight <= room && line.scrollWidth <= block.clientWidth) low = size
    else high = size
  }
  // The last step may stop just under the most.
  const size = Math.floor(low + 0.1)
  line.style.fontSize = `${size}px`
  return size
}

/** The room inside the padding of a zone. */
function inside(zone: HTMLElement) {
  const { paddingTop, paddingBottom } = getComputedStyle(zone)
  return zone.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)
}

/** `first`: songs I did not check yet. `trusted`: the ones that are probably right, they come after them. */
type Props = { home: HomeView; first: number; trusted: number; beginner: boolean; onOpen: (filter?: object) => void }

/** The upper row of the start page, what is: the songs that are left with the library map, and the open round. */
export function Now({ home, first, trusted, beginner, onOpen }: Props) {
  const left = useRef<HTMLElement>(null)
  const round = useRef<HTMLElement>(null)
  const about = useRef<HTMLParagraphElement>(null)
  const map = useRef<MapRef>(null)
  // The most important songs first. After them, the rest is still open.
  const open = first || trusted
  const next = Math.min(50, first + trusted)
  const both = first > 0 && trusted > 0
  const { session } = home

  function fit() {
    const part = (zone: HTMLElement, name: string) => zone.querySelector<HTMLElement>(`[data-${name}]`)!
    const [a, b] = [left.current!, round.current!]
    const [blockA, lineA, blockB, lineB] = [part(a, 'block'), part(a, 'line'), part(b, 'block'), part(b, 'line')]
    // Under 1,280 px the page may scroll: there the zones are as high as their text, and only the width limits a numeral.
    const wide = innerWidth >= 1280
    const room = wide ? inside(a) : 350
    map.current!.draw(room * 0.26)
    const most = wide ? 400 : innerWidth >= 1024 ? innerWidth * 0.098 : 120
    const size = () => grow(blockA, lineA, wide ? room : Infinity, most)
    about.current!.hidden = false
    let big = size()
    // It is the biggest numeral of the page: 1.3 times the one of the red zone (.side > .num). Before it gets smaller, the line about the time goes, then half of the map.
    const least = 1.3 * Math.min(104, Math.max(64, innerWidth * 0.056))
    if (wide && big < least) {
      about.current!.hidden = true
      big = size()
    }
    if (wide && big < least) {
      map.current!.draw(room * 0.13)
      big = size()
    }

    const page = b.parentElement!
    page.style.removeProperty('--need')
    const record = blockB.nextElementSibling as HTMLElement | null
    if (record) record.hidden = false
    const sizeB = () => {
      const roomB = wide ? inside(b) : Infinity
      lineB.style.flexWrap = 'nowrap'
      // "1,234 of 2,000 songs done" may need two lines.
      if (grow(blockB, lineB, roomB, big * 0.66) < 48) {
        lineB.style.flexWrap = 'wrap'
        grow(blockB, lineB, roomB, big * 0.66)
      }
    }
    sizeB()
    // A very long next song: the record gives its room to the text. When that is not enough, the row gets higher and the page scrolls.
    const cut = () => wide && blockB.offsetHeight > b.clientHeight - 12
    if (record && cut()) {
      record.hidden = true
      sizeB()
    }
    if (cut()) page.style.setProperty('--need', `${blockB.offsetHeight + b.clientHeight - inside(b)}px`)
  }
  const again = useRef(fit)
  again.current = fit
  // The counts may have changed.
  useLayoutEffect(fit)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => again.current())
    watch.observe(left.current!)
    watch.observe(round.current!)
    let gone = false
    void document.fonts.ready.then(() => gone || again.current())
    return () => {
      gone = true
      watch.disconnect()
    }
  }, [])

  return (
    <>
      <Zone ref={left} className="flex flex-col justify-center border-ink p-(--pad) max-lg:order-1 max-lg:border-b">
        <div data-block>
          {/* The comma hangs below the line: the numeral keeps room for it. */}
          <div data-line className={cls('-ml-1.25 w-fit', open > 999 && 'pb-[0.12em]')}>
            <Count value={open} className="tracking-[-0.02em]" />
          </div>
          <h1 className="head mt-0.5 text-[clamp(26px,2.5vw,40px)]">{open === 0 ? 'You checked every song.' : open === 1 ? 'song left to check' : 'songs left to check'}</h1>
          <p ref={about} className="mt-1 font-display text-[15px]/[1.3] font-medium text-balance text-grey lining-nums">
            {open > 0 ? `${time(open * home.secondsPerSong)} of listening left, at your speed.` : 'Pick a group below to look at songs again.'}
            {both && ` After that, ${songs(trusted)} that ${trusted === 1 ? 'is' : 'are'} probably right.`}
          </p>
          <LibraryMap ref={map} kept={home.kept} marked={home.marked} open={open} after={(first ? trusted : 0) + (home.left.reviewed ?? 0)} />
        </div>
      </Zone>

      <Zone
        ref={round}
        tone={session ? 'tint' : 'paper'}
        style={session ? song(session.next.colour) : undefined}
        className="@container flex items-center justify-between gap-(--pad) border-ink p-(--pad) max-lg:order-2 max-lg:border-b lg:border-l xl:[container-type:size]"
      >
        {session ? (
          <>
            <div data-block className="min-w-0 flex-1">
              <p className="font-display text-[15px]/none font-bold">The round you started</p>
              <div data-line className="mt-[clamp(8px,1.4vh,14px)] flex w-fit items-baseline gap-x-3 gap-y-2 whitespace-nowrap">
                <Count value={session.done} />
                <h2 className="head text-[clamp(20px,1.8vw,28px)]">
                  of {songs(session.total)} done
                </h2>
              </div>
              <RoundRuler marks={session.marks} sweep className={`h-[clamp(26px,3.6vh,38px)] ${GAP}`} />
              <dl className={`grid grid-cols-[46px_minmax(0,1fr)] items-baseline border-y border-t-2 border-ink py-2 ${GAP}`}>
                <dt className="text-[13px]/[1.2] text-grey">Next</dt>
                <dd className="font-display text-base/[1.2] font-bold text-balance wrap-anywhere">
                  {session.next.title} <span className="font-medium">· {session.next.artist}</span>
                </dd>
              </dl>
              <Control tone="ink" end="right" wide className="mt-[clamp(10px,1.6vh,16px)]" onClick={() => onOpen()}>
                Continue swiping
              </Control>
            </div>
            <Record id={session.next.id} art={session.next.artworkUrl} colour={session.next.colour} turn={-14} className="w-[46cqw] flex-none max-lg:hidden xl:w-[min(100cqh,46cqw)]" />
          </>
        ) : (
          <div data-block className="max-w-130 min-w-0 flex-1">
            <p className="font-display text-[15px]/none font-bold">No round is open</p>
            <div data-line className="mt-[clamp(8px,1.4vh,14px)] flex w-fit items-baseline gap-x-3 gap-y-2 whitespace-nowrap">
              <Count value={next} />
              <h2 className="head text-[clamp(20px,1.8vw,28px)]">{songWord(next)} in the next round</h2>
            </div>
            {both && <p className="mt-2 font-display text-[15px]/[1.3] font-medium text-grey">New and doubtful ones first.</p>}
            {beginner && (
              <ol className={`ruled ${GAP}`}>
                {STEPS.map(([title, text], i) => (
                  <li key={title} className="grid grid-cols-[20px_118px_minmax(0,1fr)] items-baseline py-[clamp(4px,0.9vh,8px)]">
                    <span className="measure text-base">{i + 1}</span>
                    <b className="font-display text-[15px]/[1.2] font-bold">{title}</b>
                    <span className="small text-grey">{text}</span>
                  </li>
                ))}
              </ol>
            )}
            {next > 0 && (
              <Control tone="ink" end="right" wide className="mt-[clamp(10px,1.6vh,16px)]" onClick={() => onOpen({})}>
                Start swiping
              </Control>
            )}
          </div>
        )}
      </Zone>
    </>
  )
}
