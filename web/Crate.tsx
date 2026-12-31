import { motion } from 'motion/react'
import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { hue, Vinyl } from './Vinyl.tsx'

/** More sleeves would be hidden behind the others. */
export const MOST = 10
/** A sleeve stands so much higher than the one in front of it, in percent of its size. It is also a little smaller. */
const STEP = 2.6
const SHRINK = 0.013

/** The end of a board shows between the fingers of the corner joint. */
const JOINT = 'repeating-linear-gradient(#0000 0 12.5%, #1c0f07cc 12.5% 13.3%, #b98554 13.3% 24.2%, #1c0f07cc 24.2% 25%)'

/** Used paper: the record inside has worn a ring into it, and the upper edge is rubbed light. Sleeves further back are in the shade. */
const Paper = ({ places }: { places: number }) => (
  <>
    <span className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,#0000_60.5%,#ffffff1f_62%,#0000001a_64%,#0000_66%)]" />
    <span className="absolute inset-0 bg-linear-150 from-white/20 via-transparent via-30% to-black/40 inset-shadow-[0_1.5px_0_#fff8,0_0_3px_#000a]" />
    <motion.span className="absolute inset-0 bg-black" initial={false} animate={{ opacity: Math.min(0.62, places * 0.075) }} />
  </>
)

const SLEEVE = 'absolute inset-0 origin-bottom overflow-hidden rounded-[2px] shadow-[0_-2px_7px_#0009]'
export const paper = (h: number) => `linear-gradient(160deg, oklch(0.62 0.1 ${h}), oklch(0.36 0.08 ${h}))`

/** The front of a sleeve: the cover, on paper in the colour of the song. Give the parent `paper(hue(id))` as background. */
export const Cover = ({ art, places = 0 }: { art?: string | null; places?: number }) => (
  <>
    {art && <img src={art} alt="" className="size-full object-cover" draggable={false} loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} />}
    <Paper places={places} />
  </>
)

/** A sleeve that only stands there. `places` counts from the front. */
export const Sleeve = ({ colour, places }: { colour: number; places: number }) => (
  <div className={SLEEVE} style={{ background: paper(colour), translate: `0 ${-places * STEP}%`, scale: 1 - places * SHRINK, rotate: `${((colour % 9) - 4) * 0.3}deg` }}>
    <Paper places={places} />
  </div>
)

/**
 * A record crate as in a shop, seen a little from above. It is as wide as its parent.
 * `children` are the sleeves in it, the newest in front. `tab` is written on the card behind them. `slot` is the place of the front sleeve.
 */
export function Box({ tab, picked = false, slot, children }: { tab: ReactNode; picked?: boolean; slot?: Ref<HTMLDivElement>; children?: ReactNode }) {
  const card = picked ? 'bg-later' : 'bg-[#efe6d6]'
  return (
    <div className="relative">
      {/* The inside: the back wall and the two sides. */}
      <div className="absolute inset-x-0 bottom-0 aspect-[100/61]">
        <div className="wood absolute inset-0 [clip-path:polygon(0_24.6%,9%_0,91%_0,100%_24.6%,100%_100%,0_100%)]" />
        <svg viewBox="0 0 100 61" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path d="M9 0H91V61H9z" className="fill-black/70" />
          <path d="M0 15L9 0V61H0z" className="fill-black/35" />
          <path d="M100 15L91 0V61H100z" className="fill-black/50" />
          {/* The upper edges of the boards catch the light. */}
          <path d="M0 15L9 0H91L100 15H97.4L89.6 1.8H10.4L2.6 15z" className="fill-[#d9a674]" />
          <path d="M0 15L9 0H91L100 15" className="fill-none stroke-[#fff1dc]/70" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>

      <div ref={slot} className="relative mx-auto aspect-square w-[78%]">
        {/* The card that divides the crate. It is taller than the sleeves, so its tab is always in view. */}
        <div
          className={`absolute inset-x-0 -top-[9%] bottom-0 rounded-t-[3px] shadow-[0_-2px_8px_#0007] transition-colors ${card} bg-linear-to-b from-transparent to-black/25`}
          style={{ translate: `0 ${-MOST * STEP}%`, scale: 1 - MOST * SHRINK }}
        >
          <p className={`absolute bottom-full left-[5%] max-w-[90%] rounded-t-md px-[0.65em] pt-[0.35em] pb-[0.1em] leading-tight font-medium tracking-tight text-[#2a2018] inset-shadow-[0_1px_0_#fff9] transition-colors ${card}`}>{tab}</p>
        </div>
        {children}
      </div>

      {/* The front board, with a grip hole and finger joints at both corners. */}
      <div className="wood relative -mt-[42%] aspect-[100/46] overflow-hidden rounded-t-[2px] shadow-[0_-10px_18px_#0009]">
        <span className="absolute inset-0 bg-linear-to-b from-[#ffd9a8]/12 via-transparent via-35% to-black/55" />
        {/* Its upper face. */}
        <span className="absolute inset-x-0 top-0 h-[7%] border-b border-[#2a170b]/80 bg-[#dcab7a] inset-shadow-[0_1px_0_#fff3e0cc]" />
        <span className="absolute top-[36%] left-1/2 h-[19%] w-[30%] -translate-x-1/2 rounded-full bg-linear-to-b from-black to-[#1d110a] shadow-[0_1px_0_#ffdfb866,0_-1px_0_#000a] inset-shadow-[0_4px_7px_#000]" />
        {['left-0 border-r', 'right-0 border-l'].map((side) => (
          <span key={side} className={`absolute top-[7%] bottom-0 w-[6.5%] border-[#1c0f07]/70 ${side}`} style={{ background: JOINT }} />
        ))}
        <span className="absolute inset-0 inset-shadow-[0_0_14px_#000a]" />
      </div>
    </div>
  )
}

