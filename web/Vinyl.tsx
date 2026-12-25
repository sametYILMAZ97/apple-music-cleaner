import { motion, type MotionValue } from 'motion/react'
import type { CSSProperties } from 'react'

/** The same song always gets the same colour. */
export function hue(id: string) {
  let sum = 0
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 360
  return sum
}

type Song = { id: string; art?: string | null }

/** The record of a song. Its label is the artwork, or the colour of the song when there is none. */
export const Vinyl = ({ id, art, small = false }: Song & { small?: boolean }) => (
  <span className="vinyl absolute inset-0 grid place-items-center inset-ring inset-ring-white/15">
    <span className={`relative overflow-hidden rounded-full ${small ? 'size-[70%]' : 'size-[64%]'}`} style={{ background: `oklch(0.8 0.13 ${hue(id)})` }}>
      {art && (
        <img
          key={art}
          className="absolute inset-0 size-full object-cover"
          src={small ? art.replace('600x600bb', '120x120bb') : art}
          alt=""
          draggable={false}
          loading={small ? 'lazy' : undefined}
          // The colour below stays.
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </span>
    {!small && <span className="absolute size-[4%] rounded-full bg-ink ring-2 ring-white/25" />}
  </span>
)

type Point = [number, number]

/** Where the record is hit, in percent. Off centre, so the pieces have different sizes. */
const HIT: Point = [41, 44]
/** The cracks: their direction in degrees, and how far each one bends on its way out. */
const CRACKS: Point[] = [[8, 9], [57, -8], [101, 10], [163, -9], [214, 8], [262, -10], [318, 9]]

const from = ([x, y]: Point, degrees: number, distance: number): Point => {
  const a = (degrees * Math.PI) / 180
  return [x + Math.cos(a) * distance, y + Math.sin(a) * distance]
}

/** Neighbours share the same bent edge, so the pieces fit together without a gap before they move. */
const PIECES = CRACKS.map(([start, bend], i) => {
  const [next, nextBend] = CRACKS[(i + 1) % CRACKS.length]
  const end = next > start ? next : next + 360
  const middle = (start + end) / 2
  // 110 is outside the record, which cuts the outer edge round by itself.
  const outline = [HIT, from(HIT, start + bend, 22), from(HIT, start, 110), from(HIT, middle, 110), from(HIT, end, 110), from(HIT, end + nextBend, 22)]
  return { clip: `polygon(${outline.map((p) => `${p[0].toFixed(2)}% ${p[1].toFixed(2)}%`).join(',')})`, angle: middle, turn: (i % 2 ? -1 : 1) * (50 + i * 14) }
})

/** The record cracks, holds for a moment, then falls apart. */
const TIMES = [0, 0.12, 0.3, 1]

const LINES = CRACKS.map(([degrees, bend]) => `M${HIT}L${from(HIT, degrees + bend, 22)}L${from(HIT, degrees, 110)}`)

/** The cracks before the record breaks. `open` goes from 0 to 1, from the hit to the edge. */
export const Cracks = ({ open, className = 'stroke-[1.2]' }: { open: number | MotionValue<number>; className?: string }) => (
  <motion.svg
    viewBox="0 0 100 100"
    className="pointer-events-none absolute inset-0 size-full overflow-hidden rounded-full fill-none"
    style={{ '--open': open } as CSSProperties}
    aria-hidden
  >
    {/* A light edge, or the cracks would not show on the black part. */}
    {['stroke-white/70', 'stroke-ink'].map((colour, i) => (
      <path
        key={colour}
        d={LINES.join('')}
        pathLength={1}
        transform={i ? undefined : 'translate(0.5 0.5)'}
        className={`${className} ${colour} [stroke-dasharray:1] [stroke-dashoffset:calc(1-var(--open))]`}
      />
    ))}
  </motion.svg>
)

/** A small record for lists. It is cracked when the song goes. */
export const Thumb = ({ id, art, broken, className = '' }: Song & { broken: boolean; className?: string }) => (
  <span className={`absolute inset-0 ${className}`} aria-hidden>
    <Vinyl id={id} art={art} small />
    <Cracks open={Number(broken)} className="stroke-[3] transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none" />
  </span>
)

/** A record that breaks once. `turn` is how far it was turned before, in degrees. */
export const Shatter = ({ id, art, small, turn: before = 0, onGone }: Song & { small?: boolean; turn?: number; onGone?: () => void }) => (
  <div className="pointer-events-none absolute inset-0" aria-hidden>
    {PIECES.map(({ clip, angle, turn }, i) => {
      // The pieces turn with the record, but they always fall down.
      const [x, y] = from([0, 0], angle + before, 1)
      return (
        <motion.div
          key={clip}
          className="absolute inset-0 will-change-transform"
          style={{ clipPath: clip }}
          initial={{ x: 0, y: 0, rotate: before, opacity: 1 }}
          animate={{
            x: ['0%', `${x * 3}%`, `${x * 5}%`, `${x * 75}%`],
            // Up or down with the hit, then everything falls.
            y: ['0%', `${y * 3}%`, `${y * 5}%`, `${y * 35 + 110}%`],
            rotate: [before, before + turn * 0.02, before + turn * 0.04, before + turn],
            opacity: [1, 1, 1, 0],
          }}
          transition={{
            duration: 0.95,
            times: TIMES,
            ease: ['easeOut', 'linear', 'easeOut'],
            y: { duration: 0.95, times: TIMES, ease: ['easeOut', 'linear', [0.45, 0, 0.9, 0.7]] },
            opacity: { duration: 0.95, times: [0, 0.3, 0.75, 1] },
          }}
          onAnimationComplete={i === 0 ? onGone : undefined}
        >
          <Vinyl id={id} art={art} small={small} />
        </motion.div>
      )
    })}
  </div>
)

/** Six at the bottom, then five, and so on. More would only slow the page down. */
const PILE = 21
const SIZE = 7
const RISE = 2.3

/**
 * One broken record per song. They fall in one by one, break when they land, and stay.
 * `total` keeps the places when more songs come. The first `seen` records lie there already. Everything is in em, so the text size scales it.
 */
export function Pile({ songs, total, seen, wait = 0.15, className = '' }: { songs: { songId: string; artworkUrl: string | null }[]; total: number; seen: number; wait?: number; className?: string }) {
  const size = Math.min(PILE, total)
  let base = 1
  while ((base * (base + 1)) / 2 < size) base++
  const places: { left: number; row: number }[] = []
  for (let row = 0, width = base; places.length < size; row++, width--) {
    // The last row can be shorter. It stays in the middle.
    const used = Math.min(width, size - places.length)
    for (let i = 0; i < used; i++) places.push({ left: i - (used - 1) / 2, row })
  }
  const rows = places.at(-1)?.row ?? 0
  return (
    <div className={`relative mx-auto w-full max-w-[28em] ${className}`} style={{ height: `${SIZE + rows * RISE + 1}em` }} aria-hidden>
      {songs.slice(0, size).map(({ songId, artworkUrl }, i) => {
        const { left, row } = places[i]
        const delay = wait + Math.max(0, i - seen) * 0.07
        const lies = i < seen
        return (
          <motion.div
            key={songId}
            className="absolute left-1/2"
            // Neighbours overlap, and the widest row still fits on a small phone.
            style={{ width: `${SIZE}em`, height: `${SIZE}em`, bottom: `${row * RISE}em`, marginLeft: `calc(${left} * min(3.6em, (100% - ${SIZE + 1}em) / 5) - ${SIZE / 2}em)` }}
            initial={lies ? false : { y: -260, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ y: { duration: 0.32, delay, ease: 'easeIn' }, opacity: { duration: 0.1, delay } }}
          >
            <div className="absolute inset-0" style={{ rotate: `${hue(songId)}deg` }}>
              {PIECES.map(({ clip, angle, turn }) => {
                const [x, y] = from([0, 0], angle, 8)
                return (
                  <motion.div
                    key={clip}
                    className="absolute inset-0"
                    style={{ clipPath: clip }}
                    initial={lies ? false : { x: 0, y: 0, rotate: 0 }}
                    animate={{ x: `${x}%`, y: `${y}%`, rotate: turn * 0.12 }}
                    transition={{ type: 'spring', bounce: 0.35, duration: 0.5, delay: delay + 0.3 }}
                  >
                    <Vinyl id={songId} art={artworkUrl} small />
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
