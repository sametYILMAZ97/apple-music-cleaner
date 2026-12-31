import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref, type RefObject } from 'react'
import { CRACKS, Heap as Physics, IN_BOX, type Drop, type Piece } from './physics.ts'
import { grooves, LABEL, shine } from './pictures.ts'
import { calm, Shelf } from './ui.tsx'
import { hue } from './Vinyl.tsx'

type Art = { art?: string | null }
export type HeapRef = {
  /** Places are in the window. */
  drop: (record: Drop & Art) => void
  /** The record becomes whole again and goes back. False when it is not here. */
  recall: (id: string) => boolean
  /** Everything falls at once, without showing it. */
  settle: () => void
}

/** Pixels of one label. The biggest one on a card is about this wide. */
const PICTURE = 400

/** The label of a song: its artwork, or its colour. */
function label(id: string, art: string | null | undefined, redraw: () => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PICTURE
  const c = canvas.getContext('2d')!
  c.arc(PICTURE / 2, PICTURE / 2, PICTURE / 2, 0, Math.PI * 2)
  c.clip()
  c.fillStyle = `oklch(0.72 0.11 ${hue(id)})`
  c.fillRect(0, 0, PICTURE, PICTURE)
  if (art) {
    const image = new Image()
    const show = () => {
      c.drawImage(image, 0, 0, PICTURE, PICTURE)
      redraw()
    }
    image.src = art
    // The card showed it a moment ago, so it is there at once. Otherwise the piece would flash in another colour.
    if (image.complete && image.naturalWidth) show()
    else image.onload = show
  }
  return canvas
}

const ROUND = new Path2D()
ROUND.arc(0, 0, 0.5, 0, Math.PI * 2)
const LINES = new Path2D(CRACKS.map((crack) => `M${crack.map(([x, y]) => `${x / 100 - 0.5} ${y / 100 - 0.5}`).join('L')}`).join(''))
const shapes = new Map<Piece['outline'], Path2D>()
function shapeOf(outline: NonNullable<Piece['outline']>) {
  let shape = shapes.get(outline)
  if (!shape) {
    shape = new Path2D()
    for (const { x, y } of outline) shape.lineTo(x, y)
    shape.closePath()
    shapes.set(outline, shape)
  }
  return shape
}

