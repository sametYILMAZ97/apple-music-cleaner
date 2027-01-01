import type { Heap, Piece } from './physics.ts'
import { grooves, LABEL, mini, shine } from './pictures.ts'
import { plain, smallArt } from './Vinyl.tsx'

/** The label of a record. `small`: the small cover is enough, the record was never big on this page. */
export type Art = { id: string; art?: string | null; colour?: string | null; small?: boolean }

/** A small record, and its cover when it has one. */
type Picture = { canvas: HTMLCanvasElement; image: HTMLImageElement | null }

/** In parts of the record size, with the middle of the piece at 0. */
type Cut = { shape: Path2D; edges: { from: [number, number]; to: [number, number]; nx: number; ny: number; length: number }[] }
const cuts = new WeakMap<Piece, Cut>()
/** The outline of a piece, and its broken sides. The round rim is not one of them. */
function cutOf(piece: Piece) {
  const known = cuts.get(piece)
  if (known) return known
  const shape = new Path2D()
  const points = piece.outline!.map(({ x, y }) => ({ x: x - piece.middle.x, y: y - piece.middle.y, rim: Math.hypot(x, y) > 0.495 }))
  for (const { x, y } of points) shape.lineTo(x, y)
  shape.closePath()
  const area = points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length].y - points[(i + 1) % points.length].x * p.y, 0)
  const edges = points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!length || (a.rim && b.rim)) return []
    const way = Math.sign(area) / length
    return [{ from: [a.x, a.y] as [number, number], to: [b.x, b.y] as [number, number], nx: (b.y - a.y) * way, ny: (a.x - b.x) * way, length }]
  })
  const cut = { shape, edges }
  cuts.set(piece, cut)
  return cut
}

/** Where the lamp is: up and to the left. */
const LAMP = { x: -0.55, y: -0.83 }
/** The broken side that looks most to the lamp catches its light. */
function glint(c: CanvasRenderingContext2D, piece: Piece, angle: number) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const lamp = { x: LAMP.x * cos + LAMP.y * sin, y: LAMP.y * cos - LAMP.x * sin }
  let [best, lit] = [0.45, null as Cut['edges'][number] | null]
  for (const edge of cutOf(piece).edges) {
    const facing = edge.nx * lamp.x + edge.ny * lamp.y
    if (facing > best && edge.length * piece.size > 2.5) [best, lit] = [facing, edge]
  }
  if (!lit) return
  c.beginPath()
  c.moveTo(...lit.from)
  c.lineTo(...lit.to)
  c.lineWidth = 0.8 / piece.size
  c.lineCap = 'round'
  c.strokeStyle = '#ffffff9e'
  c.stroke()
}

/** One piece on its way back, cut out of the picture of the whole record. The place is already set. */
export function paintPiece(c: CanvasRenderingContext2D, piece: Piece, picture: CanvasImageSource) {
  c.rotate(piece.angle)
  c.scale(piece.size, piece.size)
  c.save()
  c.clip(cutOf(piece).shape)
  c.drawImage(picture, -0.5 - piece.middle.x, -0.5 - piece.middle.y, 1, 1)
  c.restore()
  // It is big here, so its whole broken edge catches a little light. Not any more when it is almost home: a whole record shows no crack.
  const open = Math.min(1, Math.max(0, piece.wait - 4) / 8)
  if (!open) return
  c.lineWidth = 0.7 / piece.size
  c.strokeStyle = `rgb(255 255 255 / ${0.25 * open})`
  c.stroke(cutOf(piece).shape)
}

/**
 * Paints a heap. Still pieces are painted once, into a picture of their own, and only the loose ones are painted for every frame.
 * `late` is called when a cover arrived after its record was painted.
 */
