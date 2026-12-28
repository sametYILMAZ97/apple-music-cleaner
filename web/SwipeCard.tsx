import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue, type ValueAnimationTransition } from 'motion/react'
import { useLayoutEffect, useRef, type PointerEvent, type Ref } from 'react'
import type { Card } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { Icon } from './Icon.tsx'
import * as sound from './sound.ts'
import { Button, calm } from './ui.tsx'
import { Cracks, hue, Vinyl } from './Vinyl.tsx'

export type Throw = { x: number; y: number; vx: number; vy: number }

type Props = {
  card: Card
  role: 'top' | 'next' | 'leaving'
  enterFrom?: Decision | null
  leave?: { decision: Decision; from: Throw }
  /** How far the record is turned, in degrees. */
  turn?: MotionValue<number> | number
  record?: Ref<HTMLDivElement>
  /** How far the top card is dragged, 0 to 1. The card below rises with it. */
  pull: MotionValue<number>
  onLean?: (lean: Lean) => void
  onDecide?: (decision: Decision, from: Throw) => void
  onGone?: () => void
}

const EXIT: Record<Decision, [number, number]> = { remove: [-1, 0], keep: [1, 0], later: [0, -1] }
const LABEL: Record<Decision, string> = { remove: 'Remove', keep: 'Keep', later: 'Later' }
const STAMP: Record<Decision, string> = { remove: 'top-5 right-5 bg-remove', keep: 'top-5 left-5 bg-keep', later: 'bottom-8 bg-later' }
const COMMIT = 110
/** So many pixels turn the card by one degree. */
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

/** What the card shows while it is dragged: the decision, and how close it is from 0 to 1. */
export type Lean = { decision: Decision; strength: number }
function leaning(x: number, y: number): Lean {
  return {
    decision: Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'remove' : 'keep') : 'later',
    strength: Math.min(1, Math.max(Math.abs(x), -y) / COMMIT),
  }
}

/** Which way a card goes if it is released here. */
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
      className={`absolute flex items-center gap-2 rounded-full px-5 py-3 text-2xl leading-none font-bold text-ink shadow-lg shadow-black/50 ${STAMP[decision]}`}
    >
      <Icon name={decision} className="size-[1.1em] stroke-3" />
      {LABEL[decision]}
    </motion.strong>
  )
}

