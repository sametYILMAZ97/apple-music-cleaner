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

/** Walnut, with its grain along the board. */
const wood = (() => {
  const [width, height] = [768, 384]
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')!
  const image = c.createImageData(width, height)
  const at = (x: number, y: number) => noise(x * 1.7 + y * 57.3 + 3)
  /** Soft noise: between four random corners. */
  const soft = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const ease = (t: number) => t * t * (3 - 2 * t)
    const [u, v] = [ease(x - i), ease(y - j)]
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // The rings of the tree, cut lengthwise and a little wavy. Then the long pores, and a few dark streaks.
      const wave = soft(x * 0.004, y * 0.012) * 9 + soft(x * 0.015, y * 0.05) * 1.5
      const ring = Math.sin(y * 0.11 + wave * 2.2)
      const pores = soft(x * 0.012, y * 1.4)
      const streak = Math.max(0, soft(x * 0.005, y * 0.33 + 9) - 0.68) * 2.2
      // Short, sharp lines, or the board looks out of focus.
      const fine = at(Math.floor(x / 9 + at(0, y) * 9), y) - 0.5
      const v = Math.min(1, Math.max(0, 0.5 + ring * 0.2 + (pores - 0.5) * 0.3 + fine * 0.16 - streak))
      image.data.set([58 + 112 * v, 34 + 78 * v, 20 + 46 * v, 255], (y * width + x) * 4)
    }
  }
  c.putImageData(image, 0, 0)
  return canvas
})()

/** The style sheet uses the same pictures. Until they are there, a record is plain black. */
for (const [name, picture] of Object.entries({ grooves, shine, wood })) {
  picture.toBlob((blob) => blob && document.documentElement.style.setProperty(`--${name}`, `url(${URL.createObjectURL(blob)})`))
}
