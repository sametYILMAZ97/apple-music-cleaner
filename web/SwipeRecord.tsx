import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue, type ValueAnimationTransition } from 'motion/react'
import { useLayoutEffect, useRef, type PointerEvent, type Ref } from 'react'
import type { Card } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import type { Seen } from './KeptBox.tsx'
import { RETURN } from './physics.ts'
import * as sound from './sound.ts'
import { calm, cls, spring } from './ui.tsx'
import { Vinyl } from './Vinyl.tsx'

export type Throw = { x: number; y: number; vx: number; vy: number }

type Props = {
  card: Card
  role: 'top' | 'next' | 'leaving'
  /** It comes back after Undo, from the side it left to. */
  enterFrom?: Decision | null
  /** It comes back from this place in the window: where it lay among the kept ones. */
  seen?: Seen | null
  /** It shows up when its pieces are back. */
  waits?: boolean
  leave?: { decision: Decision; from: Throw }
  /** How far the record is turned, in degrees. */
  turn?: MotionValue<number> | number
  record?: Ref<HTMLDivElement>
  /** How far the top record is dragged, 0 to 1. The one below rises with it. */
  pull: MotionValue<number>
  onLean?: (lean: Lean) => void
  /** False: not now, the record springs back. */
  onDecide?: (decision: Decision, from: Throw) => boolean
  onGone?: () => void
}

const EXIT: Record<Decision, [number, number]> = { remove: [-1, 0], keep: [1, 0], later: [0, -1] }
const COMMIT = 110
/** So many pixels turn the record by one degree. */
export const LEAN = 22
const BACK = { type: 'spring', stiffness: 300, damping: 28 } as const
/** The next record comes up to its full size. */
const RISE = { type: 'spring', bounce: 0.15, duration: 0.55 } as const

/** Where the record leans to while it is dragged, and how close that decision is from 0 to 1. */
export type Lean = { decision: Decision; strength: number }
function leaning(x: number, y: number): Lean {
  const across = Math.abs(x) >= Math.abs(y)
  // Down is no decision.
  return { decision: across ? (x < 0 ? 'remove' : 'keep') : 'later', strength: Math.min(1, Math.max(0, across ? Math.abs(x) : -y) / COMMIT) }
}

/** Which way a record goes if it is released here. */
function direction(x: number, y: number): Decision | null {
  if (Math.abs(x) >= Math.abs(y)) return x <= -COMMIT ? 'remove' : x >= COMMIT ? 'keep' : null
  return y <= -COMMIT ? 'later' : null
}

/**
 * The big record. It fills its parent. A drag throws it, a click plays or pauses. Nothing is printed on it: its text stands beside it.
 * Its shadow is an element of its own, because the ring of the time lies above the shadow and below the record. They move together.
 */
export function SwipeRecord({ card, role, enterFrom, seen, waits, leave, turn = 0, record, pull, onLean, onDecide, onGone }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const opacity = useMotionValue(1)
  /** 1 while it waits below the top record. A record that comes back does not rise. */
  const depth = useMotionValue(role === 'next' || (role === 'top' && !enterFrom && !waits) ? 1 : 0)
  /** Its size against its place. A record that comes back from the kept ones starts small. */
  const size = useMotionValue(1)
  const rotate = useTransform(x, (v) => (calm() ? 0 : v / LEAN))
  const scale = useTransform(() => size.get() * (1 - depth.get() * 0.08))
  /** Two shadows in one place would be too dark. */
  const shade = useTransform(depth, [0, 1], [1, 0])
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean; trail: [number, number, number][] } | null>(null)

  /** Only a record that was in the hand leans to a decision. One that flies back does not. */
  const held = useRef(false)
  const report = () => role === 'top' && held.current && onLean?.(leaning(x.get(), y.get()))
  useMotionValueEvent(x, 'change', report)
  useMotionValueEvent(y, 'change', report)
  // Only half of the way, so the rest of it shows after the throw.
  useMotionValueEvent(pull, 'change', (v) => role === 'next' && !calm() && depth.set(1 - v / 2))

  // The record below becomes the top one and comes up the rest of the way.
  useLayoutEffect(() => {
    if (role !== 'top' || !depth.get()) return
    if (calm()) return depth.jump(0)
    return animate(depth, 0, RISE).stop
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
      if (calm()) {
        // It is gone at once. The light at the edge of the screen stays a moment.
        opacity.jump(0)
        const timer = setTimeout(() => onGone?.(), 300)
        return () => clearTimeout(timer)
      }
      const done = leave.decision === 'later' ? [animate(y, -far, { ...spring, duration: 0.3, velocity: vy })] : [animate(x, fromX + dx * far, move), animate(y, fromY + dy * far, move)]
      void Promise.all(done).then(() => onGone?.())
    } else if (seen && !calm()) {
      const home = box.current!.parentElement!.getBoundingClientRect()
      x.set(seen.x - home.x - home.width / 2)
      y.set(seen.y - home.y - home.height / 2)
      size.set(seen.size / home.width)
      for (const [value, end] of [[x, 0], [y, 0], [size, 1]] as const) animate(value, end, spring)
    } else if (enterFrom && !calm()) {
      const [dx, dy] = EXIT[enterFrom]
      x.set(dx * innerWidth * 0.6)
      y.set(dy * innerHeight * 0.6)
      settle()
    }
    return () => [x, y, size, opacity].forEach((v) => v.stop())
  }, [])

  function down(e: PointerEvent<HTMLElement>) {
    if (role !== 'top' || e.button !== 0) return
    held.current = true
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
    if (!decision || !onDecide?.(decision, p)) settle(p)
  }

  /** After Undo it shows up when its pieces are back. */
  const shows = { initial: waits ? { opacity: 0 } : false, animate: { opacity: 1 }, transition: { delay: waits ? RETURN / 60 : 0, duration: 0 } } as const
  return (
    <>
      <motion.div style={{ x, y, scale, opacity }} className="pointer-events-none absolute inset-0 will-change-transform" aria-hidden>
        <motion.div className="absolute inset-0" {...shows}>
          <motion.span className="absolute inset-0 rounded-full shadow-record" style={{ opacity: shade }} />
        </motion.div>
      </motion.div>
      <motion.div
        ref={box}
        data-role={role}
        style={{ x, y, rotate, scale, opacity }}
        // Round, so a click next to it is not a click on it.
        className={cls('absolute inset-0 rounded-full will-change-transform', role === 'leaving' ? 'z-3' : 'z-2', role === 'top' ? 'cursor-grab touch-none active:cursor-grabbing' : 'pointer-events-none')}
        // The controls do the same for a screen reader and for the keyboard.
        aria-hidden
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {/* A plain element: motion ignores a ref that comes later, when the waiting record moves up. */}
        <div ref={record} className="absolute inset-0" />
        <motion.div className="absolute inset-0" {...shows}>
          <Vinyl id={card.id} art={card.clip?.artworkUrl} colour={card.clip?.colour} turn={turn} />
        </motion.div>
      </motion.div>
    </>
  )
}
