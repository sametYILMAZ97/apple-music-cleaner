import { animate, motion, useMotionValue } from 'motion/react'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentProps, type Ref } from 'react'
import type { Disc } from '../server/app.ts'
import { Side } from './Band.tsx'
import { firstDrawn, keptSpots, rowSpots, type Spot } from './kept.ts'
import { calm, cls, spring, useSize } from './ui.tsx'
import { Vinyl } from './Vinyl.tsx'

/** Where a record is in the window. `turn` is the angle of its label in degrees. */
export type Seen = { x: number; y: number; size: number; turn: number }
export type KeptRef = {
  /** The record flies from its place in the window to its place in the zone. False when the zone is closed: then it must leave in another way. */
  put: (record: Seen & { id: string; art?: string | null; colour?: string | null }) => boolean
  /** Takes a record out and gives the place it had in the window, so the page can let it fly back from there. Null when it is not here. */
  take: (id: string) => Seen | null
}

/** It flew here from the hand. */
const LAND = { type: 'spring', bounce: 0.15, duration: 0.55 } as const

/** How a record got here. Only the first value counts. */
type Arrival = { from?: Seen; turn: number }

/** One kept record. `from` is where it was thrown, in the pixels of the zone. */
function Lying({ song, spot, height, arrival, onLand }: { song: Disc; spot: Spot; height: number; arrival: Arrival; onLand: () => void }) {
  const [{ from, turn }] = useState(arrival)
  // Counted from the floor, so a zone that gets lower moves nothing over its edge.
  const to = { x: spot.left, y: -spot.bottom }
  // Its element is as big as in the hand, so it is sharp on its whole way.
  const [full] = useState(from?.size ?? spot.size)
  const x = useMotionValue(from ? from.x - from.size / 2 : to.x)
  const y = useMotionValue(from ? from.y + from.size / 2 - height : to.y)
  const scale = useMotionValue(from ? 1 : spot.size / full)
  const [flies, setFlies] = useState(!!from && !calm())
  const opened = useRef(false)
  useLayoutEffect(() => {
    const first = !opened.current
    opened.current = true
    const goal = [[x, to.x], [y, to.y], [scale, spot.size / full]] as const
    if (calm() || (first && !from)) {
      for (const [value, end] of goal) value.jump(end)
      if (first && from) onLand()
      return
    }
    const moves = goal.map(([value, end]) => animate(value, end, flies ? LAND : spring))
    return () => moves.forEach((m) => m.stop())
  }, [to.x, to.y, spot.size])
  useLayoutEffect(() => {
    if (!flies) return
    // The count changes when it is there, not when the spring is completely quiet.
    const timer = setTimeout(() => {
      setFlies(false)
      onLand()
    }, LAND.duration * 1000)
    return () => clearTimeout(timer)
  }, [])
  // The shadow of a kept record, for an element that is drawn smaller than it is.
  const k = full / spot.size
  return (
    <motion.div
      data-record={song.id}
      data-turn={turn}
      className={cls('absolute bottom-0 left-0 origin-bottom-left rounded-full', flies && 'z-5 will-change-transform')}
      style={{ x, y, scale, width: full, height: full, boxShadow: `0 ${k}px ${2 * k}px rgb(0 0 20 / 0.6), 0 ${5 * k}px ${10 * k}px rgb(0 0 40 / 0.42)` }}
    >
      <Vinyl id={song.id} art={song.artworkUrl} colour={song.colour} small={!from} turn={turn} />
    </motion.div>
  )
}

type Props = Omit<ComponentProps<typeof Side>, 'tone' | 'action' | 'children'> & {
  ref?: Ref<KeptRef>
  /** The kept records of the round, the oldest first. */
  songs: Disc[]
  /** A record arrived. This is the moment to change a count. */
  onLand?: (id: string) => void
}

/** The blue zone at the right edge of the swipe page: the count, and the kept records, whole, each with a part of its label showing. */
export function KeptZone({ ref, songs, onLand, className, ...side }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const room = useSize(box)
  const thrown = useRef(new Map<string, Seen>())
  const open = room.width > 0 && room.height > 60
  const first = firstDrawn(songs.length)
  const shown = songs.slice(first)
  const spots = keptSpots(room.width, room.height, shown.length)

  useImperativeHandle(ref, () => ({
    put({ id, x, y, size, turn }) {
      const at = box.current!.getBoundingClientRect()
      if (!at.width) return false
      thrown.current.set(id, { x: x - at.x, y: y - at.y, size, turn })
      return true
    },
    take(id) {
      const node = [...box.current!.querySelectorAll<HTMLElement>('[data-record]')].find((n) => n.dataset.record === id)
      if (!node) return null
      const at = node.getBoundingClientRect()
      return { x: at.x + at.width / 2, y: at.y + at.height / 2, size: at.width, turn: Number(node.dataset.turn) }
    },
  }), [])

  return (
    // A record flies in from the song zone, so this zone must not cut it.
    <Side {...side} tone="blue" className={cls('lg:overflow-visible', className)}>
      <div ref={box} className="pointer-events-none absolute inset-0" aria-hidden>
        {open &&
          shown.map((s, i) => {
            const from = thrown.current.get(s.id)
            const land = () => {
              thrown.current.delete(s.id)
              onLand?.(s.id)
            }
            return <Lying key={s.id} song={s} spot={spots[i]} height={room.height} arrival={{ from, turn: from?.turn ?? ((first + i) * 47) % 360 }} onLand={land} />
          })}
      </div>
    </Side>
  )
}

/** Whole records in rows on the floor of their parent, which needs a position: the songs that a test found. */
export function Rows({ songs, className = 'absolute inset-0' }: { songs: Disc[]; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const room = useSize(box)
  const spots = rowSpots(room.width, room.height, songs.length)
  return (
    <div ref={box} className={cls('pointer-events-none', className)} aria-hidden>
      {room.width > 0 &&
        songs.map((s, i) => (
          <div key={s.id} className="absolute rounded-full shadow-[0_1px_2px_rgb(40_28_6/0.5),0_6px_10px_-2px_rgb(60_42_10/0.34)]" style={{ left: spots[i].left, bottom: spots[i].bottom, width: spots[i].size, height: spots[i].size }}>
            <Vinyl id={s.id} art={s.artworkUrl} colour={s.colour} small turn={(i * 47) % 360} />
          </div>
        ))}
    </div>
  )
}
