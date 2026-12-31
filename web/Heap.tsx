import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref, type RefObject } from 'react'
import { Heap as Physics, IN_BOX, type Drop, type Piece } from './physics.ts'
import { grooves, LABEL, shine } from './pictures.ts'
import { calm, Ledge } from './ui.tsx'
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

/** The label of a song: its artwork, or its colour. `late` is called when the artwork arrives after the label was used. */
function label(id: string, art: string | null | undefined, late: () => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PICTURE
  const c = canvas.getContext('2d')!
  c.arc(PICTURE / 2, PICTURE / 2, PICTURE / 2, 0, Math.PI * 2)
  c.clip()
  c.fillStyle = `oklch(0.72 0.11 ${hue(id)})`
  c.fillRect(0, 0, PICTURE, PICTURE)
  if (art) {
    const image = new Image()
    image.src = art
    // The record on the page showed it a moment ago, so it is usually there at once.
    if (image.complete && image.naturalWidth) c.drawImage(image, 0, 0, PICTURE, PICTURE)
    else {
      image.onload = () => {
        c.drawImage(image, 0, 0, PICTURE, PICTURE)
        late()
      }
    }
  }
  return canvas
}

const ROUND = new Path2D()
ROUND.arc(0, 0, 0.5, 0, Math.PI * 2)
/** Not kept: every record breaks in its own way, and a piece is cut out only once. */
function shapeOf(outline: NonNullable<Piece['outline']>) {
  const shape = new Path2D()
  for (const { x, y } of outline) shape.lineTo(x, y)
  shape.closePath()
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

    // The pieces that lie still are painted once, on a canvas of their own. Only the moving ones are painted for every frame.
    const still = document.createElement('canvas')
    const lying = still.getContext('2d')!
    let painted = new Set<Piece>()
    let stale = false

    function draw() {
      const sharp = node.width / box.width
      const asleep = new Set(heap.pieces.filter((p) => p.state === 'lying' && p.body.isSleeping))
      // One of them moved or left, the window changed, or a cover arrived late: paint them all again.
      const resized = still.width !== node.width || still.height !== node.height
      if (stale || resized || [...painted].some((p) => !asleep.has(p))) {
        // A new size also empties a canvas. Without one, only wipe it: making a canvas as big as the window is slow.
        if (resized) {
          still.width = node.width
          still.height = node.height
        } else {
          lying.setTransform(1, 0, 0, 1, 0, 0)
          lying.clearRect(0, 0, still.width, still.height)
        }
        painted = new Set()
        stale = false
      }
      for (const p of asleep) if (!painted.has(p)) paint(lying, p, sharp)
      painted = asleep
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, node.width, node.height)
      if (still.width) c.drawImage(still, 0, 0)
      for (const p of heap.pieces) if (!painted.has(p)) paint(c, p, sharp)
    }
    /** A record or a piece, upright and with its middle at 0. Without the light for a turned one, which is added later. */
    function shade(c: CanvasRenderingContext2D, { outline, drop }: Piece, s: number, lit: boolean, turn = 0) {
      const shape = outline ? shapeOf(outline) : ROUND
      // Its shadow, and its side: a record is about 2 mm thick. They stay below a record that spins.
      c.rotate(-turn)
      c.translate(0, 0.03)
      c.fillStyle = '#0006'
      c.fill(shape)
      c.translate(0, -0.018)
      c.fillStyle = '#3a3a3f'
      c.fill(shape)
      c.translate(0, -0.012)
      c.rotate(turn)
      c.save()
      c.clip(shape)
      c.drawImage(grooves, -0.5, -0.5, 1, 1)
      c.drawImage(pictures.get(drop.id)!, -LABEL, -LABEL, LABEL * 2, LABEL * 2)
      if (lit) c.drawImage(shine, -0.5, -0.5, 1, 1)
      c.restore()
      // The broken edge catches the light. A whole record has no cracks: it breaks when it hits something.
      if (!outline) return
      c.lineWidth = 0.7 / s
      c.strokeStyle = '#ffffff40'
      c.stroke(shape)
    }

    // Cutting a piece out of the record is slow, and a heap has hundreds of pieces. So every piece is cut out once, into a small picture of its own.
    type Cut = { picture: HTMLCanvasElement; x: number; y: number; width: number; height: number }
    const cuts = new WeakMap<Piece, Cut>()
    function cutOut(piece: Piece, sharp: number) {
      let cut = cuts.get(piece)
      if (cut) return cut
      const xs = piece.outline!.map((p) => p.x)
      const ys = piece.outline!.map((p) => p.y)
      // Room for the side and the shadow.
      const [x, y] = [Math.min(...xs) - 0.02, Math.min(...ys) - 0.02]
      const [width, height] = [Math.max(...xs) - x + 0.02, Math.max(...ys) - y + 0.05]
      const scale = heap.size * sharp
      const picture = document.createElement('canvas')
      picture.width = Math.ceil(width * scale)
      picture.height = Math.ceil(height * scale)
      const c = picture.getContext('2d')!
      c.scale(scale, scale)
      c.translate(-x, -y)
      shade(c, piece, heap.size, true)
      cut = { picture, x, y, width: picture.width / scale, height: picture.height / scale }
      cuts.set(piece, cut)
      return cut
    }

    function paint(c: CanvasRenderingContext2D, piece: Piece, sharp: number) {
      const { body, outline, middle, size: s } = piece
      c.setTransform(sharp, 0, 0, sharp, body.position.x * sharp, body.position.y * sharp)
      c.rotate(body.angle)
      c.scale(s, s)
      c.translate(-middle.x, -middle.y)
      if (outline) {
        const { picture, x, y, width, height } = cutOut(piece, sharp)
        return c.drawImage(picture, x, y, width, height)
      }
      // The whole record: the lamp does not turn with it, so the light runs over it.
      shade(c, piece, s, false, body.angle)
      c.save()
      c.clip(ROUND)
      c.rotate(-body.angle)
      c.drawImage(shine, -0.5, -0.5, 1, 1)
      c.restore()
    }

    function loop(now: number) {
      // After a break, or in a slow moment, it goes on from here. It does not hurry.
      late = Math.min(100, late + now - before)
      before = now
      for (; late >= 1000 / 60; late -= 1000 / 60) heap.step()
      draw()
      frame = heap.resting ? 0 : requestAnimationFrame(loop)
    }
    function wake() {
      if (calm()) {
        heap.settle()
        // A piece that lay still can lie somewhere else now, and it sleeps again.
        stale = true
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
        // The labels of the records that are gone. Here, and not when the heap rests: in a long deletion it never does.
        const used = new Set(heap.pieces.map((p) => p.drop.id))
        for (const id of pictures.keys()) if (!used.has(id)) pictures.delete(id)
        pictures.set(
          drop.id,
          label(drop.id, art, () => {
            // Only this record is painted again. Doing that for the whole heap at every throw would be slow.
            for (const piece of heap.pieces) if (piece.drop.id === drop.id) cuts.delete(piece)
            stale = true
            if (!frame) draw()
          }),
        )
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

/** The deleted records. New ones fall from the `ring`, or from above, and break when they land. The first `seen` lie there already. */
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
      // Out of the ring it leaves whole, as big as it was there, and is thrown to its place on the pile.
      if (circle && !lies) heap.current!.drop({ id, art, x: circle.x + circle.width / 2, y: circle.y + circle.height / 2, size: circle.width * 0.89, turn: 0, thrown: { x: 0, y: 0 }, wait: late })
      else heap.current!.drop({ id, art, x, y: Math.max(0, place.bottom - innerHeight) - size, size, turn: Math.random() * 360, wait: lies ? n * 3 : late })
      if (first + n === seen - 1) heap.current!.settle()
    })
  }, [songs.length])

  return (
    <div ref={box} className="relative mx-auto mb-7 w-full max-w-[26rem]" style={{ height }}>
      {/* Higher than its place, so the records are seen on their way down. */}
      <Heap ref={heap} size={size} className="absolute bottom-0 left-0 z-1 h-dvh w-full" />
      <Ledge className="absolute -inset-x-6 top-full rounded-full" />
    </div>
  )
}
