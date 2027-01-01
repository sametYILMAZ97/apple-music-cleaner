import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { number } from './measure.ts'
import { libraryScale, songMarks, type SongState } from './RunMeasure.ts'
import { cls, useSize } from './ui.tsx'

/** One line with the largest numerals. It starts at the size of the design and gets smaller until it is not wider than its zone. */
export function Fit({ className, label, children }: { className?: string; label?: string; children: ReactNode }) {
  const line = useRef<HTMLDivElement>(null)
  const fit = () => {
    const el = line.current
    if (!el) return
    el.style.fontSize = ''
    let size = parseFloat(getComputedStyle(el).fontSize)
    while (el.offsetWidth > el.parentElement!.clientWidth && size > 24) el.style.fontSize = `${(size -= 2)}px`
  }
  // A new count can be wider than the old one.
  useLayoutEffect(fit)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(fit)
    watch.observe(line.current!.closest('.zone')!)
    void document.fonts.ready.then(fit)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={line} className={cls('flex w-max text-[min(24cqw,30cqh)] whitespace-nowrap', className)} role={label && 'img'} aria-label={label}>
      {children}
    </div>
  )
}

/** From the count before to the count now: one tall mark for each song the library lost. */
export function LibraryScale({ before, after }: { before: number; after: number }) {
  const box = useRef<HTMLDivElement>(null)
  const { width } = useSize(box)
  const scale = libraryScale(before, after, width)
  // The marks grow from left to right.
  const grow = (x: number) => ({ left: x, animationDelay: `${Math.round((x / width) * 250)}ms` })
  return (
    <div ref={box} className="relative mt-[clamp(4px,1.2cqh,12px)] h-11" aria-hidden>
      {scale && (
        <>
          <span className="absolute inset-x-0 top-5 h-px bg-ink" />
          {scale.band && <i className="absolute bottom-6 h-5 origin-left animate-[grow-wide_400ms_ease-out] bg-ink motion-reduce:animate-none" style={{ left: scale.band.x, width: scale.band.width }} />}
          {scale.marks.map(({ at, x, kind }) => (
            <i
              key={at}
              className={cls('absolute bottom-6 origin-bottom bg-ink', kind === 'lost' ? 'h-5 -translate-x-1/2 animate-[grow_150ms_ease-out_backwards] motion-reduce:animate-none' : kind === 'number' ? 'h-2.75 w-px' : 'h-1.5 w-px')}
              style={kind === 'lost' ? { ...grow(x), width: scale.thick } : { left: x }}
            />
          ))}
          {scale.numbers.map(({ at, x }) => (
            <em key={at} className="measure absolute top-7 -translate-x-1/2 text-[12.5px] not-italic" style={{ left: x }}>
              {number(at)}
            </em>
          ))}
          <em className="measure absolute top-6.75 -translate-x-1/2 text-[14px] whitespace-nowrap not-italic" style={{ left: scale.before }}>
            {number(before)} before
          </em>
          <em className="measure absolute top-6.75 -translate-x-1/2 text-[14px] whitespace-nowrap not-italic" style={{ left: scale.after }}>
            {number(after)} now
          </em>
        </>
      )}
    </div>
  )
}

const MARKS: Record<SongState, string> = { deleted: 'h-full bg-ink', skipped: 'h-full bg-paper', now: 'h-full bg-ink', left: 'h-[34%] bg-ink' }

/** One mark for each song of the deletion. A tall one is deleted, a light one is skipped, the thick one goes now. */
export function SongMarks({ states }: { states: SongState[] }) {
  const box = useRef<HTMLDivElement>(null)
  const { width } = useSize(box)
  const { marks, per } = songMarks(states, width)
  return (
    <div ref={box} className="mt-[clamp(10px,2.4cqh,22px)] flex h-[clamp(22px,5cqh,40px)]" title={per > 1 ? `One mark is ${per} songs` : undefined} aria-hidden>
      {marks.map((state, i) => (
        <i key={i} className="relative flex min-w-0 flex-1 items-end">
          <span className={cls('transition-[height] duration-200 motion-reduce:transition-none', MARKS[state], state === 'now' ? 'w-1.25' : 'w-0.75')} />
          {state === 'now' && <span className="absolute -top-2 -left-[2.5px] border-5 border-b-0 border-transparent border-t-ink" />}
        </i>
      ))}
    </div>
  )
}
