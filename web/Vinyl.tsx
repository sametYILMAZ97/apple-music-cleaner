import { motion, type MotionValue } from 'motion/react'
import type { CSSProperties, ReactNode } from 'react'
import { CRACKS } from './physics.ts'
import './pictures.ts'

/** The same song always gets the same colour. */
export function hue(id: string) {
  let sum = 0
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 360
  return sum
}

type Song = { id: string; art?: string | null }

/** The record of a song. Its label is the artwork, or the colour of the song when there is none. `turn` turns the disc, the light stays. */
export const Vinyl = ({ id, art, small = false, turn = 0, children }: Song & { small?: boolean; turn?: MotionValue<number> | number; children?: ReactNode }) => (
  <span className="absolute inset-0">
    <motion.span style={{ rotate: turn }} className="grooves absolute inset-0 grid place-items-center">
      <span className="relative size-1/2 overflow-hidden rounded-full" style={{ background: `oklch(0.72 0.11 ${hue(id)})` }}>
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
      {children}
    </motion.span>
    <span className="shine absolute inset-0" />
  </span>
)

const LINES = CRACKS.map((crack) => `M${crack.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}`)

/** The cracks before the record breaks. `open` goes from 0 to 1, from the hit to the edge. */
export const Cracks = ({ open, className = 'stroke-[0.55]' }: { open: number | MotionValue<number>; className?: string }) => (
  <motion.svg
    viewBox="0 0 100 100"
    className="pointer-events-none absolute inset-0 size-full overflow-hidden rounded-full fill-none"
    style={{ '--open': open } as CSSProperties}
    aria-hidden
  >
    {/* A light edge, or the cracks would not show on the black part. */}
    {['stroke-white/45', 'stroke-ink'].map((colour, i) => (
      <path
        key={colour}
        d={LINES.join('')}
        pathLength={1}
        transform={i ? undefined : 'translate(0.35 0.4)'}
        className={`${className} ${colour} [stroke-dasharray:1] [stroke-dashoffset:calc(1-var(--open))]`}
      />
    ))}
  </motion.svg>
)

/** A small record for lists. It is cracked when the song goes. */
export const Thumb = ({ id, art, broken, className = '' }: Song & { broken: boolean; className?: string }) => (
  <span className={`absolute inset-0 ${className}`} aria-hidden>
    <Vinyl id={id} art={art} small />
    <Cracks open={Number(broken)} className="stroke-[2.2] transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none" />
  </span>
)
