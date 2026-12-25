import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Card } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { Icon } from './Icon.tsx'
import * as sound from './sound.ts'

export type Throw = { x: number; y: number; vx: number; vy: number }

type Props = {
  card: Card
  role: 'top' | 'next' | 'leaving'
  enterFrom?: Decision | null
  leave?: { decision: Decision; from: Throw }
  onDecide?: (decision: Decision, from: Throw) => void
  onGone?: () => void
}

const EXIT: Record<Decision, [number, number]> = { remove: [-1, 0], keep: [1, 0], later: [0, -1] }
const LABEL: Record<Decision, string> = { remove: '✕ REMOVE', keep: '✓ KEEP', later: '↑ LATER' }
const COMMIT = 110
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const length = (sec: number) => {
  const s = Math.round(sec)
  const pad = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`
}

function likedLabel({ likedOn, group }: Card) {
  if (group === 'new') return 'New'
  if (!likedOn) return 'Not in the old export'
  if (likedOn.length === 2) return 'Liked on both'
  return likedOn.length ? `Liked on ${likedOn[0] === 'spotify' ? 'Spotify' : 'YouTube'} only` : 'Not liked on Spotify or YouTube'
}

/** Which way a card goes if it is released here. */
function direction(x: number, y: number): Decision | null {
  if (Math.abs(x) >= Math.abs(y)) return x <= -COMMIT ? 'remove' : x >= COMMIT ? 'keep' : null
  return y <= -COMMIT ? 'later' : null
}

export function SwipeCard({ card, role, enterFrom, leave, onDecide, onGone }: Props) {
  const el = useRef<HTMLElement>(null)
  const pos = useRef<Throw>({ x: 0, y: 0, vx: 0, vy: 0 })
  const frame = useRef(0)
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean; onArt: boolean; trail: [number, number, number][] } | null>(null)
  const [noArt, setNoArt] = useState(false)

  function paint(shown: Decision | null = null) {
    const { x, y } = pos.current
    const node = el.current!
    node.style.transform = `translate(${x}px, ${y}px) rotate(${calm() ? 0 : x / 22}deg)`
    const lead = shown ?? (Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'remove' : 'keep') : 'later')
    const strength = shown ? 1 : Math.min(1, Math.max(Math.abs(x), -y) / COMMIT)
    for (const label of node.querySelectorAll<HTMLElement>('.stamp')) label.style.opacity = label.dataset.for === lead ? String(strength) : '0'
  }

  /** Springs back from where the card is now, with the speed it has now. */
  function settle() {
    let before = performance.now()
    const step = (time: number) => {
      const dt = Math.min(0.032, (time - before) / 1000)
      before = time
      const p = pos.current
      p.vx += (-300 * p.x - 28 * p.vx) * dt
      p.vy += (-300 * p.y - 28 * p.vy) * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (Math.abs(p.x) + Math.abs(p.y) < 0.5 && Math.abs(p.vx) + Math.abs(p.vy) < 5) pos.current = { x: 0, y: 0, vx: 0, vy: 0 }
      else frame.current = requestAnimationFrame(step)
      paint()
    }
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(step)
  }

  useLayoutEffect(() => {
    const node = el.current!
    if (leave) {
      const [dx, dy] = EXIT[leave.decision]
      pos.current = { ...leave.from }
      paint(leave.decision)
      const speed = Math.max(1600, Math.hypot(leave.from.vx, leave.from.vy))
      const far = Math.max(innerWidth, innerHeight)
      const to = calm()
        ? { opacity: 0 }
        : { transform: `translate(${leave.from.x + dx * far}px, ${leave.from.y + dy * far}px) rotate(${dx * 25}deg)`, opacity: 0.4 }
      node.animate(to, { duration: calm() ? 200 : (far / speed) * 1000, easing: 'linear', fill: 'forwards' }).onfinish = () => onGone?.()
    } else if (enterFrom) {
      if (calm()) node.animate([{ opacity: 0 }, { opacity: 1 }], 200)
      else {
        const [dx, dy] = EXIT[enterFrom]
        pos.current = { x: dx * innerWidth * 0.6, y: dy * innerHeight * 0.6, vx: 0, vy: 0 }
        paint()
        settle()
      }
    }
    return () => cancelAnimationFrame(frame.current)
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
    cancelAnimationFrame(frame.current)
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = pos.current
    drag.current = { x, y, startX: e.clientX, startY: e.clientY, moved: false, onArt: !!target.closest('.art'), trail: [] }
  }

  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved && Math.hypot(dx, dy) < 8) return
    d.moved = true
    d.trail = [...d.trail.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, e.clientX, e.clientY]]
    pos.current.x = d.x + dx
    // Nothing is below, so pulling down resists.
    pos.current.y = d.y + dy > 0 ? (d.y + dy) * 0.3 : d.y + dy
    paint()
  }

  function up(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved && d.onArt && e.type === 'pointerup') sound.toggle(card)
    const [t, x, y] = d.trail[0] ?? [e.timeStamp, e.clientX, e.clientY]
    const dt = Math.max(1, e.timeStamp - t) / 1000
    pos.current.vx = d.moved ? (e.clientX - x) / dt : 0
    pos.current.vy = d.moved ? (e.clientY - y) / dt : 0
    const p = pos.current
    // Decide by where the throw would land, not by where it was released.
    const decision = d.moved && e.type === 'pointerup' ? direction(p.x + p.vx * 0.1, p.y + p.vy * 0.1) : null
    if (decision) onDecide?.(decision, { ...p })
    else settle()
  }

  const art = card.clip?.artworkUrl
  return (
    <article ref={el} className={`card ${role}`} aria-hidden={role !== 'top'} inert={role !== 'top'} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {art && !noArt && <img className="wash" src={art.replace('600x600bb', '120x120bb')} alt="" draggable={false} />}
      <div className="art">
        {art && !noArt ? <img src={art} alt="" draggable={false} onError={() => setNoArt(true)} /> : <Icon name="music" />}
        {(['remove', 'keep', 'later'] as const).map((d) => (
          <strong key={d} className={`stamp ${d}`} data-for={d} aria-hidden>
            {LABEL[d]}
          </strong>
        ))}
      </div>
      <div className="info" ref={info}>
        <h1>{card.title}</h1>
        <p className="artist">{card.artist}</p>
        {card.album && <p className="muted">{card.album}</p>}
        <ul className="chips">
          <li>{likedLabel(card)}</li>
          {card.year > 0 && <li>{card.year}</li>}
          <li>{length(card.durationSec)}</li>
        </ul>
        {card.related.length > 0 && (
          <div className="related">
            <p className="muted">You also have:</p>
            <ul>
              {card.related.map((r) => (
                <li key={r.id}>
                  <button onClick={() => sound.toggle(r)} aria-label={`Play or pause ${r.title} by ${r.artist}`}>
                    <Icon name="play" />
                  </button>
                  <span>
                    <i>{r.title}</i> – {r.artist} <span className="muted">{[r.album, length(r.durationSec)].filter(Boolean).join(' · ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  )
}
