import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { ReportItem } from '../server/batch.ts'
import { Icon } from './Icon.tsx'
import { number } from './measure.ts'
import { shared } from './RunMeasure.ts'
import { calm, cls } from './ui.tsx'
import { plain, smallArt } from './Vinyl.tsx'

/** How a row looks. Plain: nothing is known about the song yet, or the head of the list says it. */
type RowLook = 'deleted' | 'skipped' | 'now' | 'left' | 'plain'
/** One list of the index, under its head. */
export type Part = { title: string; text?: string; look: (item: ReportItem) => RowLook; items: ReportItem[] }

/** How much a row may grow when there is room left. */
const MORE = 16

type RowProps = Pick<ReportItem, 'songId' | 'title' | 'artist' | 'artworkUrl' | 'note'> & { no: number; look: RowLook }

// A list can have hundreds of songs, and the server answers all the time. So only a row that changed is drawn again.
const Row = memo(({ songId, title, artist, artworkUrl, note, no, look }: RowProps) => (
  <li aria-current={look === 'now' || undefined} className={cls(look === 'now' && 'plays', look === 'left' && 'left')}>
    <span className="mono">{number(no)}</span>
    <span className="art" style={{ background: plain({ id: songId }) }}>
      {artworkUrl && <img key={artworkUrl} className="size-full object-cover" src={smallArt(artworkUrl)} alt="" loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} />}
    </span>
    <div className="min-w-0">
      <b>{title}</b>
      <p className="say">{artist}</p>
      {note && (
        <p className="state text-warn">
          <Icon name="warn" />
          <span>{note}</span>
        </p>
      )}
    </div>
    {look === 'deleted' && <Icon name="check" className="text-grey" />}
    {(look === 'skipped' || look === 'now') && <span className={cls('mark', look)}>{look === 'now' ? 'Now' : 'Skipped'}</span>}
  </li>
))

/**
 * The songs of a run. Each list has its own head and starts with 1, and the head stays in view while its rows scroll.
 * Only whole rows are in view. `now`: the song that goes now. The list moves with it, so it is the third row in view, or lower near the end.
 */
