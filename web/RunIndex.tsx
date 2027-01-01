import { memo, useLayoutEffect, useRef, useState } from 'react'
import type { ReportItem } from '../server/batch.ts'
import { Icon } from './Icon.tsx'
import { number } from './measure.ts'
import { calm, cls } from './ui.tsx'
import { plain, smallArt } from './Vinyl.tsx'

/** How a row looks. Plain: nothing is known about the song yet, or nothing has to be said. */
type RowLook = 'deleted' | 'skipped' | 'now' | 'left' | 'plain'
/** One list of the index, under its head. */
export type Part = { title: string; text?: string; look: (item: ReportItem) => RowLook; items: ReportItem[] }

/** The least height of a row, and how much it may grow when there is room left. */
const ROW = 46
const MORE = 12
/** Narrower than this the index has one column. */
const TWO = 470

type RowProps = Pick<ReportItem, 'songId' | 'title' | 'artist' | 'artworkUrl' | 'note'> & { no: number; look: RowLook }

// A list can have hundreds of songs, and the server answers all the time. So only a row that changed is drawn again.
const Row = memo(({ songId, title, artist, artworkUrl, note, no, look }: RowProps) => {
  const now = look === 'now'
  const second = now ? 'text-white' : 'text-grey'
  return (
    <li
      aria-current={now || undefined}
      className={cls(
        'flex min-h-(--row) snap-start scroll-mt-(--head) items-center gap-2.5 border-b py-1 pr-2 pl-1',
        now ? 'border-ink bg-ink' : 'border-hair',
        // The reason is easy to read over the whole width.
        look === 'skipped' && 'col-span-full',
      )}
    >
      <span className={cls('min-w-5 flex-none text-right text-[12px]/none font-medium', second)}>{number(no)}</span>
      <span className={cls('art size-8.5', look === 'left' && 'grayscale')} style={{ background: plain({ id: songId }) }}>
        {artworkUrl && <img key={artworkUrl} className="size-full object-cover" src={smallArt(artworkUrl)} alt="" loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} />}
      </span>
      <span className={cls('min-w-0 flex-1 text-[12.5px]/[1.15] wrap-anywhere', second)}>
        <b className={cls('block font-display text-[14px]/[1.14] font-bold [font-stretch:94%]', now ? 'text-white' : look === 'left' ? 'text-grey' : 'text-ink')}>{title}</b>
        {artist}
        {note && <span className="mt-px block text-warn">{note}</span>}
      </span>
      {look === 'deleted' && <Icon name="check" className="size-3 text-grey" />}
      {(look === 'skipped' || now) && <span className={cls('flex-none text-[12px]/none font-semibold', now ? 'text-white' : 'text-warn')}>{now ? 'Now' : 'Skipped'}</span>}
    </li>
  )
})

/**
 * The songs of a run, ruled like a printed index. Each list has its own head, and the head stays in view while its rows scroll.
 * Only whole rows are in view. `now`: the song that goes now. The index moves with it, so it is the third line in view.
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
        const head = part.querySelector('h2')!.offsetHeight
        part.style.setProperty('--head', `${head}px`)
        return [...part.querySelectorAll('li')].map((li) => ({ top: li.offsetTop, bottom: li.offsetTop + li.offsetHeight, head }))
      })
    }
    /** The last row that is whole when the index stands at this place. */
    const lastAt = (place: number) => {
      const i = rows.findIndex((r) => r.bottom > place + el.clientHeight + 0.5)
      return i < 0 ? rows.length - 1 : i - 1
    }
    /** The row that must be the first one, so the song of now is in the third line. Undefined when the index does not follow. */
    const wanted = () => {
      const li = el.querySelector<HTMLElement>('[aria-current]')
      if (!li || away.current) return undefined
      const tops = [...new Set(rows.map((r) => r.top))]
      const line = tops.indexOf(li.offsetTop)
      const head = li.closest('section')!.querySelector('h2')!.offsetHeight
      // With very high rows it stands in the second or the first line, so all of it is in view.
      const top = tops.slice(Math.max(0, line - 2), line).find((t) => li.offsetTop + li.offsetHeight <= t - head + el.clientHeight) ?? li.offsetTop
      return rows.findIndex((r) => r.top === top)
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
      el.style.setProperty('--cols', el.clientWidth >= TWO ? '2' : '1')
      el.style.setProperty('--row', `${ROW}px`)
      end.current!.style.height = '0'
      foot.hidden = true
      read()
      if (rows.length && scrolls()) {
        foot.hidden = rows[rows.length - 1].bottom <= el.clientHeight
        const start = foot.hidden ? 0 : (wanted() ?? 0)
        // The rows in view share the room that is left.
        const place = stand(rows[start])
        const last = lastAt(place)
        const lines = new Set(rows.slice(start, last + 1).map((r) => r.top)).size
        if (lines) el.style.setProperty('--row', `${ROW + Math.min(MORE, Math.max(0, (place + el.clientHeight - rows[last].bottom) / lines - 0.1))}px`)
        read()
        if (!foot.hidden) {
          // Room below the last row, so the index can also stand on a whole row at its end, and the song of now can always be in the third line.
          const bottom = rows[rows.length - 1].bottom
          const final = rows.find((r) => bottom - stand(r) <= el.clientHeight) ?? rows[rows.length - 1]
          end.current!.style.height = `${Math.max(stand(final), stand(rows[start])) + el.clientHeight - bottom}px`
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

  let no = 0
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={box}
        tabIndex={view ? 0 : undefined}
        role="region"
        aria-label="Songs"
        onScroll={() => work.current.look()}
        className="relative min-h-0 flex-1 [scrollbar-width:none] focus-visible:-outline-offset-2 lg:snap-y lg:snap-mandatory lg:overflow-y-auto"
      >
        {shown.map((part) => (
          <section key={part.title} className="not-first:mt-4">
            <h2 className="head sticky top-0 z-1 flex items-baseline justify-between gap-3.5 border-b-2 border-ink bg-paper pb-2.5 max-lg:static">
              <span className="whitespace-nowrap">
                {part.title} <b className="measure text-[25px]">{number(part.items.length)}</b>
              </span>
              {part.text && <span className="small quiet text-right tracking-normal">{part.text}</span>}
            </h2>
            <ol className="grid grid-cols-[repeat(var(--cols,1),minmax(0,1fr))] gap-x-[clamp(18px,2vw,32px)]">
              {part.items.map((i) => (
                <Row key={i.songId} songId={i.songId} title={i.title} artist={i.artist} artworkUrl={i.artworkUrl} note={i.note} no={++no} look={part.look(i)} />
              ))}
            </ol>
          </section>
        ))}
        <div ref={end} aria-hidden />
      </div>
      <p className="small quiet flex h-8.5 flex-none items-center justify-between border-t border-ink [&[hidden]]:hidden" hidden>
        <span>{view && `Songs ${number(view[0] + 1)} to ${number(view[1] + 1)} of ${number(total)}`}</span>
        <span>Scroll for more</span>
      </p>
    </div>
  )
}
