import { inflateSync } from 'node:zlib'

/** Count this up when the rule below changes. The stored colours are then worked out again, see db.ts. */
export const COLOUR_RULE = 2

/** Less chroma than this is grey. */
const GREY = 0.03
/** Darker than this is black for the eye. The noise of a picture gives such pixels a hue that nobody sees. */
const BLACK = 0.15
const BINS = 24

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)

/** sRGB bytes to OKLab. */
function toLab(r: number, g: number, b: number) {
  const [x, y, z] = [linear(r / 255), linear(g / 255), linear(b / 255)]
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z)
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z)
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z)
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s }
}

/** OKLab to a hex colour. */
function toHex(L: number, a: number, b: number) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return `#${rgb.map((c) => Math.round(gamma(Math.min(1, Math.max(0, c))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/**
 * The colour of a song from the pixels of its cover (r, g, b, one after the other): the main strong colour, as it is.
 * It may be pale, dark, red or blue. The page makes the strong field from it, and picks dark or light letters.
 * Null when the cover is grey.
 */
export function songColour(rgb: Uint8Array): string | null {
  const bins = Array.from({ length: BINS }, () => ({ n: 0, chroma: 0, weight: 0, L: 0, a: 0, b: 0 }))
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const { L, a, b } = toLab(rgb[i], rgb[i + 1], rgb[i + 2])
    const chroma = Math.hypot(a, b)
    if (chroma < GREY || L < BLACK) continue
    const hue = (Math.atan2(b, a) * 180) / Math.PI + 360
    const bin = bins[Math.floor(hue / (360 / BINS)) % BINS]
    // A strong pixel counts much more than a dull one. In a small copy the edges are mixed, and they would make the colour muddy.
    const weight = chroma ** 2
    bin.n++
    bin.chroma += chroma
    bin.weight += weight
    bin.L += L * weight
    bin.a += a * weight
    bin.b += b * weight
  }
  // A group is a bin with its two neighbours, so a colour on the edge of a bin is not split in two.
  const groups = bins.map((_, i) => {
    const three = [bins.at(i - 1)!, bins[i], bins[(i + 1) % BINS]]
    const sum = (key: 'n' | 'chroma' | 'weight' | 'L' | 'a' | 'b') => three.reduce((total, bin) => total + bin[key], 0)
    return { n: sum('n'), chroma: sum('chroma'), weight: sum('weight'), L: sum('L'), a: sum('a'), b: sum('b') }
  })
  const main = groups.reduce((best, g) => (g.chroma > best.chroma ? g : best))
  // A few strong pixels in a grey cover are not its colour.
  if (main.n < rgb.length / 3 / 20 || main.n === 0) return null
  return toHex(main.L / main.weight, main.a / main.weight, main.b / main.weight)
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

/**
 * The pixels of a small PNG file as r, g, b. Reads what a cover server sends: 8 bits, not interlaced.
 * Undefined for every other file.
 */
export function pngPixels(file: Uint8Array): Uint8Array | undefined {
  const png = Buffer.from(file.buffer, file.byteOffset, file.byteLength)
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(4) !== 0x0d0a1a0a) return undefined
  let head: Buffer | undefined
  let palette: Buffer | undefined
  const data: Buffer[] = []
  for (let at = 8; at + 12 <= png.length; ) {
    const size = png.readUInt32BE(at)
    const name = png.toString('latin1', at + 4, at + 8)
    const body = png.subarray(at + 8, at + 8 + size)
    if (name === 'IHDR') head = body
    else if (name === 'PLTE') palette = body
    else if (name === 'IDAT') data.push(body)
    at += 12 + size
  }
  if (!head || head.length < 13) return undefined
  const [width, height, depth, kind, interlaced] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9], head[12]]
  const channels = CHANNELS[kind]
  // A cover for the colour is 16 x 16. A big picture is not worth the work.
  if (!channels || depth !== 8 || interlaced || !width || !height || width * height > 65_536 || (kind === 3 && !palette)) return undefined

  const row = width * channels
  let lines: Buffer
  try {
    lines = inflateSync(Buffer.concat(data), { maxOutputLength: (row + 1) * height })
  } catch {
    return undefined
  }
  if (lines.length < (row + 1) * height) return undefined

  // Every line says how it was packed: as the difference to the pixel at the left, above, or both.
  const flat = new Uint8Array(row * height)
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const left = x >= channels ? flat[y * row + x - channels] : 0
      const up = y ? flat[(y - 1) * row + x] : 0
      const corner = y && x >= channels ? flat[(y - 1) * row + x - channels] : 0
      const guess = left + up - corner
      const paeth = Math.abs(guess - left) <= Math.abs(guess - up) && Math.abs(guess - left) <= Math.abs(guess - corner) ? left : Math.abs(guess - up) <= Math.abs(guess - corner) ? up : corner
      const add = [0, left, up, (left + up) >> 1, paeth][filter]
      if (add === undefined) return undefined
      flat[y * row + x] = lines[y * (row + 1) + 1 + x] + add
    }
  }

  const rgb = new Uint8Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    const at = i * channels
    // Grey has one value for all three. A palette has a number that points at a colour.
    const from = kind === 3 ? palette!.subarray(flat[at] * 3, flat[at] * 3 + 3) : channels < 3 ? [flat[at], flat[at], flat[at]] : flat.subarray(at, at + 3)
    rgb.set(from.length === 3 ? from : [0, 0, 0], i * 3)
  }
  return rgb
}
