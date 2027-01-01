import { useEffect, useRef, type CSSProperties } from 'react'
import type { Mark } from '../server/app.ts'
import { levelPlaces, libraryMarks, number, roundPlaces, songs } from './measure.ts'
import { cls, useSize } from './ui.tsx'

// Measuring parts. Each one shows real numbers: what it draws is worked out in measure.ts.

/** Which of these marks are new since the ruler opened. A new mark grows; the ones that were there do not. `measured`: the ruler knows its size. */
function useFresh(keys: string[], measured: boolean) {
  const seen = useRef(new Map<string, boolean>())
  const open = useRef(false)
  useEffect(() => {
    open.current = measured
  }, [measured])
  const next = new Map(keys.map((key) => [key, seen.current.get(key) ?? open.current]))
  seen.current = next
  return (key: string) => next.get(key)
}

/** The marks grow one after the other, from left to right, in 400 ms. */
const wait = (i: number, count: number) => ({ '--wait': `${Math.round((i / count) * 200)}ms` }) as CSSProperties

/**
 * The ruler of a round: one line, one mark for each song. First the decisions in their order: kept is blue, removed is red.
 * Then a tall black mark for the song of now, and grey ones for the songs to come.
 * `marks`: the decision of each song of the round. `sweep`: the marks grow from left to right when the page opens.
 * `strip`: on a strong colour it lies on a light strip, so blue and red can be read on every cover.
 */
export function RoundRuler({ marks, sweep = false, strip = false, className }: { marks: readonly Mark[]; sweep?: boolean; strip?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const { width } = useSize(box)
  const { places, per } = roundPlaces(marks, width, strip ? 1.8 : 4)
  const fresh = useFresh(places.map((p, i) => `${i}${p}`), width > 0)
  const count = (kind: Mark) => marks.filter((m) => m === kind).length
  // In a narrow ruler the marks are thinner, so two of them never touch.
  const room = width / places.length
  const look = { '--mark': `${!width || room >= (strip ? 5.5 : 4) ? 3 : room >= 3 ? 2 : 1}px` } as CSSProperties
  const ruler = (own?: string) => (
    <span ref={box} className={cls('round', own)} style={look} role="img" aria-label={`${number(count('keep'))} kept, ${number(count('remove'))} removed`} title={per > 1 ? `One mark stands for ${per} songs. It shows what most of them got.` : undefined}>
      {places.map((p, i) => {
        const key = `${i}${p}`
        const grows = sweep ? !fresh(key) : p !== 'come' && fresh(key)
        return <i key={key} className={cls(p, grows && 'fresh')} style={sweep && grows ? wait(i, places.length) : undefined} />
      })}
    </span>
  )
  return strip ? <span className={cls('round-strip', className)}>{ruler()}</span> : ruler(className)
}

/** The ruler of the library: black marks are the share of the songs that is checked, grey ones are still to check. `sweep`: see above. */
export function LibraryRuler({ done, total, sweep = false, className }: { done: number; total: number; sweep?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const { width } = useSize(box)
  const marks = libraryMarks(done, total, width)
  return (
    <span ref={box} className={cls('library', className)} role="img" aria-label={`${number(done)} of ${songs(total)} ${total === 1 ? 'is' : 'are'} checked`}>
      {Array.from({ length: marks.count }, (_, i) => (
        <i key={i} className={cls(i < marks.done && 'done', sweep && 'fresh')} style={sweep ? wait(i, marks.count) : undefined} />
      ))}
    </span>
  )
}

/** The level bar of a group: 20 places, filled up to its share of `of`. `on`: the chosen group, in blue. The count stands beside it, so a screen reader skips the bar. */
export const LevelBar = ({ value, of, on = false }: { value: number; of: number; on?: boolean }) => (
  <span className={cls('level', on && 'on')} aria-hidden>
    {levelPlaces(value, of).map((share, i) => {
      const full = `${(share * 100).toFixed(1)}%`
      // A group with songs always shows at least 1 px.
      return <i key={i} style={{ '--v': !i && value > 0 ? `max(1px, ${full})` : full } as CSSProperties} />
    })}
  </span>
)
