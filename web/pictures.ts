/** Pixels of the drawn pictures. */
const SIZE = 1024
const MIDDLE = SIZE / 2
/** The parts of a record, as a share of its size: label, end of the grooves, start of the grooves, edge. */
export const LABEL = 0.25
const GROOVES = [0.285, 0.482] as const
/** The quiet lines between the songs of one side. */
const GAPS = [0.322, 0.361, 0.398, 0.443]

function sheet(paint: (c: CanvasRenderingContext2D, circle: (r: number) => void) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  paint(c, (r) => {
    c.beginPath()
    c.arc(MIDDLE, MIDDLE, r * SIZE, 0, Math.PI * 2)
  })
  return canvas
}

/** Looks random, but every start of the app draws the same record. */
function noise(seed: number) {
  const x = Math.sin(seed * 127.1) * 43758.5453
  return x - Math.floor(x)
}

/** The black disc. It turns. */
export const grooves = sheet((c, circle) => {
  circle(0.5)
  c.fillStyle = '#0b0b0c'
  c.fill()
  c.lineWidth = 1.1
  for (let r: number = GROOVES[0]; r < GROOVES[1]; r += 1 / SIZE) {
    // Loud and quiet parts of the music are a little brighter and darker.
    const loud = 0.5 + 0.3 * Math.sin(r * 210) + 0.2 * Math.sin(r * 90 + 2)
    circle(r)
    c.strokeStyle = `rgb(255 255 255 / ${(0.015 + 0.075 * noise(r * SIZE) * loud).toFixed(3)})`
    c.stroke()
  }
  for (const r of GAPS) {
    circle(r)
    c.lineWidth = 3.5
    c.strokeStyle = '#060607'
    c.stroke()
  }
  // The smooth part around the label, with the groove that ends the side.
  circle(LABEL + 0.018)
  c.lineWidth = 1.2
  c.strokeStyle = '#ffffff1f'
  c.stroke()
})

/** The light on the grooves. It stays where it is while the record turns below it. */
export const shine = sheet((c, circle) => {
  const light = c.createConicGradient(0, MIDDLE, MIDDLE)
  const lamp = (angle: number, at: number, sharp: number) => Math.abs(Math.cos(((angle - at) * Math.PI) / 180)) ** sharp
  for (let a = 0; a <= 360; a += 3) {
    const cool = 0.42 * lamp(a, 52, 46) + 0.16 * lamp(a, 60, 9)
    const warm = 0.16 * lamp(a, 128, 60) + 0.05 * lamp(a, 120, 8)
    const all = cool + warm
    light.addColorStop(a / 360, `rgb(${Math.round(225 + (30 * warm) / all)} 236 ${Math.round(255 - (45 * warm) / all)} / ${all.toFixed(3)})`)
  }
  circle(0.494)
  c.fillStyle = light
  c.fill()
  // Each groove throws the light back a little differently, so the beam is made of fine threads.
  c.globalCompositeOperation = 'destination-out'
  c.lineWidth = 1.1
  for (let r: number = LABEL; r < 0.494; r += 1 / SIZE) {
    const smooth = r < GROOVES[0] || r > GROOVES[1]
    circle(r)
    c.strokeStyle = `rgb(0 0 0 / ${smooth ? 0.72 : (0.62 * noise(r * SIZE + 7)).toFixed(3)})`
    c.stroke()
  }
  for (const r of GAPS) {
    circle(r)
    c.lineWidth = 3
    c.strokeStyle = '#000000b3'
    c.stroke()
  }
  // Paper does not shine like that.
  circle(LABEL)
  c.fillStyle = '#000'
  c.fill()
  c.globalCompositeOperation = 'source-over'

  // The label is pressed into the disc: light from above, a soft shadow at its edge.
  const paper = c.createLinearGradient(MIDDLE - 180, MIDDLE - 230, MIDDLE + 180, MIDDLE + 230)
  paper.addColorStop(0, '#ffffff2e')
  paper.addColorStop(0.45, '#ffffff00')
  paper.addColorStop(1, '#0000004d')
  circle(LABEL)
  c.fillStyle = paper
  c.fill()
  const pressed = c.createRadialGradient(MIDDLE, MIDDLE, SIZE * (LABEL - 0.02), MIDDLE, MIDDLE, SIZE * LABEL)
  pressed.addColorStop(0, '#0000')
  pressed.addColorStop(1, '#0009')
  c.fillStyle = pressed
  c.fill()

  // The rounded edges, bright on the side of the lamp: the rim, the ring in the paper and the hole.
  const rim = (r: number, width: number, bright: string, dark: string) => {
    const edge = c.createLinearGradient(MIDDLE - r * SIZE * 0.7, MIDDLE - r * SIZE * 0.8, MIDDLE + r * SIZE * 0.7, MIDDLE + r * SIZE * 0.8)
    edge.addColorStop(0, bright)
    edge.addColorStop(0.5, '#ffffff12')
    edge.addColorStop(1, dark)
    circle(r)
    c.lineWidth = width
    c.strokeStyle = edge
    c.stroke()
  }
  rim(0.4965, 5, '#ffffff8c', '#ffffff2b')
  rim(0.486, 2, '#0000008c', '#ffffff24')
  rim(0.118, 2, '#00000052', '#ffffff40')
  circle(0.013)
  c.fillStyle = '#050505'
  c.fill()
  rim(0.0145, 3, '#00000099', '#ffffff80')
})

