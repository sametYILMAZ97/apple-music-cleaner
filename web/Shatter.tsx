import { motion } from 'motion/react'
import { hue } from './Cover.tsx'
import { spring } from './ui.tsx'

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
  const [x, y] = from([0, 0], middle, 1)
  return { clip: `polygon(${outline.map((p) => `${p[0].toFixed(2)}% ${p[1].toFixed(2)}%`).join(',')})`, x, y, turn: (i % 2 ? -1 : 1) * (50 + i * 14) }
})

/** The record cracks, holds for a moment, then falls apart. */
const TIMES = [0, 0.12, 0.3, 1]

const Label = ({ id, art }: { id: string; art?: string | null }) => (
  <span
    className="size-[38%] rounded-full bg-cover"
    style={art ? { backgroundImage: `url("${art.replace('600x600bb', '120x120bb')}")` } : { background: `oklch(0.8 0.13 ${hue(id)})` }}
  />
)

type Props = { id: string; art?: string | null; delay?: number; className?: string; onGone?: () => void }

/** A record that breaks once. Its label shows the artwork or the colour of the song. */
export function Shatter({ id, art, delay = 0.12, className = '', onGone }: Props) {
  return (
    <div className={`pointer-events-none aspect-square ${className}`} aria-hidden>
      {PIECES.map(({ clip, x, y, turn }, i) => (
        <motion.div
          key={clip}
          className="vinyl absolute inset-0 grid place-items-center will-change-transform"
          style={{ clipPath: clip }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{
            x: ['0%', `${x * 2.5}%`, `${x * 4}%`, `${x * 85}%`],
            // Up or down with the hit, then everything falls.
            y: ['0%', `${y * 2.5}%`, `${y * 4}%`, `${y * 35 + 95}%`],
            rotate: [0, turn * 0.02, turn * 0.04, turn],
            opacity: [1, 1, 1, 0],
          }}
          transition={{
            duration: 0.95,
            delay,
            times: TIMES,
            ease: ['easeOut', 'linear', 'easeOut'],
            y: { duration: 0.95, delay, times: TIMES, ease: ['easeOut', 'linear', [0.45, 0, 0.9, 0.7]] },
            opacity: { duration: 0.95, delay, times: [0, 0.3, 0.65, 1] },
          }}
          onAnimationComplete={i === 0 ? onGone : undefined}
        >
          <Label id={id} art={art} />
        </motion.div>
      ))}
    </div>
  )
}

/** The next record comes in while the pieces of the last one still fall. */
export const Whole = ({ id, art }: { id: string; art?: string | null }) => (
  <motion.div
    className="vinyl absolute inset-0 grid place-items-center inset-ring inset-ring-white/20"
    initial={{ scale: 0.5, opacity: 0 }}
    animate={{ scale: 1, opacity: 1 }}
    transition={{ ...spring, delay: 0.25 }}
  >
    <Label id={id} art={art} />
  </motion.div>
)

/** Six at the bottom, then five, and so on. More would only slow the page down. */
const PILE = 21
const SIZE = 7
const RISE = 2.3

/** One broken record per song. They fall in one by one, break when they land, and stay. */
export function Pile({ songs }: { songs: { songId: string; artworkUrl: string | null }[] }) {
  const shown = songs.slice(0, PILE)
  let base = 1
  while ((base * (base + 1)) / 2 < shown.length) base++
  const places: { left: number; row: number }[] = []
  for (let row = 0, width = base; places.length < shown.length; row++, width--) {
    // The last row can be shorter. It stays in the middle.
    const used = Math.min(width, shown.length - places.length)
    for (let i = 0; i < used; i++) places.push({ left: i - (used - 1) / 2, row })
  }
  const rows = places.at(-1)!.row
  return (
    <div className="relative mx-auto w-full max-w-md" style={{ height: `${SIZE + rows * RISE + 1}rem` }} aria-hidden>
      {shown.map(({ songId, artworkUrl }, i) => {
        const { left, row } = places[i]
        const delay = 0.15 + i * 0.07
        return (
          <motion.div
            key={songId}
            className="absolute left-1/2"
            // Neighbours overlap, and the widest row still fits on a small phone.
            style={{ width: `${SIZE}rem`, height: `${SIZE}rem`, bottom: `${row * RISE}rem`, marginLeft: `calc(${left} * min(3.6rem, (100% - ${SIZE + 1}rem) / 5) - ${SIZE / 2}rem)` }}
            initial={{ y: -260, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ y: { duration: 0.32, delay, ease: 'easeIn' }, opacity: { duration: 0.1, delay } }}
          >
            <div className="absolute inset-0" style={{ rotate: `${hue(songId)}deg` }}>
              {PIECES.map(({ clip, x, y, turn }) => (
                <motion.div
                  key={clip}
                  className="vinyl absolute inset-0 grid place-items-center inset-ring inset-ring-white/20"
                  style={{ clipPath: clip }}
                  initial={{ x: 0, y: 0, rotate: 0 }}
                  animate={{ x: `${x * 8}%`, y: `${y * 8}%`, rotate: turn * 0.12 }}
                  transition={{ type: 'spring', bounce: 0.35, duration: 0.5, delay: delay + 0.3 }}
                >
                  <Label id={songId} art={artworkUrl} />
                </motion.div>
              ))}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
