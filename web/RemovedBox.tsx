import { useState, type ComponentProps } from 'react'
import type { Level } from './boxes.ts'
import { Heap } from './Heap.tsx'
import { Scale } from './Scale.tsx'

/** What lies in the grey box of the removed songs: the heap of small pieces, the scale on the left wall and the line at the top of the heap. It fills its parent, the box of a `Bay`. */
export function RemovedBox(props: Pick<ComponentProps<typeof Heap>, 'ref' | 'songs' | 'onLand'>) {
  const [level, setLevel] = useState<Level | null>(null)
  return (
    <Scale level={level}>
      <Heap {...props} onLevel={setLevel} />
    </Scale>
  )
}
