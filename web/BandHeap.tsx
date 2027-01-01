import { useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { Heap } from './Heap.tsx'

/** The widest heap, as a share of the band. With fewer than 100 songs it is narrower. */
const SHARE = 0.58
/** It never comes closer to the headline. */
const GAP = 24

type Props = Pick<ComponentProps<typeof Heap>, 'songs'> & {
  /** The headline at the left. Without it the heap may use its whole parent. */
  beside?: RefObject<HTMLElement | null>
}

/** The low, wide heap at the right end of the red band of the list. Its parent needs a position. It gets wider with more songs. */
export function BandHeap({ beside, songs }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ band: 0, width: 0 })
  useLayoutEffect(() => {
    const band = box.current!.parentElement!
    const words = beside?.current
    /** `fresh`: a wider heap is right too. */
    const measure = (fresh = false) => {
      const { right } = band.getBoundingClientRect()
      const full = Math.round(band.clientWidth * (words ? SHARE : 1))
      // In steps, or each new number in the headline would lay the heap again.
      const free = words ? Math.floor((right - words.getBoundingClientRect().right - GAP) / 40) * 40 : full
      setRoom((old) => {
        const width = Math.max(0, Math.min(full, free))
        return old.band === band.clientWidth && !fresh && old.width <= width ? old : { band: band.clientWidth, width }
      })
    }
    measure()
    const watch = new ResizeObserver(() => measure())
    watch.observe(band)
    if (words) watch.observe(words)
    // Until the letters are loaded, the headline has wider ones, and the heap would stay too narrow.
    let open = true
    void document.fonts.ready.then(() => open && measure(true))
    return () => {
      open = false
      watch.disconnect()
    }
  }, [])
  return (
    <div ref={box} className="absolute inset-y-0 right-0" style={{ width: room.width }}>
      {room.width > 0 && <Heap songs={songs} form="band" full={room.band * (beside ? SHARE : 1)} />}
    </div>
  )
}
