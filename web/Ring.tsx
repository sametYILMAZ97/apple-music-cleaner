import { useMemo, useSyncExternalStore } from 'react'
import { clock } from './measure.ts'
import { plateOf, ringOf, tickSize, type RingPlan } from './RingMeasure.ts'

const onResize = (l: () => void) => {
  addEventListener('resize', l)
  return () => removeEventListener('resize', l)
}
/** The size of the numbers on the ring, also after the window changed. For `freeCircle`. */
export const useTick = () => useSyncExternalStore(onResize, () => tickSize(innerWidth))

const p = ([x, y]: readonly [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`
/** A part of a circle, clockwise from one time to another. */
function bow({ angle, point }: RingPlan, from: number, to: number, q: number) {
  const [a, b] = [angle(from), angle(to)]
  return `M${p(point(a, q))}A${q} ${q} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(point(b, q))}`
}
const LONG = { small: 4, mid: 7, big: 11 }

type Props = {
  /** The width of the record in px. The ring stands around it. */
  size: number
  /** The length of the song in seconds. */
  length: number
  /** A preview plays, and this is its length. The ring then shows only the preview: nobody knows which part of the song it is. */
  preview?: number | null
  /** The place now, in seconds of what plays. Leave it out while it is not known: no hand, no played part. */
  at?: number | null
  /** The parts that were heard, each from and to. */
  heard?: readonly (readonly [from: number, to: number])[]
  /** Where Music will start: an open square, only while the place is not known. */
  start?: number | null
}

/**
 * The time of a song as a ring around the record: marks and numbers, the part that was heard, and a hand with the time.
 * It has the colour of the letters around it. It stands in the middle of its parent and takes no click.
 */
export function Ring({ size, length, preview, at, heard = [], start }: Props) {
  const tick = useTick()
  const seconds = preview ?? length
  const ring = useMemo(() => (seconds > 0 && size > 0 ? ringOf(seconds, size, tick) : null), [seconds, size, tick])
  // The marks never change while the song plays.
  const [small, mid, big] = useMemo(
    () =>
      (['small', 'mid', 'big'] as const).map((kind) =>
        !ring ? '' : ring.marks.filter((m) => m.size === kind).map((m) => `M${p(ring.point(ring.angle(m.at), ring.line))}L${p(ring.point(ring.angle(m.at), ring.line + LONG[kind] * ring.k))}`).join(''),
      ),
    [ring],
  )
  if (!ring) return null
  const { k, r, arc, line, side, angle, point } = ring
  const known = at != null
  const plate = known ? plateOf(ring, at, tick) : null
  const hand = known ? `M${p(point(angle(at), r + 5 * k))}L${p(point(angle(at), line + 14 * k))}` : ''
  const played = known ? heard.filter(([from, to]) => to > from && from < seconds).map(([from, to]) => bow(ring, from, to, arc)).join('') : ''
  return (
    <svg
      className="time-ring"
      width={side}
      height={side}
      viewBox={`0 0 ${side} ${side}`}
      style={{ fontSize: tick, ['--arc' as string]: `${8 * k}px` }}
      role="img"
      aria-label={known ? `${clock(at)} of ${clock(seconds)}` : `Length ${clock(seconds)}`}
    >
      <g stroke="currentColor">
        <path d={bow(ring, 0, seconds, line)} />
        <path d={small} opacity={0.75} />
        <path d={mid} />
        <path d={big} strokeWidth={2} />
      </g>
      {played && <path className="white" d={played} />}
      {played && <path className="heard" d={played} />}
      {(plate ?? ring).numbers.map((n) => (
        <text key={n.at} x={n.x} y={n.y}>
          {n.text}
        </text>
      ))}
      {plate && (
        <>
          <path d={hand} stroke="#fff" strokeWidth={6} strokeLinecap="round" />
          <path d={hand} stroke="var(--blue)" strokeWidth={2.5} />
          <rect x={plate.x - plate.width / 2} y={plate.y - plate.height / 2} width={plate.width} height={plate.height} rx={5} fill="var(--blue)" stroke="#fff" strokeWidth={1.5} />
          <text className="now" x={plate.x} y={plate.y}>
            {plate.text}
          </text>
        </>
      )}
      {!known && preview == null && start != null && (
        <rect x={-5.5} y={-5.5} width={11} height={11} stroke="currentColor" strokeWidth={2} transform={`translate(${p(point(angle(start), arc))}) rotate(${(angle(start) * 180) / Math.PI + 45})`} />
      )}
    </svg>
  )
}
