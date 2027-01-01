import { motionValue, type MotionValue } from 'motion/react'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { Disc } from '../server/app.ts'
import { boxZoom, type Level } from './boxes.ts'
import { Heap as Physics, type Drop, type Form, type Piece, type Place } from './physics.ts'
import { paintPiece, painter, type Art } from './paint.ts'
import { calm, cls } from './ui.tsx'
import { Vinyl } from './Vinyl.tsx'

/** All places are in the window. */
export type Thrown = Drop & Place & Omit<Art, 'id'>
export type HeapRef = {
  /** Throws a whole record. It flies from its place into the zone, gets smaller on its way and breaks where it hits. False when the zone is closed: then the record must leave in another way. */
  drop: (record: Thrown) => boolean
  /**
   * The pieces fly back to `to` and become one record again, after RETURN / 60 seconds. False when the record is not here.
   * Without `to` they go to the `home` of the throw. `out`: then the record flies out to the right.
   */
  recall: (id: string, to?: Place, out?: boolean) => boolean
}

/** A whole record in the air. It is an element and not paint, so it is as sharp as the record on the page. */
type Flight = { key: number; drop: Drop; art: Art; size: number; turn: MotionValue<number>; node: HTMLElement | null }
let nextKey = 0
/** More records than this are never in the air for a list. The next ones lie there at once. */
const CROWD = 8
/** A heap with more records than this is built after the page is there. */
const LATER = 60
/** While pieces move, the height of the heap is told every so many frames. */
const TELL = 8

type Props = {
  ref?: Ref<HeapRef>
  /** The records that are broken here, the oldest first. They lie there when the page opens. Later a new one flies in, and one that is gone becomes whole and flies out. */
  songs?: Disc[]
  /** New songs fall from this element. Without it they come in from the right. */
  from?: RefObject<HTMLElement | null>
  /** A record hit the heap and broke. This is the moment to change a count. */
  onLand?: (id: string) => void
  /** `box`: a grey measuring box. `band`: low, at the right end of the red band. `field`: along the foot of the red field. It never changes. */
  form?: Form
  /** Only for a `field`: the heap is not higher than this, in pixels. Without it, 45 % of the field. */
  high?: number
  /** Only for a `band`: how wide a heap of 100 songs would be. */
  full?: number
  /** How many records lie broken here, how high they lie, and what is below the floor. Called after every change, and while the pieces come to rest. */
  onLevel?: (level: Level) => void
  className?: string
}

