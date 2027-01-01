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
 * A small record that breaks in a heap, `size` pixels wide, lying below the same two lamps. `sharp`: how many pixels of the screen one pixel has.
 * Its grooves are few and wide, or a piece of 7 pixels would be a plain black dot.
 * `label` paints the cover: it fills a square of 1 x 1 with its middle at 0.
 */
export function mini(size: number, sharp: number, label: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(size * sharp)
  const c = canvas.getContext('2d')!
  c.scale(canvas.width / size, canvas.width / size)
  c.translate(size / 2, size / 2)
  const r = size / 2
  // A little smaller than on a whole record: about one piece in six shows it, and the heap stays black.
  const paper = r * 0.42
  const circle = (r: number) => {
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
  }
  const ring = (r: number, width: number, colour: string) => {
    circle(r)
    c.lineWidth = width
    c.strokeStyle = colour
    c.stroke()
  }
  circle(r)
  c.fillStyle = '#121214'
  c.fill()
  const light = c.createConicGradient(0, 0, 0)
  const lamp = (angle: number, at: number, sharp: number) => Math.abs(Math.cos(((angle - at) * Math.PI) / 180)) ** sharp
  for (let a = 0; a <= 360; a += 3) {
    const cool = 0.34 * lamp(a, 52, 16) + 0.09 * lamp(a, 60, 4)
    const warm = 0.16 * lamp(a, 128, 20) + 0.04 * lamp(a, 120, 4)
    const all = cool + warm
    light.addColorStop(a / 360, `rgb(${Math.round(225 + (30 * warm) / all)} 236 ${Math.round(255 - (45 * warm) / all)} / ${Math.min(0.72, all).toFixed(3)})`)
  }
  circle(r - 0.5)
  c.fillStyle = light
  c.fill()
  // A dark line and a thin bright one, in turn. The distance stays the same on a larger record, so its pieces look the same.
  for (let at = paper + 2.4, n = 0; at < r * 0.955; at += 2.4, n++) {
    ring(at, 1, 'rgb(4 4 5 / 0.75)')
    ring(at + 0.9, 0.5, `rgb(255 255 255 / ${(0.1 + 0.1 * noise(n + 40)).toFixed(3)})`)
  }
  // The label: a little darker than on the whole record.
  c.save()
  circle(paper)
  c.clip()
  c.scale(paper * 2, paper * 2)
  label(c)
  c.fillStyle = 'rgb(12 10 14 / 0.14)'
  c.fillRect(-0.5, -0.5, 1, 1)
  c.restore()
  ring(r - 0.4, 0.7, 'rgb(255 255 255 / 0.36)')
  return canvas
}

/** The style sheet uses the same pictures. Until they are there, a record is plain black. */
for (const [name, picture] of Object.entries({ grooves, shine })) {
  picture.toBlob((blob) => blob && document.documentElement.style.setProperty(`--${name}`, `url(${URL.createObjectURL(blob)})`))
}