/** Where the record is in the window when I let it go. */
type Kept = { id: string; art?: string | null; x: number; y: number; size: number; turn: number; speed: number }
export type CrateRef = {
  /** False when there is no crate, because the window is too narrow. */
  put: (record: Kept) => boolean
  take: (id: string) => void
}

/** The records I keep fly into this crate. The card behind them counts them. */
export function Crate({ ref, kept }: { ref: Ref<CrateRef>; kept: number }) {
  const [records, setRecords] = useState<(Kept & { key: number })[]>([])
  const slot = useRef<HTMLDivElement>(null)
  const nextKey = useRef(0)

  useImperativeHandle(ref, () => ({
    put(record) {
      const place = slot.current!.getBoundingClientRect()
      if (!place.width) return false
      const key = nextKey.current++
      // From the window to the place in the crate.
      const x = record.x - place.x - place.width / 2
      const y = record.y - place.y - place.height / 2
      setRecords((list) => [...list.slice(1 - MOST), { ...record, key, x, y, size: record.size / place.width }])
      return true
    },
    take: (id) => setRecords((list) => list.filter((r) => r.id !== id)),
  }))

  return (
    // In the middle of the room right of the free column, see COLUMN in Deck.tsx. It stands on the shelf.
    <div className="pointer-events-none fixed right-[calc((50vw-280px)/2)] bottom-7 z-3 w-[min(21rem,50vw-312px)] translate-x-1/2 max-[1000px]:hidden" aria-hidden>
      <Box
        slot={slot}
        tab={
          <span className="flex items-baseline gap-2 text-[0.95rem]">
            Kept <b className="text-lg font-bold tabular-nums">{kept}</b>
          </span>
        }
      >
        {records.map((r, i) => {
          const places = records.length - 1 - i
          // A hard throw arrives earlier.
          const time = 0.85 - 0.25 * Math.min(1, r.speed / 3000)
          return (
            <motion.div
              key={r.key}
              className="absolute inset-0"
              initial={false}
              animate={{ y: `${-places * STEP}%`, scale: 1 - places * SHRINK }}
              transition={{ type: 'spring', bounce: 0.3, duration: 0.6, delay: places ? 0 : 0.1 }}
            >
              {/* It flies over the crate and then drops into its sleeve. */}
              {places === 0 && (
                <motion.div
                  className="absolute inset-[2%]"
                  initial={{ x: r.x, y: r.y, scale: r.size / 0.96, rotate: 0 }}
                  animate={{ x: 0, y: [r.y, r.y * 0.72, '-92%', '0%'], scale: 1, rotate: 8 }}
                  transition={{ duration: time, ease: [0.25, 0.6, 0.45, 1], y: { duration: time, times: [0, 0.2, 0.62, 1], ease: ['easeOut', 'easeInOut', 'easeIn'] } }}
                >
                  <Vinyl id={r.id} art={r.art} turn={r.turn} />
                </motion.div>
              )}
              {/* The sleeve comes up first, and gives way a little when the record lands in it. */}
              <motion.div
                className={SLEEVE}
                style={{ background: paper(hue(r.id)) }}
                initial={{ y: '75%', rotate: 0 }}
                animate={{ y: ['75%', '0%', '0%', '3.5%', '0%'], rotate: ((hue(r.id) % 9) - 4) * 0.3 }}
                transition={{ duration: time + 0.3, times: [0, 0.4, time / (time + 0.3), (time + 0.08) / (time + 0.3), 1], ease: 'easeOut' }}
              >
                <Cover art={r.art} places={places} />
              </motion.div>
            </motion.div>
          )
        })}
      </Box>
    </div>
  )
}
