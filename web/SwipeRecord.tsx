import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue, type ValueAnimationTransition } from 'motion/react'
import { useLayoutEffect, useRef, type PointerEvent, type Ref } from 'react'
import type { Card } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { Icon } from './Icon.tsx'
import { RETURN } from './physics.ts'
import * as sound from './sound.ts'
import { Button, calm } from './ui.tsx'
import { Cracks, Vinyl } from './Vinyl.tsx'

export type Throw = { x: number; y: number; vx: number; vy: number }

type Props = {
  card: Card
  role: 'top' | 'next' | 'leaving'
  enterFrom?: Decision | null
  /** It shows up when its pieces are back. */
  waits?: boolean
  leave?: { decision: Decision; from: Throw }
  /** How far the record is turned, in degrees. */
  turn?: MotionValue<number> | number
  record?: Ref<HTMLDivElement>
  /** How far the top record is dragged, 0 to 1. The one below rises with it. */
  pull: MotionValue<number>
  onLean?: (lean: Lean) => void
  onDecide?: (decision: Decision, from: Throw) => void
  onGone?: () => void
}

const EXIT: Record<Decision, [number, number]> = { remove: [-1, 0], keep: [1, 0], later: [0, -1] }
const LABEL: Record<Decision, string> = { remove: 'Remove', keep: 'Keep', later: 'Later' }
const STAMP: Record<Decision, string> = { remove: 'bg-remove', keep: 'bg-keep', later: 'bg-later' }
const COMMIT = 110
/** So many pixels turn the record by one degree. */
export const LEAN = 22
const BACK = { type: 'spring', stiffness: 300, damping: 28 } as const

