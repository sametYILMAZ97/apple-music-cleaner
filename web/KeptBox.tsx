import { animate, motion, useMotionValue } from 'motion/react'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import type { Disc } from '../server/app.ts'
import { keptPile, type Spot } from './kept.ts'
import { Scale } from './Scale.tsx'
import { calm, cls, spring, useSize } from './ui.tsx'
import { Vinyl } from './Vinyl.tsx'

/** Where a record is in the window. `turn` is the angle of its label in degrees. */
export type Seen = { x: number; y: number; size: number; turn: number }
export type KeptRef = {
  /** The record flies from its place in the window to its place in the box. False when the box is closed: then it must leave in another way. */
  put: (record: Seen & { id: string; art?: string | null; colour?: string | null }) => boolean
  /** Takes a record out and gives the place it had in the window, so the page can let it fly back from there. Null when it is not here. */
  take: (id: string) => Seen | null
}

/** It flew here from the hand. */
const LAND = { type: 'spring', bounce: 0.15, duration: 0.55 } as const

/** The shadow of a kept record of `size` px, for an element that is drawn `k` times smaller than it is. */
const shadow = (size: number, k: number) => `0 ${0.05 * size * k}px ${0.1 * size * k}px rgb(16 20 28 / 0.6)`

type Goal = Spot & { size: number }

/** A record in the air. It flies over the whole page, because the box cuts what is outside. */
function Flying({ song, from, to, node, onLand, onRest }: { song: Disc; from: Seen; to: () => Goal; node: (el: HTMLElement | null) => void; onLand: () => void; onRest: () => void }) {
  // As big as in the hand, so it is sharp on its whole way.
  const x = useMotionValue(from.x - from.size / 2)
  const y = useMotionValue(from.y - from.size / 2)
  const scale = useMotionValue(1)
  useLayoutEffect(() => {
    const { left, bottom, size } = to()
    const moves = ([[x, left], [y, bottom - size], [scale, size / from.size]] as const).map(([value, end]) => animate(value, end, LAND))
    let landed = false
    const land = () => {
      if (!landed) onLand()
      landed = true
    }
    // The count changes when it is there, not when the spring is completely quiet. A short way can be quiet before.
    const timer = setTimeout(land, LAND.duration * 1000)
    void Promise.all(moves).then(() => {
      land()
      onRest()
    })
    return () => {
      clearTimeout(timer)
      moves.forEach((m) => m.stop())
    }
  }, [])
  return createPortal(
    <motion.div ref={node} className="pointer-events-none fixed top-0 left-0 z-5 origin-top-left rounded-full shadow-record will-change-transform" style={{ x, y, scale, width: from.size, height: from.size }} aria-hidden>
      <Vinyl id={song.id} art={song.artworkUrl} colour={song.colour} turn={from.turn} />
    </motion.div>,
    document.body,
  )
}

/** One kept record in the box. `from` is where it was thrown. */
function Lying({ song, goal, turn, from, hidden }: { song: Disc; goal: Goal; turn: number; from: boolean; hidden: boolean }) {
  const [full] = useState(goal.size)
  // Counted from the floor, so a box that gets lower moves nothing over its edge.
  const x = useMotionValue(goal.left)
  const y = useMotionValue(-goal.bottom)
  const scale = useMotionValue(1)
  const opened = useRef(false)
  useLayoutEffect(() => {
    const ways = [[x, goal.left], [y, -goal.bottom], [scale, goal.size / full]] as const
    const first = !opened.current
    opened.current = true
    if (first || calm() || hidden) return ways.forEach(([value, end]) => value.jump(end))
    const moves = ways.map(([value, end]) => animate(value, end, spring))
    return () => moves.forEach((m) => m.stop())
  }, [goal.left, goal.bottom, goal.size])
  return (
    <motion.div data-record={song.id} data-turn={turn} className={cls('absolute bottom-0 left-0 origin-bottom-left rounded-full', hidden && 'invisible')} style={{ x, y, scale, width: full, height: full, boxShadow: shadow(goal.size, full / goal.size) }}>
      {/* A thrown record had the large cover. Another picture would have to load first. */}
      <Vinyl id={song.id} art={song.artworkUrl} colour={song.colour} small={!from} turn={turn} />
    </motion.div>
  )
}