/** The falling records. A canvas, because a full heap has more than a hundred pieces. */
export function Heap({ ref, gap = 0, size, className }: { ref: Ref<HeapRef>; gap?: number; size?: number; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const handle = useRef<HeapRef>(null)

  useLayoutEffect(() => {
    const node = canvas.current!
    const c = node.getContext('2d')!
    const heap = new Physics(gap, size)
    const pictures = new Map<string, HTMLCanvasElement>()
    let frame = 0
    let before = 0
    let late = 0
    let box = node.getBoundingClientRect()

    function draw() {
      const sharp = node.width / box.width
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, node.width, node.height)
      for (const p of heap.pieces) paint(p, sharp)
    }
    function paint({ body, outline, middle, size: s, drop }: Piece, sharp: number) {
      const shape = outline ? shapeOf(outline) : ROUND
      const place = (down: number) => {
        c.setTransform(sharp, 0, 0, sharp, body.position.x * sharp, (body.position.y + down) * sharp)
        c.rotate(body.angle)
        c.scale(s, s)
        c.translate(-middle.x, -middle.y)
      }
      // Its shadow, and its side: a record is about 2 mm thick.
      place(4)
      c.fillStyle = '#0006'
      c.fill(shape)
      place(1.5)
      c.fillStyle = '#3a3a3f'
      c.fill(shape)
      place(0)
      c.save()
      c.clip(shape)
      c.drawImage(grooves, -0.5, -0.5, 1, 1)
      c.drawImage(pictures.get(drop.id)!, -LABEL, -LABEL, LABEL * 2, LABEL * 2)
      // The lamp does not turn with the piece, so the light runs over it.
      c.rotate(-body.angle)
      c.drawImage(shine, -0.5, -0.5, 1, 1)
      c.restore()
      c.lineWidth = (outline ? 0.7 : 1.4) / s
      c.strokeStyle = outline ? '#ffffff40' : '#000'
      c.stroke(outline ? shape : LINES)
    }

    function loop(now: number) {
      // After a break, or in a slow moment, it goes on from here. It does not hurry.
      late = Math.min(100, late + now - before)
      before = now
      for (; late >= 1000 / 60; late -= 1000 / 60) heap.step()
      draw()
      frame = heap.resting ? 0 : requestAnimationFrame(loop)
      if (heap.resting) {
        const used = new Set(heap.pieces.map((p) => p.drop.id))
        for (const id of pictures.keys()) if (!used.has(id)) pictures.delete(id)
      }
    }
    function wake() {
      if (calm()) {
        heap.settle()
        return draw()
      }
      if (frame) return
      before = performance.now()
      frame = requestAnimationFrame(loop)
    }

    const watch = new ResizeObserver(() => {
      box = node.getBoundingClientRect()
      const sharp = Math.min(2, devicePixelRatio)
      node.width = box.width * sharp
      node.height = box.height * sharp
      heap.resize(box.width, box.height)
      draw()
      wake()
    })
    box = node.getBoundingClientRect()
    heap.resize(box.width, box.height)
    watch.observe(node)

    const touch = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !heap.pieces.length || calm()) return
      const at = node.getBoundingClientRect()
      heap.touch(e.clientX - at.x, e.clientY - at.y)
      if (!heap.resting) wake()
    }
    addEventListener('pointermove', touch)

    handle.current = {
      drop({ art, ...drop }) {
        const at = node.getBoundingClientRect()
        const home = drop.home && { x: drop.home.x - at.x, y: drop.home.y - at.y }
        pictures.set(drop.id, label(drop.id, art, () => frame || draw()))
        heap.drop({ ...drop, x: drop.x - at.x, y: drop.y - at.y, home })
        wake()
      },
      recall(id) {
        const here = heap.recall(id)
        wake()
        return here
      },
      settle: () => heap.settle(),
    }
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
      removeEventListener('pointermove', touch)
    }
  }, [])

  useImperativeHandle(ref, () => handle.current!, [])

  return <canvas ref={canvas} className={`pointer-events-none ${className}`} aria-hidden />
}

const HEIGHT = 240

/** The deleted records. New ones break in the `ring`, or fall in from above and break when they land. The first `seen` lie there already. */
export function Pile({ songs, total, seen, ring }: { songs: { songId: string; artworkUrl: string | null }[]; total: number; seen: number; ring?: RefObject<HTMLElement | null> }) {
  const heap = useRef<HeapRef>(null)
  const dropped = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const most = Math.min(IN_BOX, total)
  const height = Math.min(HEIGHT, 90 + most * 15)
  // Few records are big, many are small, so the heap always fills its place.
  const size = Math.min(100, Math.sqrt((0.5 * Math.min(420, innerWidth - 40) * height) / most))

  useEffect(() => {
    const first = Math.max(dropped.current, songs.length - IN_BOX)
    dropped.current = songs.length
    const place = box.current!.getBoundingClientRect()
    const circle = ring?.current?.getBoundingClientRect()
    songs.slice(first).forEach(({ songId: id, artworkUrl: art }, n) => {
      const lies = first + n < seen
      const x = place.x + size / 2 + Math.random() * (place.width - size)
      const late = Math.max(0, first + n - Math.max(first, seen)) * 7
      if (circle && !lies) heap.current!.drop({ id, art, kind: 'broken', x: circle.x + circle.width / 2, y: circle.y + circle.height / 2, size: circle.width * 0.89, turn: 0, wait: 10 + late })
      else heap.current!.drop({ id, art, kind: 'breaks', x, y: Math.max(0, place.bottom - innerHeight) - size, size, turn: Math.random() * 360, wait: lies ? n * 3 : 10 + late })
      if (first + n === seen - 1) heap.current!.settle()
    })
  }, [songs.length])

  return (
    <div ref={box} className="relative mx-auto mb-7 w-full max-w-[26rem]" style={{ height }}>
      {/* Higher than its place, so the records are seen on their way down. */}
      <Heap ref={heap} size={size} className="absolute bottom-0 left-0 z-1 h-dvh w-full" />
      <Shelf className="absolute -inset-x-6 top-full rounded-b-md" />
    </div>
  )
}
