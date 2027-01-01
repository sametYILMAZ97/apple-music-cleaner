import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fieldOf } from '../web/colour.ts'

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('letters on the strong colour of any cover have at least 4.5 to 1', () => {
  for (let r = 0; r < 256; r += 15)
    for (let g = 0; g < 256; g += 15)
      for (let b = 0; b < 256; b += 15) {
        const cover = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
        const { field, on } = fieldOf(cover)
        assert.ok(contrast(field, on) >= 4.5, `${cover} gives ${field} with ${on}: ${contrast(field, on).toFixed(2)}`)
      }
})

test('a grey cover and a missing colour give graphite with white letters', () => {
  for (const colour of [null, undefined, '', '#808080', '#ffffff', '#000000', 'red']) assert.deepEqual(fieldOf(colour), { field: '#434b57', on: '#ffffff', dark: true })
})

test('a yellow cover gets ink letters, a blue one white letters, and a pale one a strong colour', () => {
  assert.equal(fieldOf('#F2B21C').on, '#12151a')
  assert.equal(fieldOf('#2438D0').on, '#ffffff')
  const pale = fieldOf('#F3D3DA').field
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(pale.slice(i, i + 2), 16))
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) > 80, pale)
})
