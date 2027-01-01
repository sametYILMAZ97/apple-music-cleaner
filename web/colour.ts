import type { CSSProperties } from 'react'

// The strong colour of a song, made from the main colour of its cover. Numbers only, so it can be tested.

type Lch = [lightness: number, chroma: number, hue: number]

/** A hex colour to OKLCH, where the same step looks the same for every hue. */
function toLch(hex: string): Lch {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360]
}

/** OKLCH to linear light. A value outside 0 to 1 means: the screen cannot show it. */
function toRgb([L, C, H]: Lch) {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
const shows = (c: Lch) => toRgb(c).every((v) => v > -0.0005 && v < 1.0005)
const toHex = (c: Lch) =>
  '#' +
  toRgb(c)
    .map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0'))
    .join('')
const between = (low: number, v: number, high: number) => Math.min(high, Math.max(low, v))

type Field = { field: string; on: string; dark: boolean }
const GRAPHITE: Field = { field: '#434b57', on: '#ffffff', dark: true }

/**
 * The colour of a cover as a strong field, and the colour of the letters on it.
 * The hue stays. A pale cover gives a strong colour too. A cover without a hue, or no colour, gives graphite.
 * A dark colour gets white letters, a light one ink. What is between goes to one side, so letters always have 4.5 to 1.
 */
export function fieldOf(colour?: string | null): Field {
  if (!colour || !/^#[\da-f]{6}$/i.test(colour)) return GRAPHITE
  let [L, C, H] = toLch(colour)
  if (C < 0.03) return GRAPHITE
  const dark = L < 0.585
  C = between(0.13, C, 0.19)
  if (dark) {
    // Near the blue of the played part the field gets darker, so that part stands out.
    L = between(0.34, L, H > 240 && H < 295 ? 0.36 : 0.53)
    while (L < 0.53 && !shows([L, 0.13, H])) L += 0.01
  } else {
    L = between(0.66, L, 0.86)
    while (L > 0.66 && !shows([L, 0.13, H])) L -= 0.01
  }
  while (!shows([L, C, H])) C -= 0.002
  return { field: toHex([L, C, H]), on: dark ? '#ffffff' : '#12151a', dark }
}

/** The same as css variables. `Panel` does this by itself. */
export const fieldStyle = ({ field, on }: Field) => ({ '--field': field, '--on': on }) as CSSProperties