/** The heap of broken records. It fills its parent, which needs a position. The floor is the lower edge. */
export function Heap({ ref, songs, from, onLand, form = 'box', high, full, onLevel, className = 'absolute inset-0' }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const over = useRef<HTMLCanvasElement>(null)
  const handle = useRef<HeapRef & { show: (songs: Disc[]) => void; fit: () => void }>(null)
  const [flights, setFlights] = useState<Flight[]>([])
  const seat = useRef<(f: Flight) => void>(() => {})
  const land = useRef(onLand)
  land.current = onLand
  const tell = useRef(onLevel)
  tell.current = onLevel
  const room = useRef({ high, full })
  room.current = { high, full }

  useLayoutEffect(() => {
    const node = canvas.current!
    const arts = new Map<string, Art>()
    const heap = new Physics({
      form,
      onBreak(id) {
        land.current?.(id)
        quiet = 0
      },
    })
    let air: Flight[] = []
    let frame = 0
    let timer = 0
    /** Frames until the height is told again. */
    let quiet = 0
    let told: Level = { count: -1, top: 0, sunk: 0 }
    let before = 0
    let late = 0
    let box = node.getBoundingClientRect()
    const paint = painter(node, heap, (id) => arts.get(id) ?? { id }, () => frame || draw())

    /** Puts the records in the air to their places. Makes the elements that are missing, and hides the ones that broke. */
    function fly(now: boolean) {
      const whole = heap.pieces.filter((p) => !p.outline)
      const gone = air.filter((f) => !whole.some((p) => p.drop === f.drop))
      const fresh = whole.filter((p) => !air.some((f) => f.drop === p.drop))
      for (const { node } of gone) if (node) node.style.visibility = 'hidden'
      if (gone.length || fresh.length) {
        air = [...air.filter((f) => !gone.includes(f)), ...fresh.map((p): Flight => ({ key: nextKey++, drop: p.drop, art: arts.get(p.drop.id) ?? { id: p.drop.id }, size: p.size, turn: motionValue((p.angle * 180) / Math.PI), node: null }))]
        // In a frame the element must be there at once, or the record would be gone for a moment.
        if (now && fresh.length) flushSync(() => setFlights(air))
        else setFlights(air)
      }
      for (const f of air) place(f)
    }
    function place(f: Flight) {
      const p = heap.pieces.find((p) => p.drop === f.drop && !p.outline)
      if (!p || !f.node) return
      f.node.style.visibility = p.state === 'air' && p.wait ? 'hidden' : 'visible'
      f.node.style.transform = `translate(${box.left + p.x - f.size / 2}px, ${box.bottom + p.y - f.size / 2}px) scale(${p.size / f.size})`
      f.turn.set((p.angle * 180) / Math.PI)
    }
    seat.current = place

    /** The pieces that fly back leave the zone, so they are painted on a canvas as big as the window. It has no pixels when nothing is on it. */
    function back(pieces: Piece[]) {
      const top = over.current!
      if (!pieces.length) return void (top.width && (top.width = top.height = 0))
      const sharp = Math.min(2, devicePixelRatio)
      top.width = innerWidth * sharp
      top.height = innerHeight * sharp
      const c = top.getContext('2d')!
      // The pieces of a record that sank come up through the floor. Nothing shows below it.
      c.rect(0, 0, top.width, box.bottom * sharp)
      c.clip()
      for (const p of pieces) {
        c.setTransform(sharp, 0, 0, sharp, (box.left + p.x) * sharp, (box.bottom + p.y) * sharp)
        paintPiece(c, p, paint.whole(p.drop.id))
      }
    }

    function level() {
      quiet = TELL
      if (!heap.piles || !tell.current) return
      const now = heap.level
      if (now.count === told.count && now.sunk === told.sunk && Math.abs(now.top - told.top) < 0.5) return
      told = now
      tell.current(now)
    }

    function draw(now = false) {
      paint.draw()
      back(heap.pieces.filter((p) => p.outline && p.state === 'returning'))
      fly(now)
    }
    function loop(now: number) {
      // After a break, or in a slow moment, it goes on from here. It does not hurry.
      late = Math.min(50, late + now - before)
      before = now
      box = node.getBoundingClientRect()
      for (; late >= 1000 / 60; late -= 1000 / 60) heap.step()
      draw(true)
      if (--quiet < 0 || heap.resting) level()
      frame = heap.resting ? 0 : requestAnimationFrame(loop)
    }
    function wake() {
      // Not every browser tells when the window got a screen with other pixels.
      if (ratio !== devicePixelRatio) return fit()
      box = node.getBoundingClientRect()
      if (calm()) {
        heap.settle()
        draw()
        return level()
      }
      draw()
      level()
      // It runs already. Drawn all the same: a canvas with a new size is empty until then.
      if (frame) return
      late = 0
      before = performance.now()
      frame = requestAnimationFrame(loop)
    }

    let ratio = 0
    let sized = ''
    function fit() {
      ratio = devicePixelRatio
      box = node.getBoundingClientRect()
      const sharp = Math.min(2, devicePixelRatio)
      const [width, height] = [Math.round(box.width * sharp), Math.round(box.height * sharp)]
      if (node.width !== width || node.height !== height) {
        node.width = width
        node.height = height
      }
      // The layout size, and not the one of `box`: a page that opens may be drawn smaller for a moment.
      const now = [node.clientWidth, node.clientHeight, form === 'box' && boxZoom(innerWidth), room.current.high, room.current.full].join()
      if (now !== sized) {
        sized = now
        heap.resize(node.clientWidth, node.clientHeight, { zoom: boxZoom(innerWidth), ...room.current })
      }
      wake()
    }
    // A window that moves to another screen can get other pixels and keep its size.
    let screen: MediaQueryList | undefined
    function moved() {
      screen?.removeEventListener('change', moved)
      screen = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
      screen.addEventListener('change', moved)
      fit()
    }
    moved()
    const watch = new ResizeObserver(fit)
    watch.observe(node)

    const touch = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !heap.pieces.some((p) => p.state === 'loose') || calm()) return
      heap.touch(e.clientX - box.left, e.clientY - box.bottom)
      if (!heap.resting && !frame) wake()
    }
    addEventListener('pointermove', touch)

    const inside = <T extends { x: number; y: number }>(at: T): T => ({ ...at, x: at.x - box.left, y: at.y - box.bottom })
    let shown: Set<string> | null = null
    let waited = false
    const self: HeapRef & { show: (songs: Disc[]) => void; fit: () => void } = {
      fit,
      drop({ art, colour, ...drop }) {
        box = node.getBoundingClientRect()
        arts.set(drop.id, { id: drop.id, art, colour })
        if (!heap.piles) return false
        const record = { ...inside(drop), home: drop.home && inside(drop.home) }
        if (calm()) {
          heap.lay([record])
          land.current?.(drop.id)
        } else heap.drop(record)
        wake()
        return true
      },
      recall(id, to, out) {
        box = node.getBoundingClientRect()
        const here = heap.recall(id, to && inside(to), out)
        if (here) wake()
        return here
      },
      show(list) {
        clearTimeout(timer)
        if (!shown && !waited && list.length > LATER) {
          // The page first, then the heap.
          waited = true
          timer = window.setTimeout(() => self.show(list), 30)
          return
        }
        const ids = new Set(list.map((s) => s.id))
        for (const { id, artworkUrl, colour } of list) {
          const known = arts.get(id)
          if (!known) arts.set(id, { id, art: artworkUrl, colour, small: true })
          else if ((artworkUrl && artworkUrl !== known.art) || (colour && colour !== known.colour)) {
            // The cover was found after the record was thrown.
            arts.set(id, { ...known, art: artworkUrl ?? known.art, colour: colour ?? known.colour })
            paint.renew(id)
          }
        }
        // None of many records is left: another round, and not an Undo. Nothing comes back.
        if (shown && shown.size > 1 && ![...shown].some((id) => ids.has(id))) {
          heap.clear()
          shown = null
        }
        const fresh = list.filter((s) => !heap.has(s.id))
        // A tab in the background gets no frames, and a very fast deletion is ahead of its records. They do not all fly at once then.
        const many = document.hidden || heap.pieces.filter((p) => p.state === 'air').length + fresh.length > CROWD
        if (!shown || !heap.piles || many || calm()) heap.lay(fresh.map(({ id }) => ({ id })))
        else {
          const start = from?.current?.getBoundingClientRect()
          fresh.forEach(({ id }, n) => {
            const wait = n * 7
            if (start) heap.drop({ id, ...inside({ x: start.x + start.width / 2, y: start.y + start.height / 2 }), size: start.width, wait })
            else heap.drop({ id, x: innerWidth - box.left + heap.size, y: -box.height * 0.8, size: heap.size, thrown: { x: -2700, y: 0 }, wait })
          })
        }
        // Only what this list showed before. A record that was just thrown can be here before the list knows it.
        for (const id of shown ?? []) if (!ids.has(id) && heap.has(id)) heap.recall(id, undefined, true)
        shown = ids
        wake()
      },
    }
    handle.current = self
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      watch.disconnect()
      screen?.removeEventListener('change', moved)
      removeEventListener('pointermove', touch)
      paint.stop()
    }
  }, [])

  // The same list comes again with every answer of the server. A cover can come later than its song.
  const key = songs?.map((s) => [s.id, s.artworkUrl, s.colour]).join()
  useLayoutEffect(() => {
    if (songs) handle.current!.show(songs)
  }, [key])

  useLayoutEffect(() => handle.current!.fit(), [high, full])

  useImperativeHandle(ref, () => ({ drop: (r) => handle.current!.drop(r), recall: (...r) => handle.current!.recall(...r) }), [])

  return (
    <>
      <canvas ref={canvas} className={cls('pointer-events-none size-full', className)} aria-hidden />
      {/* Over the whole page, because a record flies from one panel to another and a panel cuts what leaves it. */}
      {createPortal(
        <div className="pointer-events-none fixed inset-0 z-5 overflow-hidden" aria-hidden>
          <canvas ref={over} width={0} height={0} className="absolute inset-0 size-full" />
          {flights.map((f) => (
            <div
              key={f.key}
              ref={(node) => {
                f.node = node
                if (node) seat.current(f)
              }}
              className="absolute top-0 left-0 rounded-full shadow-record will-change-transform"
              style={{ width: f.size, height: f.size }}
            >
              <Vinyl {...f.art} turn={f.turn} />
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
