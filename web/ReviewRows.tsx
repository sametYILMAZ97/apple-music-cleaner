import { motion } from 'motion/react'
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ReviewSong } from '../server/app.ts'
import { song as colourOf } from './Band.tsx'
import { Control, Play } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { clock, number } from './measure.ts'
import { isNow, PlaceLine } from './ReviewSound.tsx'
import * as sound from './sound.ts'
import { cls, spring } from './ui.tsx'
import { smallArt } from './Vinyl.tsx'

/*
 * Number, cover, song, album, length, note, listen, Keep.
 * In a window under 74rem the album and the note stand under the artist, and under 40rem the length too: else a word would not fit its column.
 */
const COLS = cls(
  'grid items-center gap-x-[clamp(10px,1vw,16px)]',
  'grid-cols-[40px_minmax(0,1fr)_var(--h)_84px] sm:grid-cols-[26px_40px_minmax(0,1fr)_44px_var(--h)_84px]',
  'min-[74rem]:grid-cols-[26px_40px_minmax(0,2.2fr)_minmax(0,.9fr)_44px_minmax(0,1.3fr)_var(--h)_84px]',
)
const WIDE = 'max-[74rem]:hidden'
const NARROW = 'min-[74rem]:hidden'
const LINE = 'block wrap-anywhere text-balance'

/** What I should know about one song. A warning does not go away while I listen. */
function Note({ song, going, className }: { song: ReviewSong; going: boolean; className?: string }) {
  const lines: [text: string, warn: boolean][] = going
    ? [...(song.lastVersion ? [['No version of this song will be left', true] as [string, boolean]] : []), ...(song.trusted ? [['Liked on both Spotify and YouTube', true] as [string, boolean]] : [])]
    : [['Stays in your library', false]]
  return (
    <span className={cls('grid gap-0.5 text-[13px] leading-tight', className)}>
      {lines.map(([text, warn]) => (
        <span key={text} className={cls('flex gap-1.5', warn ? 'text-warn' : 'font-semibold text-blue')}>
          <Icon name={warn ? 'warn' : 'check'} className="mt-px size-3.5" />
          <span className="min-w-0 wrap-anywhere text-balance">{text}</span>
        </span>
      ))}
    </span>
  )
}

type Now = ReturnType<typeof sound.useSound>
/** `now`: the sound, only for the row it belongs to. So a long list is not drawn again with each change of the sound. */
type RowProps = { song: ReviewSong; index: number; going: boolean; off: boolean; now: Now | null; onMark: (song: ReviewSong, remove: boolean) => void }

