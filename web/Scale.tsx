import { animate } from 'motion/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { measured, scaleOf, type Level, type Measured } from './boxes.ts'
import { number } from './measure.ts'
import { useTick } from './Ring.tsx'
import { calm, spring, useSize } from './ui.tsx'

/** The numbers of a scale on their way to new ones. A new line comes up from the floor. */
function useSoft(goal: Measured | null) {
  const [now, setNow] = useState(goal)
  const shown = useRef(goal)
  const show = (next: Measured | null) => setNow((shown.current = next))
  useLayoutEffect(() => {
    const from = shown.current
    if (!goal || !from || calm()) return show(goal)
    const way = (a: number, b: number, part: number) => a + (b - a) * part
    return animate(0, 1, {
      ...spring,
      onUpdate: (part) => show({ line: goal.line === null ? null : way(from.line ?? 0, goal.line, part), step: way(from.step, goal.step, part), sunk: way(from.sunk, goal.sunk, part) }),
      onComplete: () => show(goal),
    }).stop
  }, [goal?.line, goal?.step, goal?.sunk])
  return now
}

type Props = {
  /** The wall with the scale. The count stands at the other end of the line. */
  side?: 'left' | 'right'
  /** What lies in the box. Null while it is not known yet. */
  level: Level | null
  /** Whole records lie in front of the marks. Pieces lie behind them. */
  front?: boolean
  children?: ReactNode
}

/**
 * The scale of a grey box and the dashed line at the top of what lies in it. It fills its parent, and the children are what lies there.
 * One mark is one song, so the line stands at the count.
 */
export function Scale({ side = 'left', level, front = false, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const tick = useTick()
  const shown = useSoft(level && height ? measured(height, level) : null)
  const scale = shown && scaleOf(height, shown)
  const left = side === 'left'
  const at = left ? 20 : width - 20
  const y0 = shown?.line == null ? null : height - shown.line
  const path = scale?.marks.map(({ y, long }) => `M${left ? 0 : width} ${y.toFixed(1)}h${left ? long : -long}`).join('')
  const marks = path && (
    <svg key="marks" className="absolute inset-0 size-full">
      <path d={path} stroke="#fff" strokeOpacity={0.8} strokeWidth={3} />
      <path d={path} stroke="var(--ink)" />
    </svg>
  )
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 select-none" aria-hidden>
      {front && marks}
      {children}
      {!front && marks}
      {scale && (
        <svg className="absolute inset-0 size-full font-mono font-medium" fill="var(--ink)" style={{ fontSize: tick, letterSpacing: 0 }}>
          {scale.numbers.map(({ n, y }) => {
            const wide = number(n).length * tick * 0.61 + 8
            return (
              <g key={n}>
                {scale.plates && <rect x={left ? at - 4 : at + 4 - wide} y={y - tick * 0.72} width={wide} height={tick * 1.44} rx={3} fill="#eceef1" />}
                <text x={at} y={y} textAnchor={left ? 'start' : 'end'} dominantBaseline="central">
                  {number(n)}
                </text>
              </g>
            )
          })}
          {y0 !== null && (
            <>
              <path d={`M0 ${y0}H${width}`} stroke="var(--ink)" strokeOpacity={0.75} strokeDasharray="3 2.5" />
              <text x={left ? width - 7 : 7} y={y0 - 6} textAnchor={left ? 'end' : 'start'} fontSize={tick + 1} fontWeight={700}>
                {number(level?.count ?? 0)}
              </text>
            </>
          )}
        </svg>
      )}
    </div>
  )
}
