import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { squares } from './HomeSquares.ts'
import { number } from './measure.ts'
import { calm, cls } from './ui.tsx'

/** Draws the map again, `room` px high at most. The page calls it when it knows its size. */
export type MapRef = { draw: (room: number) => void }

type Props = { ref?: Ref<MapRef>; kept: number; marked: number; open: number; after: number }

const COLOURS = ['#2340e0', '#ec4526', '#15140f', 'rgb(21 20 15 / 0.5)']
const MARKS = ['bg-blue', 'bg-red', 'bg-ink', 'bg-ink/50']

/** The library map: one square for each song, row after row: kept, marked, to check, after these. Then its legend. */
export function LibraryMap({ ref, kept, marked, open, after }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shown = useRef(false)
  const [per, setPer] = useState(1)
  const counts = [kept, marked, open, after]
  const names = ['kept', 'marked', 'to check', 'after these'].map((name, i) => `${number(counts[i])} ${name}`)

  useImperativeHandle(ref, () => ({
    draw(room) {
      const node = canvas.current!
      const width = node.parentElement!.clientWidth
      if (!width) return
      const { per, pitch, cols, rows, parts } = squares(counts, width, room)
      const height = Math.max(0, rows * pitch - 1)
      const sharp = devicePixelRatio || 1
      node.style.height = `${height}px`
      node.width = Math.round(width * sharp)
      node.height = Math.round(height * sharp)
      const c = node.getContext('2d')!
      c.scale(sharp, sharp)
      let i = 0
      parts.forEach((count, part) => {
        c.fillStyle = COLOURS[part]
        for (const end = i + count; i < end; i++) c.fillRect((i % cols) * pitch, Math.floor(i / cols) * pitch, pitch - 1, pitch - 1)
      })
      setPer(per)
      // The squares appear row after row, once.
      if (!shown.current && rows && !calm()) node.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: 400, easing: `steps(${rows})` })
      shown.current = true
    },
  }))

  return (
    <>
      <canvas ref={canvas} className="mt-[clamp(8px,1.6vh,22px)] block w-full" role="img" aria-label={`Your library: ${names.join(', ')}`} />
      <p className="mt-[clamp(6px,1vh,11px)] flex flex-wrap gap-x-3.5 text-[13px]/[17px]">
        {names.map((name, i) => (
          <span key={MARKS[i]} className="flex items-center gap-1.5 whitespace-nowrap">
            <i className={cls('size-2', MARKS[i])} />
            {name}
          </span>
        ))}
        <span className="quiet whitespace-nowrap">One square is {per === 1 ? 'one song' : `${per} songs`}</span>
      </p>
    </>
  )
}
