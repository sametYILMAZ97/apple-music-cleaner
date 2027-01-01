import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../server/app.ts'
import { Display } from './Band.tsx'
import { Icon } from './Icon.tsx'
import { clock } from './measure.ts'
import { TimeScale } from './Rulers.tsx'
import * as sound from './sound.ts'
import { readout } from './SwipeState.ts'

type Now = ReturnType<typeof sound.useSound>
type At = { seconds: number; length: number; heard: [number, number][] }

/** The place of the sound while it is known. A preview moves with every frame. A song in Music is long, so five times a second is smooth. */
function usePlace({ placed, playing, source, songId }: Now): At | null {
  const [at, setAt] = useState<At | null>(null)
  useLayoutEffect(() => {
    if (!placed) return setAt(null)
    const look = () => {
      const place = sound.place()
      setAt((old) => (old && place && old.seconds === place.seconds && old.length === place.length ? old : place && { ...place, heard: sound.heard() }))
    }
    look()
    // Also while it is paused: 15 s forward moves it then.
    if (!playing || source !== 'preview') {
      const timer = setInterval(look, 200)
      return () => clearInterval(timer)
    }
    let frame = requestAnimationFrame(function next() {
      look()
      frame = requestAnimationFrame(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [placed, playing, source, songId])
  return placed ? at : null
}

/** The time of the song across the whole zone: the display, the note of the sound, and the scale. Only real numbers. */
export function SwipeTime({ card, now }: { card: Card; now: Now }) {
  const row = useRef<HTMLDivElement>(null)
  const at = usePlace(now)
  const { seconds, note, from, start } = readout(now, card, at?.length)
  // The first look comes a moment after the sound began. It was heard from its start.
  const begin = start ?? 0
  const heard = at?.heard.map(([from, to], i): [number, number] => [!i && from > begin && from < begin + 3 ? begin : from, to])

  // The line at the right end gives way when the note needs its room.
  const wide = `${at ? clock(at.seconds).length : 0} ${clock(seconds).length}`
  useEffect(() => {
    const look = () => {
      const [text, line] = [row.current!.querySelector<HTMLElement>('.note'), row.current!.querySelector<HTMLElement>('.from')]
      if (!line) return
      line.hidden = false
      line.hidden = (text?.offsetHeight ?? 0) > 22 || row.current!.scrollWidth > row.current!.clientWidth + 1
    }
    look()
    const watch = new ResizeObserver(look)
    watch.observe(row.current!)
    return () => watch.disconnect()
  }, [note, from, wide])

  return (
    <section className="sw-time" aria-label="The time of the song">
      <div ref={row} className="sw-read">
        <Display at={at?.seconds} length={seconds} playing={now.playing} />
        <p className="note" role="status">
          {now.failed && <Icon name="warn" className="size-3.5" />}
          <span>{note}</span>
        </p>
        {from && <p className="from">{from}</p>}
      </div>
      <TimeScale seconds={seconds} at={at?.seconds} heard={heard} start={start} className="mt-[9px]" />
    </section>
  )
}
