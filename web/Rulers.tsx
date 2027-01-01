import { useEffect, useRef, type CSSProperties } from 'react'
import type { Mark } from '../server/app.ts'
import { clock, countMarks, number, roundPlaces, timeMarks } from './measure.ts'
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

/**
 * The ruler of a round: one place for each song, in order. Kept is a blue mark up from the base line, removed a red mark down,
 * the song of now a tall ink mark, a song to come a short grey one.
 * `marks`: the decision of each song of the round. `sweep`: the marks grow from left to right when the page opens.
 */
export function RoundRuler({ marks, sweep = false, className }: { marks: readonly Mark[]; sweep?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const { width } = useSize(box)
  const { places, per } = roundPlaces(marks, width)
  const fresh = useFresh(places.map((p, i) => `${i}${p}`), width > 0)
  const count = (kind: Mark) => marks.filter((m) => m === kind).length
  const text = `This round: ${count('keep')} kept, ${count('remove')} removed, ${count(null)} to go.`
  return (
    <span ref={box} className={cls('ruler-round', className)} role="img" aria-label={text} title={per > 1 ? `One mark is ${per} songs.` : undefined}>
      {places.map((p, i) => {
        const key = `${i}${p}`
        const grows = p !== 'come' && (sweep ? !fresh(key) : fresh(key))
        return <i key={key} className={cls(p, grows && 'fresh')} style={sweep && grows ? ({ '--wait': `${Math.round((i / places.length) * 600)}ms` } as CSSProperties) : undefined} />
      })}
    </span>
  )
}

/**
 * A count ruler: one mark for each record, at one fixed step from the floor. It counts; it does not measure the heap.
 * It stands in the margin of its parent, at the `side` of the zone it counts. The parent must have a position.
 */
export function CountRuler({ count, side }: { count: number; side: 'left' | 'right' }) {
  const box = useRef<HTMLDivElement>(null)
  // The marks may take 80 % of the height of the zone.
  const { height } = useSize(box, true)
  const marks = countMarks(count, height * 0.8)
  const fresh = useFresh(marks.map((m) => String(m.n)), height > 0)
  return (
    <div ref={box} className={`ruler-count ${side}`} aria-hidden>
      {marks.map((m) => (
        <i key={m.n} className={cls(m.size, fresh(String(m.n)) && 'fresh')} style={{ bottom: m.y }} />
      ))}
      {marks.map((m) => m.number && <b key={m.n} style={{ bottom: m.y }}>{number(m.n)}</b>)}
    </div>
  )
}

const percent = (at: number, seconds: number) => `${Math.min(100, Math.max(0, (at / seconds) * 100)).toFixed(2)}%`

/**
 * The time of a song as a scale. All numbers are seconds.
 * `seconds`: the length of what plays. `at`: the place now, when it was read. `heard`: the parts that were heard, each from and to.
 * `start`: where Music starts; shown as an open mark while the place is not known.
 */
export function TimeScale({ seconds, at, heard = [], start, className }: { seconds: number; at?: number | null; heard?: readonly (readonly [from: number, to: number])[]; start?: number | null; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const { width } = useSize(box)
  const marks = timeMarks(seconds, width)
  const known = at != null && seconds > 0
  return (
    <div ref={box} className={cls('ruler-time', className)} role="img" aria-label={known ? `${clock(at)} of ${clock(seconds)}` : `Length ${clock(seconds)}`}>
      {heard.map(([from, to], i) => (
        <span key={i} className="heard" style={{ left: percent(from, seconds), width: percent(Math.max(0, to - from), seconds) }} />
      ))}
      {!known && start != null && seconds > 0 && <span className="start" style={{ left: percent(start, seconds) }} />}
      {marks.map((m) => (
        <i key={m.at} className={m.size} style={{ left: percent(m.at, seconds) }} />
      ))}
      {marks.map((m) => m.text && <em key={m.at} className={m.edge} style={{ left: percent(m.at, seconds) }}>{m.text}</em>)}
      {known && <span className="at" style={{ left: percent(at, seconds) }} />}
    </div>
  )
}