const Row = memo(function Row({ song, index, going, off, now, onMark }: RowProps) {
  const plays = !!now
  const playing = plays && now.playing
  const art = song.clip?.artworkUrl
  const grey = cls('transition-colors duration-300', !going && 'text-grey')
  // Only the first ones move, so a long list is not slow.
  const Tag = index < 18 ? motion.li : ('li' as unknown as typeof motion.li)
  const enter = index < 18 && { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: index * 0.025 } }
  return (
    <Tag
      // The row goes from edge to edge, so the colour of the song that plays can do the same. Its room comes from the list, see useWholeRows.
      className={cls('relative flex min-h-[max(var(--row,0px),calc(var(--h)+14px))] w-[100cqw] snap-start items-center px-(--pad)', plays && 'on-tint')}
      style={plays ? colourOf(song.clip?.colour) : undefined}
      {...enter}
    >
      <div className={cls(COLS, 'w-full py-1')}>
        {/* A number with four digits goes out to the left, into the padding, never onto the cover. */}
        <span className="flex justify-end text-[13px] leading-none font-medium text-grey max-sm:hidden">{number(index + 1)}</span>
        {/* The same as the play control, for the pointer. The keyboard has the control. */}
        <button type="button" tabIndex={-1} aria-hidden className="art relative grid size-10 place-items-center bg-tint text-soft" disabled={off} onClick={() => sound.toggle(song)}>
          <Icon name="note" />
          {art && <img src={smallArt(art)} alt="" loading="lazy" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} className={cls('absolute inset-0 size-full object-cover transition-[filter] duration-300', !going && 'grayscale')} />}
        </button>
        <div className="min-w-0 font-display">
          <b className={cls(LINE, grey, 'text-[16px] leading-[1.15] font-bold')}>{song.title}</b>
          <span className={cls(LINE, grey, 'text-[14px] leading-tight font-medium')}>{song.artist}</span>
          <span className={cls(LINE, NARROW, 'font-sans text-[13px] leading-tight text-grey')}>
            {song.album}
            <span className="sm:hidden">
              {song.album && ' · '}
              {clock(song.durationSec)}
            </span>
          </span>
          <Note song={song} going={going} className={cls(NARROW, 'mt-0.5')} />
        </div>
        <span className={cls(LINE, WIDE, 'text-[13px] leading-tight text-grey')}>{song.album}</span>
        <span className={cls('measure text-right text-[15px] max-sm:hidden', grey)}>{clock(song.durationSec)}</span>
        <Note song={song} going={going} className={WIDE} />
        <Play disabled={off} playing={playing} label={`${song.title} by ${song.artist}`} onClick={() => sound.toggle(song)} />
        <Control
          className="w-21 justify-center gap-1.5 px-0"
          disabled={off}
          onClick={() => onMark(song, !going)}
          aria-label={going ? `Keep ${song.title} by ${song.artist}` : `Undo, mark ${song.title} by ${song.artist} again`}
        >
          {going && <Icon name="check" className="sign size-4" />}
          {going ? 'Keep' : 'Undo'}
        </Control>
      </div>
      <span className={cls('absolute inset-x-(--pad) bottom-0 h-px', plays ? 'bg-ink' : 'bg-hair')}>{plays && <PlaceLine placed={now.placed} />}</span>
    </Tag>
  )
})

/**
 * Only whole rows are in view. The rows that fit share the height of the list, so the last one ends at its floor.
 * A row grows with its text, so after a scroll a part of a row can be left at the floor: that part is hidden until the next scroll.
 * Gives the first and the last row in view.
 */