/**
 * A small record for a heap, `size` pixels wide, lying below the same two lamps. Its grooves are wide enough to be seen at this size.
 * `label` paints the cover: it fills a square of 1 x 1 with its middle at 0.
 */
export function mini(size: number, label: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  // All numbers here are for a record of 96 pixels.
  c.scale(size / 96, size / 96)
  c.translate(48, 48)
  const circle = (r: number) => {
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
  }
  const ring = (r: number, width: number, colour: string | CanvasGradient) => {
    circle(r)
    c.lineWidth = width
    c.strokeStyle = colour
    c.stroke()
  }
  circle(48)
  c.fillStyle = '#101011'
  c.fill()
  const light = c.createConicGradient(0, 0, 0)
  const lamp = (angle: number, at: number, sharp: number) => Math.abs(Math.cos(((angle - at) * Math.PI) / 180)) ** sharp
  for (let a = 0; a <= 360; a += 3) {
    const cool = 0.62 * lamp(a, 52, 30) + 0.2 * lamp(a, 60, 7)
    const warm = 0.3 * lamp(a, 128, 40) + 0.08 * lamp(a, 120, 7)
    const all = cool + warm
    light.addColorStop(a / 360, `rgb(${Math.round(225 + (30 * warm) / all)} 236 ${Math.round(255 - (45 * warm) / all)} / ${Math.min(0.8, all).toFixed(3)})`)
  }
  circle(47.5)
  c.fillStyle = light
  c.fill()
  // A dark line and a thin bright one, in turn.
  for (let r = 27.2, n = 0; r < 46.4; r += 1.5, n++) {
    ring(r, 0.75, `rgb(6 6 7 / ${(0.55 + 0.35 * noise(n + 3)).toFixed(3)})`)
    ring(r + 0.75, 0.35, `rgb(255 255 255 / ${(0.07 + 0.13 * noise(n + 40)).toFixed(3)})`)
  }
  for (const r of [32.6, 38.6]) ring(r, 1.1, '#060607')
  ring(25.6, 3.2, '#08080980')
  // The label: a little darker than on the whole record, in the same light.
  c.save()
  circle(24)
  c.clip()
  c.save()
  c.scale(48, 48)
  label(c)
  c.restore()
  c.fillStyle = '#0c0a0e42'
  c.fillRect(-24, -24, 48, 48)
  const paper = c.createLinearGradient(-17, -22, 17, 22)
  paper.addColorStop(0, '#ffffff42')
  paper.addColorStop(0.45, '#ffffff00')
  paper.addColorStop(1, '#0000006b')
  c.fillStyle = paper
  c.fillRect(-24, -24, 48, 48)
  c.restore()
  circle(1.3)
  c.fillStyle = '#050505'
  c.fill()
  // The round rim, bright on the side of the lamp.
  ring(47.15, 1.7, '#0a0a0b')
  const edge = c.createLinearGradient(-34, -38, 34, 38)
  edge.addColorStop(0, '#ffffffbf')
  edge.addColorStop(0.5, '#ffffff33')
  edge.addColorStop(1, '#ffffff57')
  ring(47.55, 0.6, edge)
  return canvas
}

/** The style sheet uses the same pictures. Until they are there, a record is plain black. */
for (const [name, picture] of Object.entries({ grooves, shine })) {
  picture.toBlob((blob) => blob && document.documentElement.style.setProperty(`--${name}`, `url(${URL.createObjectURL(blob)})`))
}
