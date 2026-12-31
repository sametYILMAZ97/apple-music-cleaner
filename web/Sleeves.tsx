import { motion } from 'motion/react'
import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { hue, Vinyl } from './Vinyl.tsx'

/** More sleeves would be hidden behind the others. */
export const MOST = 10
/** A sleeve stands so much higher than the one in front of it, in percent of its size. It is also a little smaller. */
const STEP = 2.6
const SHRINK = 0.013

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

/** A sleeve in a stack that only stands there. `places` counts from the front. `children` are printed on it, in strong colours. */
export const Sleeve = ({ colour, places, children }: { colour: number; places: number; children?: ReactNode }) => (
  <div className={SLEEVE} style={{ background: `linear-gradient(160deg, oklch(0.66 0.16 ${colour}), oklch(0.42 0.14 ${colour}))`, translate: `0 ${-places * STEP}%`, scale: 1 - places * SHRINK, rotate: `${places ? ((colour % 9) - 4) * 0.3 : 0}deg` }}>
    {children}
    <Paper places={places} />
  </div>
)

/** Where the record is in the window when I let it go. */
type Kept = { id: string; art?: string | null; x: number; y: number; size: number; turn: number; speed: number }
export type RackRef = {
  /** False when there is no rack, because the window is too narrow. */
  put: (record: Kept) => boolean
  take: (id: string) => void
}

/** The records I keep fly into their sleeves here. They stand in a low rack of dark metal, the newest in front, and the rack counts them. */
export function Rack({ ref, kept }: { ref: Ref<RackRef>; kept: number }) {
  const [records, setRecords] = useState<(Kept & { key: number })[]>([])
  const slot = useRef<HTMLDivElement>(null)
  const nextKey = useRef(0)

  useImperativeHandle(ref, () => ({
    put(record) {
      const place = slot.current!.getBoundingClientRect()
      if (!place.width) return false
      const key = nextKey.current++
      // From the window to the place in the rack.
      const x = record.x - place.x - place.width / 2
      const y = record.y - place.y - place.height / 2
      setRecords((list) => [...list.slice(1 - MOST), { ...record, key, x, y, size: record.size / place.width }])
      return true
    },
    take: (id) => setRecords((list) => list.filter((r) => r.id !== id)),
  }))

  return (
    // In the middle of the room right of the free column, see COLUMN in Deck.tsx. It stands on the ledge.
    <div className="pointer-events-none fixed right-[calc((50vw-280px)/2)] bottom-8 z-3 w-[min(17rem,50vw-320px)] translate-x-1/2 max-[1000px]:hidden" aria-hidden>
      <div ref={slot} className="relative mx-auto aspect-square w-[86%]">
        {/* Nothing kept yet: the place for the first sleeve. */}
        {!records.length && <div className="absolute inset-0 rounded-[3px] border border-dashed border-white/20" />}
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
              {/* It flies over the rack and then drops into its sleeve. */}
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
      </div>
      {/* The rack: a low bar that covers the lower edge of the sleeves. */}
      <p className="relative -mt-[11%] flex h-12 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-[#3d3e43] to-[#18191b] text-[0.95rem] text-paper/80 inset-shadow-[0_1px_0_#ffffff47] shadow-[0_-6px_14px_#0008,0_10px_20px_#000a]">
        Kept <b className="font-display text-xl font-bold text-paper tabular-nums">{kept}</b>
      </p>
    </div>
  )
}