export function painter(node: HTMLCanvasElement, heap: Heap, artOf: (id: string) => Art, late: () => void) {
  const c = node.getContext('2d')!
  // As wide as the zone. Its lower edge is the floor, so it stays right when the zone gets higher or lower.
  const still = document.createElement('canvas')
  const lying = still.getContext('2d')!
  let painted = new WeakSet<Piece>()
  let [changes, sunk, size, sharp] = [-1, 0, 0, 1]
  const pictures = new Map<string, Picture>()
  const wholes = new Map<string, HTMLCanvasElement>()
  let small = new WeakMap<Piece, { canvas: HTMLCanvasElement; x: number; y: number }>()
  let timer = 0

  function label(id: string, image: HTMLImageElement | null) {
    return (c: CanvasRenderingContext2D) => {
      c.fillStyle = plain(artOf(id))
      c.fillRect(-0.5, -0.5, 1, 1)
      if (image?.complete && image.naturalWidth) c.drawImage(image, -0.5, -0.5, 1, 1)
    }
  }
  /** The pieces of this record are cut out of its new picture. */
  function forget(id: string) {
    wholes.delete(id)
    for (const p of heap.pieces) if (p.drop.id === id) small.delete(p)
  }
  // A little bigger than it is seen, because the pieces are turned.
  const make = (id: string, image: HTMLImageElement | null): Picture => ({ canvas: mini(Math.round(heap.size * sharp * 1.5), label(id, image)), image })
  function pictureOf(id: string) {
    const known = pictures.get(id)
    if (known) return known
    const { art, small: little } = artOf(id)
    const image = art ? new Image() : null
    if (image) image.src = little ? smallArt(art!) : art!
    // The record on the page showed the cover a moment ago, so it is usually there at once.
    const picture = make(id, image)
    pictures.set(id, picture)
    if (!image || image.complete) return picture
    const arrived = () => {
      // The record may have another cover by now.
      if (pictures.get(id)?.image !== image) return
      pictures.set(id, make(id, image))
      forget(id)
      // Many covers arrive one after the other when a page opens. They are painted together.
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        changes = -1
        late()
      }, 60)
    }
    image.onload = arrived
    return picture
  }

  /** The black of a piece with its soft shadow, and on it its part of the record. */
  function shade(c: CanvasRenderingContext2D, piece: Piece) {
    const { shape } = cutOf(piece)
    c.shadowColor = '#00000080'
    c.shadowBlur = 2.2 * sharp
    c.shadowOffsetY = 1.1 * sharp
    c.fillStyle = '#0d0d0e'
    c.fill(shape)
    c.shadowColor = '#0000'
    c.save()
    c.clip(shape)
    c.drawImage(pictureOf(piece.drop.id).canvas, -0.5 - piece.middle.x, -0.5 - piece.middle.y, 1, 1)
    c.restore()
  }

  /** A moving piece. It is cut out once, into a small picture of its own, or a shadow for each of them would be slow. */
  function loose(piece: Piece, y: number) {
    let cut = small.get(piece)
    if (!cut) {
      const xs = piece.outline!.map((p) => p.x - piece.middle.x)
      const ys = piece.outline!.map((p) => p.y - piece.middle.y)
      const room = 5 / piece.size
      const [x, top] = [Math.min(...xs) - room, Math.min(...ys) - room]
      const canvas = document.createElement('canvas')
      const scale = piece.size * sharp
      canvas.width = Math.ceil((Math.max(...xs) + room - x) * scale)
      canvas.height = Math.ceil((Math.max(...ys) + room - top) * scale)
      const c = canvas.getContext('2d')!
      c.setTransform(scale, 0, 0, scale, -x * scale, -top * scale)
      shade(c, piece)
      cut = { canvas, x, y: top }
      small.set(piece, cut)
    }
    put(c, piece, y)
    const scale = piece.size * sharp
    c.drawImage(cut.canvas, cut.x, cut.y, cut.canvas.width / scale, cut.canvas.height / scale)
    glint(c, piece, piece.angle)
  }
  function put(c: CanvasRenderingContext2D, piece: Piece, y: number) {
    c.setTransform(sharp, 0, 0, sharp, piece.x * sharp, y * sharp)
    c.rotate(piece.angle)
    c.scale(piece.size, piece.size)
  }

  /** Deep in the heap it is dark between the pieces. Not near its upper line: there the red shows through. */
  function dark(height: number) {
    const { ground } = heap
    const edge = (ground.length - 1 - node.width / sharp) / 2
    c.setTransform(sharp, 0, 0, sharp, 0, height * sharp)
    c.beginPath()
    c.moveTo(-edge, 1)
    for (let x = 0; x < ground.length; x += 2) {
      let low = -Infinity
      for (let k = -10; k <= 10; k += 2) low = Math.max(low, ground[Math.max(0, Math.min(ground.length - 1, x + k))])
      c.lineTo(x - edge, Math.min(1, low + 8))
    }
    c.lineTo(ground.length - 1 - edge, 1)
    c.fillStyle = '#0c0c0d'
    c.fill()
  }

  function draw() {
    if (!node.width || !heap.piles) return
    const pixels = Math.min(2, devicePixelRatio)
    const height = node.height / pixels
    if (size !== heap.size || sharp !== pixels) {
      // Another width of the window, or a screen with other pixels: the records have another size now.
      size = heap.size
      sharp = pixels
      pictures.clear()
      small = new WeakMap()
      changes = -1
    }
    if (still.width !== node.width || still.height < node.height) {
      still.width = node.width
      still.height = node.height
      changes = -1
    }
    const down = (heap.sunk - sunk) * sharp
    sunk = heap.sunk
    if (changes !== heap.changes || !Number.isInteger(down)) {
      lying.setTransform(1, 0, 0, 1, 0, 0)
      lying.clearRect(0, 0, still.width, still.height)
      painted = new WeakSet()
      changes = heap.changes
      const used = new Set(heap.pieces.map((p) => p.drop.id))
      for (const id of pictures.keys()) if (!used.has(id)) pictures.delete(id)
    } else if (down) {
      // The whole heap sank. So does its picture.
      lying.setTransform(1, 0, 0, 1, 0, 0)
      lying.globalCompositeOperation = 'copy'
      lying.drawImage(still, 0, down)
      lying.globalCompositeOperation = 'source-over'
    }
    for (const p of heap.pieces) {
      if (p.state !== 'still' || p.fall || painted.has(p)) continue
      put(lying, p, p.y + still.height / sharp)
      shade(lying, p)
      glint(lying, p, p.angle)
      painted.add(p)
    }
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, node.width, node.height)
    dark(height + heap.rise)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.drawImage(still, 0, node.height - still.height + Math.round(heap.rise * sharp))
    for (const p of heap.pieces) {
      if (p.state === 'loose') loose(p, p.y + height)
      else if (p.state === 'still' && p.fall) loose(p, p.y - p.fall + height)
    }
  }

  return {
    draw,
    /** The song of this record has another cover or colour now. */
    renew(id: string) {
      pictures.delete(id)
      forget(id)
      changes = -1
    },
    /** The whole record as it lies under its light, for pieces that come back to it. */
    whole(id: string) {
      const known = wholes.get(id)
      if (known) return known
      wholes.clear()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1024
      const c = canvas.getContext('2d')!
      c.scale(1024, 1024)
      c.translate(0.5, 0.5)
      c.drawImage(grooves, -0.5, -0.5, 1, 1)
      c.save()
      c.beginPath()
      c.arc(0, 0, LABEL, 0, Math.PI * 2)
      c.clip()
      c.scale(LABEL * 2, LABEL * 2)
      label(id, pictureOf(id).image)(c)
      c.restore()
      c.drawImage(shine, -0.5, -0.5, 1, 1)
      wholes.set(id, canvas)
      return canvas
    },
    stop: () => clearTimeout(timer),
  }
}
