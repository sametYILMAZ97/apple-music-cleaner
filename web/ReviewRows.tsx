import { motion } from 'motion/react'
import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { ReviewSong } from '../server/app.ts'
import { Control, Play } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { clock, number } from './measure.ts'
import { Panel } from './Panel.tsx'
import { isNow } from './ReviewSound.tsx'
import * as sound from './sound.ts'
import { cls, spring } from './ui.tsx'
import { smallArt } from './Vinyl.tsx'

/** What I should know about one song, under its title. A warning does not go away while I listen. */
const State = ({ song, going }: { song: ReviewSong; going: boolean }) =>
  going ? (
    <>
      {song.lastVersion && (
        <span className="state text-warn">
          <Icon name="warn" />
          No version of this song will be left
        </span>
      )}
      {song.trusted && (
        <span className="state">
          <Icon name="warn" />
          Liked on both Spotify and YouTube
        </span>
      )}
    </>
  ) : (
    <span className="state text-blue">
      <Icon name="check" />
      Stays in your library
    </span>
  )

type Now = ReturnType<typeof sound.useSound>
/** `now`: the sound, only for the row it belongs to. So a long list is not drawn again with each change of the sound. */
type RowProps = { song: ReviewSong; index: number; going: boolean; off: boolean; now: Now | null; onMark: (song: ReviewSong, remove: boolean) => void }

const Row = memo(function Row({ song, index, going, off, now, onMark }: RowProps) {
  const art = song.clip?.artworkUrl
  // Only the first ones move, so a long list is not slow.
  const Tag = index < 18 ? motion.li : ('li' as unknown as typeof motion.li)
  const enter = index < 18 && { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: index * 0.025 } }
  return (
    <Tag className={cls('snap-start', now && 'plays', !going && 'gone')} {...enter}>
      <div className="rv-grid py-1.25">
        <span className="mono quiet rv-wide">{number(index + 1)}</span>
        {/* The same as the play control, for the pointer. The keyboard has the control. */}
        <button type="button" tabIndex={-1} aria-hidden className="art rv-cover" disabled={off} onClick={() => sound.toggle(song)}>
          <Icon name="note" />
          {art && <img src={smallArt(art)} alt="" loading="lazy" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />}
          {now && (
            <span className="rv-veil">
              <Icon name={now.playing ? 'pause' : 'play'} />
            </span>
          )}
        </button>
        <div>
          <b className="rv-text">{song.title}</b>
          <span className="rv-text rv-under">{song.artist}</span>
          <span className="rv-text rv-under rv-more say quiet">
            {song.album}
            <span className="rv-short">
              {song.album && ' · '}
              <span className="mono">{clock(song.durationSec)}</span>
            </span>
          </span>
          <State song={song} going={going} />
        </div>
        <span className="rv-text rv-artist">{song.artist}</span>
        <span className="rv-text rv-album say quiet">{song.album}</span>
        <span className="mono rv-wide justify-self-end whitespace-nowrap">{clock(song.durationSec)}</span>
        <Play className="rv-listen" disabled={off} playing={!!now?.playing} label={`${song.title} by ${song.artist}`} onClick={() => sound.toggle(song)} />
        <Control className="w-21" disabled={off} onClick={() => onMark(song, !going)} aria-label={going ? `Keep ${song.title} by ${song.artist}` : `Undo, mark ${song.title} by ${song.artist} again`}>
          {going ? 'Keep' : 'Undo'}
        </Control>
      </div>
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
      // The last row has no line of its own: the one of the foot is right below it.
      box.querySelector('[data-foot]')?.removeAttribute('data-foot')
      if (rest && floor - low <= 2) box.children[last - 1]?.setAttribute('data-foot', '')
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
      // The height of the text alone with the line below it, without the room of the row.
      const needs = rows().map((row) => row.firstElementChild!.getBoundingClientRect().height + 1)
      let fits = 0
      for (let sum = 0; fits < needs.length; fits++) if ((sum += Math.max(least, needs[fits])) > room) break
      // Short lists stay at the top with their least height.
      let height = least
      if (fits && fits < needs.length) {
        // There is a limit: one very long song here must not make every row of the list very high.
        let high = least + 60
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

/** The marked songs. Songs I took off the list stay in it until I leave, so a wrong click is easy to repair. */
export function ReviewRows({ rows, going, off, onMark }: { rows: ReviewSong[]; going: Set<string>; off: boolean; onMark: RowProps['onMark'] }) {
  const now = sound.useSound()
  const { list, end, first, last } = useWholeRows(rows.length, rows)
  // 28 px are enough for 999. A longer number gets a wider column, for all rows the same.
  const digits = number(rows.length).length
  const style = digits > 3 ? ({ '--no': `${Math.ceil(digits * 8.5)}px` } as CSSProperties) : undefined
  return (
    <Panel as="main" area="songs" className="@container flex flex-col overflow-hidden" style={style}>
      <div className="cols rv-grid" aria-hidden>
        <span className="rv-wide">No.</span>
        <span />
        <span>Song</span>
        <span className="rv-artist">Artist</span>
        <span className="rv-album">Album</span>
        <span className="rv-wide justify-self-end">Length</span>
        <span className="rv-listen">Listen</span>
        <span />
      </div>
      <ol ref={list} className="songs rv-songs relative min-h-0 lg:flex-1 lg:snap-y lg:snap-mandatory lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain">
        {rows.map((song, index) => (
          <Row key={song.id} song={song} index={index} going={going.has(song.id)} off={off} now={isNow(now, song.id) ? now : null} onMark={onMark} />
        ))}
        <li ref={end} className="rv-end" aria-hidden />
      </ol>
      <p className="foot rv-foot say max-lg:hidden">
        <span>
          Songs {number(first)} to {number(Math.max(first, last))} of {number(rows.length)}
        </span>
        {last < rows.length && <span>Scroll for more</span>}
      </p>
    </Panel>
  )
}
