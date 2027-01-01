import type { ComponentProps, Ref } from 'react'
import { Side } from './Band.tsx'
import { Control } from './Control.tsx'
import { Heap, type HeapRef } from './Heap.tsx'

type Props = Omit<ComponentProps<typeof Side>, 'tone' | 'action' | 'children'> &
  Pick<ComponentProps<typeof Heap>, 'songs' | 'from' | 'onLand'> & {
    ref?: Ref<HeapRef>
    /** Shows the control "Check the list". */
    onCheck?: () => void
    /** The control is there but off, as on the phone. */
    off?: boolean
  }

/** The red zone at the left edge of the start page, the swipe page and the list: the count, and the heap of broken records from wall to wall. */
export const RedZone = ({ ref, onCheck, off = false, songs, from, onLand, ...side }: Props) => (
  <Side
    {...side}
    tone="red"
    action={
      onCheck && (
        <Control wide end="right" onClick={onCheck} disabled={off}>
          Check the list
        </Control>
      )
    }
  >
    <Heap ref={ref} songs={songs} from={from} onLand={onLand} />
  </Side>
)
