import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import type { Card, Related } from '../server/app.ts'
import { Play } from './Control.tsx'
import { clock } from './measure.ts'
import * as sound from './sound.ts'
import { likedLabel } from './SwipeState.ts'
import { calm, cls, Fact, Ruled, spring } from './ui.tsx'
import { smallArt } from './Vinyl.tsx'

const dots = (...parts: (string | number)[]) => parts.filter(Boolean).join(' · ')

/** The least size of the record in one column: it is what I throw. */
const GRAB = 180
/** What gives way for it, one after the other: the facts take one line, the other version goes, then the title, the artist and the tag get less room. See `data-slim` in style.css. */
const SLIM = ['facts', 'facts also', 'facts also title', 'facts also title tag']

/** The title in px, and how far the rest of the column gave way for it (`data-fit`, see style.css). */
function fit(title: HTMLElement, column: HTMLElement, spread: HTMLElement) {
  const artist = parseFloat(getComputedStyle(title.nextElementSibling!).fontSize)
  column.style.height = ''
  column.dataset.fit = ''
  title.style.overflowWrap = 'normal'
  const set = (size: number) => (title.style.fontSize = `${size}px`)
  const fits = (size: number, lines: number) => title.scrollWidth <= title.clientWidth + 1 && Math.round(title.offsetHeight / (size * 0.88)) <= lines

  const zone = spread.parentElement!
  delete zone.dataset.slim
  // One column: two lines, from 44 px down to 22. Then it takes the lines it needs.
  if (innerWidth < 1024) {
    let size = 44
    for (set(size); size > 22 && !fits(size, 2); ) set((size -= 2))
    if (!fits(size, 2)) title.style.overflowWrap = 'anywhere'
    const disc = spread.querySelector<HTMLElement>('.sw-disc')!
    for (const slim of SLIM) {
      // Before the title is cut it gets smaller.
      if (slim.includes('title')) while (disc.clientHeight < GRAB && size > 22) set((size -= 2))
      if (disc.clientHeight >= GRAB) return
      zone.dataset.slim = slim
    }
    return
  }

  const big = Math.max(84, Math.min(innerWidth * 0.108, 216))
  // The text is as high as the record. When it must, it may use all the room above the time.
  const record = column.clientHeight
  const room = spread.clientHeight - 24
  const holds = (size: number, most: number, lines: number) => {
    set(size)
    column.style.height = 'auto'
    const high = column.offsetHeight
    column.style.height = `${most}px`
    return high <= most && fits(size, lines)
  }
  const attempt = (most: number, lines: number, least: number) => {
    const last = Math.floor(least)
    for (let step = 20; step > 1; step--) {
      const size = Math.round((big * step) / 20)
      // The steps are wide, so the least size is tried too.
      if (size <= last) return holds(last, most, lines)
      if (holds(size, most, lines)) return true
    }
    return false
  }
  // It never gets smaller than 1.5 times the artist. Before that the other versions give way, then the height, then the facts.
  const floor = artist * 1.5
  if (attempt(record, 6, floor)) return
  column.dataset.fit = 'tight'
  if (attempt(record, 6, floor)) return
  if (attempt(Math.max(record, room), 9, floor)) return
  column.dataset.fit = 'least'
  if (attempt(Math.max(record, room), 9, floor)) return
  // A long word stays whole when it is only a little too wide.
  for (let size = Math.floor(floor) - 1; size >= 28; size--) if (holds(size, Math.max(record, room), 9)) return
  // Still too much: now it may get small, and a very long word may break. Nothing is cut.
  title.style.overflowWrap = 'anywhere'
  attempt(Math.max(record, room), 99, 14)
}

/** Another version of the song: its cover, its text and its own play control. */
function Version({ song, playing }: { song: Related; playing: boolean }) {
  const art = song.clip?.artworkUrl
  return (
    <div className={cls('sw-also', !art && 'bare')}>
      {art && <img className="art" src={smallArt(art)} alt="" draggable={false} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}
      <p>
        <b>{song.title}</b>
        <span className="long">{dots(song.artist, song.album, clock(song.durationSec))}</span>
        <span className="short"> · {clock(song.durationSec)}</span>
      </p>
      <Play playing={playing} label={`${song.title} by ${song.artist}`} onClick={() => sound.toggle(song)} />
    </div>
  )
}

type Props = {
  card: Card
  /** The other version that plays now. */
  playing: string | null
}

function Column({ card, playing }: Props) {
  const column = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const label = likedLabel(card)
  const { related } = card
  // The same card comes again with every answer of the server. Only another text needs another size.
  const text = JSON.stringify([label, card.title, card.artist, card.album, card.year, related.map((r) => [r.id, !!r.clip?.artworkUrl])])
  useLayoutEffect(() => {
    // The room for the text and the record.
    const spread = column.current!.parentElement!
    const again = () => column.current && fit(title.current!, column.current, spread)
    again()
    void document.fonts.ready.then(again)
    const watch = new ResizeObserver(again)
    watch.observe(spread)
    return () => watch.disconnect()
  }, [text])
  return (
    <motion.section
      ref={column}
      className="sw-text"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: calm() ? 0 : 0.12 } }}
      transition={calm() ? { duration: 0 } : spring}
    >
      {label && <p className="sw-tag">{label}</p>}
      <h1 ref={title} className="poster">{card.title}</h1>
      <p className="sw-by">{card.artist}</p>
      <div className="sw-more">
        <Ruled lines="ink">
          {card.album && <Fact label="Album">{card.album}</Fact>}
          {card.year > 0 && <Fact label="Year" measure>{card.year}</Fact>}
          <Fact label="Length" measure>{clock(card.durationSec)}</Fact>
        </Ruled>
        {related.length > 0 && <p className="sw-also-head">You also have</p>}
        {related.slice(0, 2).map((r) => <Version key={r.id} song={r} playing={playing === r.id} />)}
        {/* In the small form only one version shows, so the line counts one more. */}
        {related.length > 2 && <p className="sw-rest long">and {related.length - 2} more</p>}
        {related.length > 1 && <p className="sw-rest short">and {related.length - 1} more</p>}
      </div>
    </motion.section>
  )
}

/** The text of the song, left of the record. It never turns and never moves with the record. */
export const SwipeText = (props: Props) => (
  <AnimatePresence mode="wait" initial={false}>
    <Column key={props.card.id} {...props} />
  </AnimatePresence>
)

/** One column: the facts in one line below the record, and one other version. */
export const SwipeLine = ({ card, playing }: Pick<Props, 'card' | 'playing'>) => (
  <div className="sw-line">
    {/* On a low screen the album is cut, never the year and the length. */}
    <p>
      <span>{card.album}</span>
      <span>
        {card.album && ' · '}
        {dots(card.year, clock(card.durationSec))}
      </span>
    </p>
    {card.related[0] && (
      <div>
        <p>
          You also have <b>{card.related[0].title}</b>
          {card.related.length > 1 && ` and ${card.related.length - 1} more`}
        </p>
        <Play playing={playing === card.related[0].id} label={`${card.related[0].title} by ${card.related[0].artist}`} onClick={() => sound.toggle(card.related[0])} />
      </div>
    )}
  </div>
)