function useWholeRows(count: number, content: unknown) {
  const list = useRef<HTMLOListElement>(null)
  const end = useRef<HTMLLIElement>(null)
  const fit = useRef(() => {})
  const [view, setView] = useState({ first: 1, last: 0 })

  useLayoutEffect(() => {
    const box = list.current!
    // The last child is the free room after the last song.
    const rows = () => [...box.children].slice(0, -1) as HTMLElement[]
    let timer = 0
    // Measured once, and not for each step of a scroll.
    let room = 0
    let ends: number[] = []

    /** Counts the rows in view. `rest`: the list stands still, so a part of a row may be hidden. */
    function look(rest: boolean) {
      if (!scrolls()) return
      const top = box.scrollTop
      const floor = top + room
      let first = 0
      let last = 0
      let low = top
      // Two pixels of room, because heights are not whole numbers.
      for (let i = 0; i < ends.length && ends[i] <= floor + 2; i++) {
        if (!first && (ends[i - 1] ?? 0) >= top - 2) first = i + 1
        if (first) [last, low] = [i + 1, ends[i]]
      }
      // A row that is higher than the whole list.
      first ||= 1 + ends.findIndex((end) => end > top + 2)
      const cut = rest && last >= first && last < count ? Math.max(0, floor - low) : 0
      box.style.clipPath = cut > 2 ? `inset(0 0 ${cut}px)` : ''
      setView((old) => (old.first === first && old.last === last ? old : { first, last }))
    }
    const scrolls = () => getComputedStyle(box).overflowY === 'auto'

    fit.current = () => {
      if (!scrolls()) {
        box.style.removeProperty('--row')
        box.style.clipPath = ''
        end.current!.style.height = '0'
        return
      }
      room = box.clientHeight
      const least = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--h')) + 14
      // The height of the text alone, without the room of the row.
      const needs = rows().map((row) => row.firstElementChild!.getBoundingClientRect().height)
      let fits = 0
      for (let sum = 0; fits < needs.length; fits++) if ((sum += Math.max(least, needs[fits])) > room) break
      // Short lists stay at the top with their least height.
      let height = least
      if (fits && fits < needs.length) {
        // Not much more: one very long song here must not make every row of the list high.
        let high = least + 12
        for (let k = 0; k < 14; k++) {
          const middle = (height + high) / 2
          if (needs.slice(0, fits).reduce((sum, n) => sum + Math.max(middle, n), 0) <= room) height = middle
          else high = middle
        }
      }
      // Browsers lay out in steps of 1/64 px. Without this the sums below would drift away in a long list.
      height = Math.floor(height * 64) / 64
      box.style.setProperty('--row', `${height}px`)
      // Free room after the last song, so the list also ends with a whole row at its top.
      let tail = 0
      for (let i = needs.length - 1; i >= 0 && tail + Math.max(height, needs[i]) <= room + 1; i--) tail += Math.max(height, needs[i])
      end.current!.style.height = fits < needs.length ? `${Math.max(0, room - tail)}px` : '0'
      let sum = 0
      ends = needs.map((n) => (sum += Math.max(height, n)))
      look(true)
    }

    const scroll = () => {
      look(false)
      clearTimeout(timer)
      timer = window.setTimeout(() => look(true), 140)
    }
    // A control in a hidden part of a row gets the focus from the keyboard: show its whole row.
    const focus = (e: FocusEvent) => scrolls() && (e.target as HTMLElement).closest('li')?.scrollIntoView({ block: 'nearest' })
    const watch = new ResizeObserver(() => fit.current())
    watch.observe(box)
    void document.fonts.ready.then(() => fit.current())
    box.addEventListener('scroll', scroll, { passive: true })
    box.addEventListener('focusin', focus)
    return () => {
      clearTimeout(timer)
      watch.disconnect()
      box.removeEventListener('scroll', scroll)
      box.removeEventListener('focusin', focus)
    }
  }, [count])
  useLayoutEffect(() => fit.current(), [count, content])
  return { list, end, ...view }
}

/** The marked songs as a printed index. Songs I took off the list stay in it until I leave, so a wrong click is easy to repair. */
export function ReviewRows({ rows, going, off, onMark }: { rows: ReviewSong[]; going: Set<string>; off: boolean; onMark: RowProps['onMark'] }) {
  const now = sound.useSound()
  const { list, end, first, last } = useWholeRows(rows.length, rows)
  const head = (text: ReactNode, className?: string) => <span className={className}>{text}</span>
  return (
    <>
      <div className={cls(COLS, 'mx-(--pad) h-9.5 flex-none border-b-2 border-ink text-[13px] leading-none text-grey')} aria-hidden>
        {head('', 'max-sm:hidden')}
        {head('')}
        {head('Song')}
        {head('Album', WIDE)}
        {head('Length', 'text-right max-sm:hidden')}
        {head('Note', WIDE)}
        {head('Listen')}
        {head('')}
      </div>
      <ol ref={list} className="relative min-h-0 lg:flex-1 lg:snap-y lg:snap-mandatory lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain">
        {rows.map((song, index) => (
          <Row key={song.id} song={song} index={index} going={going.has(song.id)} off={off} now={isNow(now, song.id) ? now : null} onMark={onMark} />
        ))}
        <li ref={end} aria-hidden />
      </ol>
      <p className="mx-(--pad) flex h-10 flex-none items-center justify-between border-t border-ink text-[13px] leading-none text-grey max-lg:hidden">
        <span>
          Songs {number(first)} to {number(Math.max(first, last))} of {number(rows.length)}
        </span>
        {last < rows.length && <span>Scroll for more</span>}
      </p>
    </>
  )
}