const length = (sec: number) => {
  const s = Math.round(sec)
  const pad = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`
}

function likedLabel({ likedOn, group }: Card) {
  if (group === 'new') return 'New in your library'
  if (!likedOn) return ''
  if (likedOn.length === 2) return 'Liked on Spotify and YouTube'
  return likedOn.length ? `Liked on ${likedOn[0] === 'spotify' ? 'Spotify' : 'YouTube'} only` : 'Not liked on Spotify or YouTube'
}

/** What the record shows while it is dragged: the decision, and how close it is from 0 to 1. */
export type Lean = { decision: Decision; strength: number }
function leaning(x: number, y: number): Lean {
  return {
    decision: Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'remove' : 'keep') : 'later',
    strength: Math.min(1, Math.max(Math.abs(x), -y) / COMMIT),
  }
}

/** Which way a record goes if it is released here. */
function direction(x: number, y: number): Decision | null {
  if (Math.abs(x) >= Math.abs(y)) return x <= -COMMIT ? 'remove' : x >= COMMIT ? 'keep' : null
  return y <= -COMMIT ? 'later' : null
}

function Stamp({ decision, x, y, fixed }: { decision: Decision; x: MotionValue<number>; y: MotionValue<number>; fixed?: Decision }) {
  const strength = useTransform(() => {
    const lean = leaning(x.get(), y.get())
    return fixed ? Number(fixed === decision) : lean.decision === decision ? lean.strength : 0
  })
  const scale = useTransform(strength, [0, 1], [0.7, 1])
  return (
    <motion.strong
      aria-hidden
      style={{ opacity: strength, scale }}
      className={`flex items-center gap-2 rounded-full px-5 py-3 text-2xl leading-none font-bold text-ink shadow-lg shadow-black/50 ${STAMP[decision]}`}
    >
      <Icon name={decision} className="size-[1.1em] stroke-3" />
      {LABEL[decision]}
    </motion.strong>
  )
}

export function SwipeRecord({ card, role, enterFrom, waits, leave, turn = 0, record, pull, onLean, onDecide, onGone }: Props) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const opacity = useMotionValue(1)
  /** 1 while it waits below the top record. */
  const depth = useMotionValue(role === 'next' ? 1 : 0)
  const rotate = useTransform(x, (v) => (calm() ? 0 : v / LEAN))
  const scale = useTransform(depth, [0, 1], [1, 0.94])
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean; trail: [number, number, number][] } | null>(null)

  // Pulling it towards "Remove" cracks it. It breaks when it hits something, see physics.ts.
  const cracks = useTransform(() => {
    const lean = leaning(x.get(), y.get())
    return lean.decision === 'remove' ? lean.strength : 0
  })

  const report = () => role === 'top' && onLean?.(leaning(x.get(), y.get()))
  useMotionValueEvent(x, 'change', report)
  useMotionValueEvent(y, 'change', report)
  useMotionValueEvent(pull, 'change', (v) => role === 'next' && depth.set(1 - v))

  // The record below becomes the top one and comes up the rest of the way.
  useLayoutEffect(() => {
    if (role !== 'top' || !depth.get()) return
    if (calm()) return depth.jump(0)
    return animate(depth, 0, BACK).stop
  }, [role])

  /** Springs back from where it is now, with the speed it has now. */
  function settle({ vx, vy } = { vx: 0, vy: 0 }) {
    animate(x, 0, { ...BACK, velocity: vx })
    animate(y, 0, { ...BACK, velocity: vy })
  }

  useLayoutEffect(() => {
    if (leave) {
      const { x: fromX, y: fromY, vx, vy } = leave.from
      const [dx, dy] = EXIT[leave.decision]
      const far = Math.max(innerWidth, innerHeight)
      const thrown = Math.hypot(vx, vy)
      // A thrown record keeps its speed. One sent by a button or key starts from rest.
      const move: ValueAnimationTransition<number> = { duration: far / Math.max(1600, thrown), ease: thrown ? 'linear' : [0.5, 0, 0.9, 0.6] }
      x.set(fromX)
      y.set(fromY)
      const done = calm()
        ? [animate(opacity, 0, { duration: 0.2 })]
        : [animate(x, fromX + dx * far, move), animate(y, fromY + dy * far, move), animate(opacity, 0.4, move)]
      void Promise.all(done).then(() => onGone?.())
    } else if (enterFrom) {
      if (calm()) animate(opacity, [0, 1], { duration: 0.2 })
      else {
        const [dx, dy] = EXIT[enterFrom]
        x.set(dx * innerWidth * 0.6)
        y.set(dy * innerHeight * 0.6)
        settle()
      }
    }
    return () => [x, y, opacity].forEach((v) => v.stop())
  }, [])

  function down(e: PointerEvent<HTMLElement>) {
    if (role !== 'top' || e.button !== 0) return
    x.stop()
    y.stop()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: x.get(), y: y.get(), startX: e.clientX, startY: e.clientY, moved: false, trail: [] }
  }

  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved && Math.hypot(dx, dy) < 8) return
    d.moved = true
    d.trail = [...d.trail.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, e.clientX, e.clientY]]
    x.set(d.x + dx)
    // Nothing is below, so pulling down resists.
    y.set(d.y + dy > 0 ? (d.y + dy) * 0.3 : d.y + dy)
  }

  function up(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved && e.type === 'pointerup') sound.toggle(card)
    const [t, startX, startY] = d.trail[0] ?? [e.timeStamp, e.clientX, e.clientY]
    const dt = Math.max(1, e.timeStamp - t) / 1000
    const p = { x: x.get(), y: y.get(), vx: d.moved ? (e.clientX - startX) / dt : 0, vy: d.moved ? (e.clientY - startY) / dt : 0 }
    // Decide by where the throw would land, not by where it was released.
    const decision = d.moved && e.type === 'pointerup' ? direction(p.x + p.vx * 0.1, p.y + p.vy * 0.1) : null
    if (decision) onDecide?.(decision, p)
    else settle(p)
  }

  return (
    <motion.article
      style={{ x, y, rotate, scale, opacity }}
      // Round, so a click next to it is not a click on it.
      className={`@container absolute inset-0 rounded-full will-change-transform ${role === 'top' ? 'cursor-grab touch-none active:cursor-grabbing' : 'pointer-events-none'} ${role === 'leaving' ? 'z-2' : ''}`}
      aria-hidden={role !== 'top'}
      inert={role !== 'top'}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {/* A plain element: motion ignores a ref that comes later, when the waiting record moves up. */}
      <div ref={record} className="absolute inset-0" />
      <motion.div
        className="absolute inset-0 rounded-full shadow-[0_14px_30px_#000b,0_2px_6px_#000a]"
        initial={waits ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ delay: RETURN / 60, duration: 0 }}
      >
        <Vinyl id={card.id} art={card.clip?.artworkUrl} turn={turn}>
          <Cracks open={cracks} />
        </Vinyl>
        {/* The text is on the record, but it does not turn with it. The sizes follow the record. */}
        <div className="absolute inset-0 text-center leading-tight text-balance [text-shadow:0_1px_3px_#000,0_0_14px_#000]">
          <div className="absolute inset-x-[20%] top-[5%] flex h-[19%] flex-col justify-end text-[max(0.75rem,3.4cqw)] text-paper/80">
            <p className="tabular-nums">{[card.year || '', length(card.durationSec)].filter(Boolean).join('   ')}</p>
            {likedLabel(card) && <p className="truncate font-semibold text-paper">{likedLabel(card)}</p>}
            {card.album && <p className="truncate">{card.album}</p>}
          </div>
          <div className="absolute inset-x-[15%] top-[76%]">
            <h1 className={`line-clamp-2 font-bold tracking-tight wrap-anywhere ${card.title.length > 24 ? 'text-[max(0.95rem,4.6cqw)]' : 'text-[max(1.25rem,6.6cqw)]'}`}>{card.title}</h1>
            <p className="mx-auto mt-[0.8cqw] max-w-[74%] truncate text-[max(0.9rem,4.2cqw)] font-medium">{card.artist}</p>
          </div>
        </div>
        <span className="absolute inset-0 grid place-items-center *:[grid-area:1/1]">
          {(['remove', 'keep', 'later'] as const).map((d) => (
            <Stamp key={d} decision={d} x={x} y={y} fixed={leave?.decision} />
          ))}
        </span>
        {/* The waiting record is dark, so its text does not show at the edge of the top one. */}
        <motion.div className="pointer-events-none absolute inset-0 rounded-full bg-ink/80" style={{ opacity: depth }} />
      </motion.div>
    </motion.article>
  )
}

/** Other versions of the same song. */
export const Related = ({ card }: { card: Card }) => (
  <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 text-sm">
    {card.related.map((r) => (
      <li key={r.id} className="flex items-center gap-3">
        <Button
          kind="bare"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12"
          onClick={() => sound.toggle(r)}
          aria-label={`Play or pause ${r.title} by ${r.artist}`}
        >
          <Icon name="play" />
        </Button>
        <span className="min-w-0 leading-snug">
          <span className="block truncate text-paper/75">You also have</span>
          <span className="block truncate">
            {r.title} by {r.artist}, {[r.album, length(r.durationSec)].filter(Boolean).join(', ')}
          </span>
        </span>
      </li>
    ))}
  </ul>
)