export function RunIndex({ parts, now }: { parts: Part[]; now?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<[first: number, last: number] | null>(null)
  /** He scrolled by himself. The next song brings the index back. */
  const away = useRef(false)
  const followed = useRef<string | undefined>(undefined)
  const shown = parts.filter((p) => p.items.length)
  const total = shown.reduce((sum, p) => sum + p.items.length, 0)

  const work = useRef({ measure(_smooth?: boolean) {}, look() {} })
  useLayoutEffect(() => {
    const el = box.current!
    const foot = el.nextElementSibling as HTMLElement
    type Spot = { top: number; bottom: number; head: number }
    let rows: Spot[] = []
    /** The first row in view. */
    let first = 0
    /** Where the index stands when this row is the first one under its head. */
    const stand = (r: Spot) => r.top - r.head
    /** In one column the page scrolls, not the index. */
    const scrolls = () => getComputedStyle(el).overflowY !== 'visible'
    const read = () => {
      rows = [...el.querySelectorAll('section')].flatMap((part) => {
        const head = part.querySelector('header')!.offsetHeight
        part.style.setProperty('--head', `${head}px`)
        return [...part.querySelectorAll('li')].map((li) => ({ top: li.offsetTop, bottom: li.offsetTop + li.offsetHeight, head }))
      })
    }
    /** The last row that is whole when the index stands at this place. */
    const lastAt = (place: number) => {
      const i = rows.findIndex((r) => r.bottom > place + el.clientHeight + 0.5)
      return i < 0 ? rows.length - 1 : i - 1
    }
    /** The first row that can be the first one in view when the list stands at its end. */
    const final = () => Math.max(0, rows.findIndex((r) => rows[rows.length - 1].bottom - stand(r) <= el.clientHeight))
    /** The row that must be the first one, so the song of now is in the third line. Undefined when the index does not follow. */
    const wanted = () => {
      const li = el.querySelector<HTMLElement>('[aria-current]')
      if (!li || away.current) return undefined
      const at = rows.findIndex((r) => r.top === li.offsetTop)
      // With very high rows it stands in the second or the first line, so all of it is in view.
      const third = rows.findIndex((r, i) => i >= at - 2 && rows[at].bottom <= stand(r) + el.clientHeight)
      // Near the end there is nothing more to show below it.
      return Math.min(third < 0 ? at : Math.min(third, at), final())
    }

    /** Cuts the row at the lower edge that is not whole, and says which songs are in view. */
    const look = () => {
      if (foot.hidden || !rows.length) {
        el.style.clipPath = ''
        return setView(null)
      }
      const place = el.scrollTop
      first = Math.max(0, rows.findIndex((r) => stand(r) >= place - 2))
      const last = Math.max(first, lastAt(place))
      el.style.clipPath = `inset(0 0 ${Math.max(0, place + el.clientHeight - rows[last].bottom)}px 0)`
      setView((old) => (old?.[0] === first && old[1] === last ? old : [first, last]))
    }

    const measure = (smooth = false) => {
      const kept = first
      // The browser must not move the index by itself while the rows change.
      el.style.scrollSnapType = 'none'
      el.style.removeProperty('--row')
      end.current!.style.height = '0'
      foot.hidden = true
      read()
      if (rows.length && scrolls()) {
        foot.hidden = rows[rows.length - 1].bottom <= el.clientHeight
        const start = foot.hidden ? 0 : (wanted() ?? 0)
        // The rows in view share the room that is left.
        const place = stand(rows[start])
        const last = lastAt(place)
        const seen = rows.slice(start, last + 1).map((r) => r.bottom - r.top)
        if (seen.length) el.style.setProperty('--row', `${shared(seen, place + el.clientHeight - rows[last].bottom, MORE)}px`)
        read()
        if (!foot.hidden) {
          // Room below the last row, so the list can also stand on a whole row at its end.
          end.current!.style.height = `${Math.max(0, stand(rows[final()]) + el.clientHeight - rows[rows.length - 1].bottom)}px`
          const goal = wanted()
          const from = stand(rows[Math.min(goal !== undefined && !smooth ? goal : kept, rows.length - 1)])
          if (Math.abs(el.scrollTop - from) > 1) el.scrollTop = from
          el.style.scrollSnapType = ''
          if (goal !== undefined && smooth && goal !== kept) el.scrollTo({ top: stand(rows[goal]), behavior: 'smooth' })
        }
      }
      look()
    }
    work.current = { measure, look }
    const resized = () => measure()
    // Only after this the browser tells about a new size.
    const watch = new ResizeObserver(resized)
    watch.observe(el)
    void document.fonts.ready.then(() => box.current && measure())
    const mine = () => (away.current = true)
    for (const name of ['wheel', 'touchmove', 'keydown'] as const) el.addEventListener(name, mine, { passive: true })
    return () => watch.disconnect()
  }, [])

  // A row can get another height with its state.
  const states = shown.map((p) => p.items.map((i) => p.look(i)).join()).join('|')
  useLayoutEffect(() => {
    const next = followed.current !== undefined && followed.current !== now
    if (followed.current !== now) away.current = false
    followed.current = now
    work.current.measure(next && !calm())
  }, [states, now])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={box} tabIndex={view ? 0 : undefined} role="region" aria-label="Songs" onScroll={() => work.current.look()} className="ru-view">
        {shown.map((part) => (
          <section key={part.title}>
            <header className="ru-head">
              <h2 className="head">
                {part.title}
                <b>{number(part.items.length)}</b>
              </h2>
              {part.text && <p className="say quiet">{part.text}</p>}
            </header>
            <ol className="songs ru-rows" style={{ '--digits': number(part.items.length).length } as CSSProperties}>
              {part.items.map((i, n) => (
                <Row key={i.songId} songId={i.songId} title={i.title} artist={i.artist} artworkUrl={i.artworkUrl} note={i.note} no={n + 1} look={part.look(i)} />
              ))}
            </ol>
          </section>
        ))}
        <div ref={end} aria-hidden />
      </div>
      <p className="foot ru-foot say" hidden>
        <span>{view && `Songs ${number(view[0] + 1)} to ${number(view[1] + 1)} of ${number(total)}`}</span>
        {view && view[1] + 1 < total && <span>Scroll for more</span>}
      </p>
    </div>
  )
}
