import { motion, type MotionValue } from 'motion/react'
import './pictures.ts'
import { cls } from './ui.tsx'

/** The same song always gets the same colour. */
function hue(id: string) {
  let sum = 0
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 360
  return sum
}

/** `colour` is the one from the server. Without it, and without a cover, the label gets a colour from the id. */
type Song = { id: string; art?: string | null; colour?: string | null }
/** A label with no cover. */
export const plain = ({ id, colour }: Song) => colour ?? `oklch(0.72 0.11 ${hue(id)})`
/** Apple sends a cover in any size. Small records take the small one. */
export const smallArt = (art: string) => art.replace('600x600bb', '120x120bb')

/** The record of a song. Its label is the artwork, or the colour of the song when there is none. `turn` turns the disc, the light stays. It fills its parent. */
export const Vinyl = ({ id, art, colour, small = false, turn = 0 }: Song & { small?: boolean; turn?: MotionValue<number> | number }) => (
  <span className="absolute inset-0">
    <motion.span style={{ rotate: turn }} className="grooves absolute inset-0 grid place-items-center">
      <span className="relative size-1/2 overflow-hidden rounded-full" style={{ background: plain({ id, colour }) }}>
        {art && (
          <img
            key={art}
            className="absolute inset-0 size-full object-cover"
            src={small ? smallArt(art) : art}
            alt=""
            draggable={false}
            loading={small ? 'lazy' : undefined}
            // A thrown record is a new element with a cover that is already here. It must not be plain for one frame.
            decoding="sync"
            // The colour below stays.
            onError={(e) => (e.currentTarget.hidden = true)}
          />
        )}
      </span>
    </motion.span>
    <span className="shine absolute inset-0" />
  </span>
)

/** A whole record that lies somewhere: with its shadow, and never with a crack. `className` gives its size and its place. */
export const Record = ({ className, ...song }: Song & { small?: boolean; turn?: MotionValue<number> | number; className?: string }) => (
  <span className={cls('relative block aspect-square rounded-full shadow-record', className)} aria-hidden>
    <Vinyl {...song} />
  </span>
)
