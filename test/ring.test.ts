import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freeCircle, plateOf, ringOf, tickSize } from '../web/RingMeasure.ts'

const texts = (seconds: number, size = 543) => ringOf(seconds, size, 12).numbers.map((n) => n.text)
/** The distance between the first two marks of one kind, in seconds. */
const every = (seconds: number, size = 543) => {
  const { marks } = ringOf(seconds, size, 12)
  return marks[1].at - marks[0].at
}

test('the marks of the ring follow the length of the song', () => {
  assert.deepEqual(texts(30), ['0:00', '0:05', '0:10', '0:15', '0:20', '0:25', '0:30'])
  assert.deepEqual(texts(217), ['0:00', '0:30', '1:00', '1:30', '2:00', '2:30', '3:00', '3:30', '3:37'])
  assert.deepEqual(texts(750), ['0:00', '1:00', '2:00', '3:00', '4:00', '5:00', '6:00', '7:00', '8:00', '9:00', '10:00', '11:00', '12:00', '12:30'])
  assert.deepEqual(texts(4320), ['0:00', '10:00', '20:00', '30:00', '40:00', '50:00', '1:00:00', '1:10:00', '1:12:00'])
  assert.deepEqual([30, 217, 750, 4320].map((s) => every(s)), [1, 1, 5, 60])
  assert.ok(!texts(184).includes('3:00'), 'a number close to the end gives way to it')
})

test('0:00 stands right of the opening at the top, the length left of it, and the time goes clockwise', () => {
  for (const seconds of [30, 217, 750, 4320]) {
    const { numbers, side, angle } = ringOf(seconds, 543, 12)
    const [first, last] = [numbers[0], numbers[numbers.length - 1]]
    assert.ok(first.x > side / 2 && last.x < side / 2)
    assert.ok(Math.hypot(first.x - last.x, first.y - last.y) >= (first.width + last.width) / 2 + 8, `${last.text} touches 0:00`)
    assert.ok(angle(seconds / 2) > angle(0) && angle(seconds) - angle(0) < 2 * Math.PI)
    assert.ok(Math.abs(angle(seconds / 2) - Math.PI / 2) < 1e-9, 'the middle of the song is at the foot')
  }
})

test('no number of the ring touches another one or leaves the free circle', () => {
  for (const size of [251, 427, 543, 685, 760])
    for (const tick of [12, 15])
      for (let seconds = 5; seconds < 9000; seconds += 89) {
        const { numbers, side } = ringOf(seconds, size, tick)
        numbers.forEach((a, i) => {
          for (const b of numbers.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= tick, `${a.text} and ${b.text} of ${seconds} s at ${size} px`)
          const far = Math.hypot(Math.max(0, Math.abs(a.x - side / 2) + a.width / 2), a.y - side / 2)
          assert.ok(far <= freeCircle(size, seconds, tick) + 1, `${a.text} of ${seconds} s at ${size} px is ${far} px out`)
        })
      }
})

test('a number under the plate with the time gives way', () => {
  const ring = ringOf(217, 543, 12)
  assert.ok(!plateOf(ring, 91, 12).numbers.some((n) => n.text === '1:30'))
  assert.equal(plateOf(ring, 105, 12).text, '1:45')
  assert.equal(plateOf(ring, 105, 12).numbers.length, ring.numbers.length)
})

test('the numbers grow a little with the window', () => {
  assert.deepEqual([375, 1280, 1512, 1890, 2560].map((w) => +tickSize(w).toFixed(1)), [12, 12, 12.1, 15, 15])
  assert.equal(freeCircle(543, 217, 12), 543 / 2 + 84)
  assert.equal(freeCircle(543, 4320, 12), 543 / 2 + 98)
})