type Props = {
  ref?: Ref<KeptRef>
  /** The whole records, the oldest first. */
  songs: Disc[]
  /** A record arrived. This is the moment to change a count. */
  onLand?: (id: string) => void
}

/** What lies in the grey box of the kept songs: small whole records, piled up from the floor in front of the scale, and the line at their top. It fills its parent, the box of a `Bay`. */
export function KeptBox({ ref, songs, onLand }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const room = useSize(box)
  /** Every record that was thrown in here, and where it came from. */
  const thrown = useRef(new Map<string, Seen>())
  const flights = useRef(new Map<string, HTMLElement>())
  /** The records that are there. `landed` is a moment before `rested`, when the one that flew is gone. */
  const [landed, setLanded] = useState<ReadonlySet<string>>(new Set())
  const [rested, setRested] = useState<ReadonlySet<string>>(new Set())
  const open = room.width > 60 && room.height > 60
  const { size, sunk, spots } = open ? keptPile(room.width, room.height, songs.length) : { size: 0, sunk: 0, spots: [] }
  const flies = (id: string, done: ReadonlySet<string>) => !calm() && thrown.current.has(id) && !done.has(id)
  const there = songs.flatMap((s, i) => (spots[i] && !flies(s.id, landed) ? [spots[i]] : []))

  const add = (set: typeof setLanded, id: string) => set((old) => new Set(old).add(id))
  useImperativeHandle(ref, () => ({
    put({ id, x, y, size, turn }) {
      if (!box.current!.clientWidth) return false
      thrown.current.set(id, { x, y, size, turn })
      const without = (old: ReadonlySet<string>) => (old.has(id) ? new Set([...old].filter((other) => other !== id)) : old)
      setLanded(without)
      setRested(without)
      // It is there at once.
      if (calm()) onLand?.(id)
      return true
    },
    take(id) {
      const node = [...box.current!.querySelectorAll<HTMLElement>('[data-record]')].find((n) => n.dataset.record === id)
      if (!node) return null
      const at = (flights.current.get(id) ?? node).getBoundingClientRect()
      thrown.current.delete(id)
      return { x: at.x + at.width / 2, y: at.y + at.height / 2, size: at.width, turn: Number(node.dataset.turn) }
    },
  }))

  return (
    <Scale side="right" front level={open ? { count: there.length, top: there.reduce((top, s) => Math.max(top, s.bottom + size), 0), sunk } : null}>
      <div ref={box} className="absolute inset-0">
        {spots.map((spot, i) => {
          const song = songs[i]
          const from = thrown.current.get(song.id)
          const goal = { ...spot, size }
          // Far below the floor nobody sees it.
          if (spot.bottom + size < -size) return null
          const air = flies(song.id, rested)
          return (
            <div key={song.id}>
              <Lying song={song} goal={goal} turn={from?.turn ?? (i * 47) % 360} from={!!from} hidden={air} />
              {air && from && (
                <Flying
                  song={song}
                  from={from}
                  to={() => {
                    const at = box.current!.getBoundingClientRect()
                    return { left: at.left + goal.left, bottom: at.bottom - goal.bottom, size }
                  }}
                  node={(el) => void (el ? flights.current.set(song.id, el) : flights.current.delete(song.id))}
                  onLand={() => {
                    add(setLanded, song.id)
                    onLand?.(song.id)
                  }}
                  onRest={() => add(setRested, song.id)}
                />
              )}
            </div>
          )
        })}
      </div>
    </Scale>
  )
}