export function SwipeCard({ card, role, enterFrom, leave, turn = 0, record, pull, onLean, onDecide, onGone }: Props) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const opacity = useMotionValue(1)
  /** 1 while it waits below the top card. */
  const depth = useMotionValue(role === 'next' ? 1 : 0)
  const rotate = useTransform(x, (v) => (calm() ? 0 : v / LEAN))
  const shownY = useTransform(() => y.get() + depth.get() * 30)
  const scale = useTransform(depth, [0, 1], [1, 0.94])
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean; onArt: boolean; trail: [number, number, number][] } | null>(null)

  // Pulling the card towards "Remove" cracks its record. The deck breaks the record itself, because the pieces fall out of the card.
  const cracks = useTransform(() => {
    const lean = leaning(x.get(), y.get())
    return leave ? Number(leave.decision === 'remove') : lean.decision === 'remove' ? lean.strength : 0
  })
  const recordGone = leave?.decision === 'remove' && !calm()

  const report = () => role === 'top' && onLean?.(leaning(x.get(), y.get()))
  useMotionValueEvent(x, 'change', report)
  useMotionValueEvent(y, 'change', report)
  useMotionValueEvent(pull, 'change', (v) => role === 'next' && depth.set(1 - v))

  // The card below becomes the top card and comes up the rest of the way.
  useLayoutEffect(() => {
    if (role !== 'top' || !depth.get()) return
    if (calm()) return depth.jump(0)
    return animate(depth, 0, BACK).stop
  }, [role])

  /** Springs back from where the card is now, with the speed it has now. */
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
      // A thrown card keeps its speed. One sent by a button or key starts from rest.
      const move: ValueAnimationTransition<number> = {
        duration: far / Math.max(1600, thrown),
        ease: thrown ? 'linear' : [0.5, 0, 0.9, 0.6],
        // First the record cracks.
        delay: !thrown && leave.decision === 'remove' ? 0.16 : 0,
      }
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

  // Long text may scroll with a finger. Without this rule an upward swipe on short text would be lost.
  const info = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = info.current!
    node.style.touchAction = node.scrollHeight > node.clientHeight ? 'pan-y' : 'none'
  })

  function down(e: PointerEvent<HTMLElement>) {
    const target = e.target as HTMLElement
    if (role !== 'top' || e.button !== 0 || target.closest('button')) return
    x.stop()
    y.stop()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: x.get(), y: y.get(), startX: e.clientX, startY: e.clientY, moved: false, onArt: !!target.closest('[data-art]'), trail: [] }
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
    if (!d.moved && d.onArt && e.type === 'pointerup') sound.toggle(card)
    const [t, startX, startY] = d.trail[0] ?? [e.timeStamp, e.clientX, e.clientY]
    const dt = Math.max(1, e.timeStamp - t) / 1000
    const p = { x: x.get(), y: y.get(), vx: d.moved ? (e.clientX - startX) / dt : 0, vy: d.moved ? (e.clientY - startY) / dt : 0 }
    // Decide by where the throw would land, not by where it was released.
    const decision = d.moved && e.type === 'pointerup' ? direction(p.x + p.vx * 0.1, p.y + p.vy * 0.1) : null
    if (decision) onDecide?.(decision, p)
    else settle(p)
  }

  const art = card.clip?.artworkUrl
  return (
    <motion.article
      style={{ x, y: shownY, rotate, scale, opacity }}
      className={`absolute inset-0 flex flex-col overflow-hidden rounded-4xl bg-sleeve will-change-transform ${
        role === 'top' ? 'cursor-grab touch-none shadow-2xl shadow-black active:cursor-grabbing' : role === 'leaving' ? 'pointer-events-none z-2' : ''
      }`}
      aria-hidden={role !== 'top'}
      inert={role !== 'top'}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {/* The cover's own colours fill the card. The dark filter keeps text readable on white covers. */}
      {art ? (
        <img
          className="pointer-events-none absolute -inset-10 size-[calc(100%+5rem)] max-w-none object-cover blur-[30px] brightness-[0.32] saturate-150"
          src={art.replace('600x600bb', '120x120bb')}
          alt=""
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0" style={{ background: `oklch(0.24 0.06 ${hue(card.id)})` }} />
      )}
      <div data-art className="relative grid min-h-36 flex-[1_1_0] place-items-center @container-size">
        {!recordGone && (
          // Sized by the shorter side, so it is round and centred in every window.
          // The ref needs a plain element: motion ignores one that comes later, when the waiting card moves up.
          <div ref={record} className="pointer-events-none relative size-[90cqmin] rounded-full shadow-xl shadow-black/50">
            <motion.div style={{ rotate: turn }} className="absolute inset-0">
              <Vinyl id={card.id} art={art} />
              <Cracks open={cracks} />
            </motion.div>
          </div>
        )}
        {(['remove', 'keep', 'later'] as const).map((d) => (
          <Stamp key={d} decision={d} x={x} y={y} fixed={leave?.decision} />
        ))}
      </div>
      <div className="relative grid min-h-0 shrink gap-1 overflow-y-auto px-6 pt-2 pb-6" ref={info}>
        <h1 className={`leading-[1.1] font-bold tracking-tight wrap-anywhere ${card.title.length > 45 ? 'text-xl' : 'text-3xl'}`}>{card.title}</h1>
        <p className="text-xl leading-snug font-medium">{card.artist}</p>
        {card.album && <p className="text-paper/75">{card.album}</p>}
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-paper/75">
          {likedLabel(card) && <li className="font-semibold text-paper">{likedLabel(card)}</li>}
          {card.year > 0 && <li>{card.year}</li>}
          <li>{length(card.durationSec)}</li>
        </ul>
        {card.related.length > 0 && (
          <div className="mt-3 text-sm">
            <p className="text-paper/75">You also have:</p>
            <ul className="mt-1 grid gap-2">
              {card.related.map((r) => (
                <li key={r.id} className="flex items-center gap-3">
                  <Button
                    kind="bare"
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15"
                    onClick={() => sound.toggle(r)}
                    aria-label={`Play or pause ${r.title} by ${r.artist}`}
                  >
                    <Icon name="play" />
                  </Button>
                  <span>
                    {r.title} by {r.artist}
                    <span className="block text-paper/75">{[r.album, length(r.durationSec)].filter(Boolean).join(', ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {/* The waiting card is plain, so its text does not show below the top card. */}
      <motion.div className="pointer-events-none absolute inset-0 bg-raised" style={{ opacity: depth }} />
    </motion.article>
  )
}
