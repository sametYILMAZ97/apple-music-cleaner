import { useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../server/app.ts'
import { clock } from './measure.ts'
import { Readout } from './Panel.tsx'
import { Ring } from './Ring.tsx'
import * as sound from './sound.ts'
import { fitReadout } from './SwipeFit.ts'
import type { Stage } from './SwipeMeasure.ts'
import { canGo, readout } from './SwipeState.ts'
import type { Place } from './SwipeText.tsx'

export type Now = ReturnType<typeof sound.useSound>
type At = { seconds: number; length: number; heard: [number, number][] }

/** The place of the sound while it is known. A preview moves with every frame. A song in Music is long, so five times a second is smooth. */
function usePlace({ placed, playing, source, songId }: Now): At | null {
  const [at, setAt] = useState<At | null>(null)
  useLayoutEffect(() => {
    if (!placed) return setAt(null)
    const look = () => {
      // The old words fade out with their last place, while the next song may play already.
      const place = sound.current().songId === songId ? sound.place() : null
      if (place) setAt((old) => (old && old.seconds === place.seconds && old.length === place.length ? old : { ...place, heard: sound.heard() }))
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

/** The time of what plays: the ring around the record and the dark display. Only real numbers. Without a `stage` it stands in one column. */
export function SwipeTime({ card, now, place, stage }: { card: Card; now: Now; place: Place; stage?: Stage }) {
  const box = useRef<HTMLDivElement>(null)
  const at = usePlace(now)
  /** The note that is too long for the display. Then the title of the other version goes: its row shows that it plays. And the note can go, when the time says that it plays. */
  const [long, setLong] = useState('')
  const key = `${now.songId} ${now.note} ${JSON.stringify(stage)}`
  const brief = long === key
  const { seconds, note, from, start } = readout(now, card, at?.length, brief)
  // The first look comes a moment after the sound began. It was heard from its start.
  const begin = start ?? 0
  const heard = at?.heard.map(([from, to], i): [number, number] => [!i && from > begin && from < begin + 3 ? begin : from, to])

  // Only as many letters need another room, not another second.
  const wide = `${at ? clock(at.seconds).length : 0} ${clock(seconds).length}`
  useLayoutEffect(() => {
    if (!stage) return
    const again = () => {
      if (box.current && !fitReadout(box.current, stage, brief && !!at && canGo(now))) setLong(key)
    }
    again()
    void document.fonts.ready.then(again)
  }, [note, from, wide, key, brief])

  const { size, x, y } = place
  return (
    <>
      {place.ring && (
        <div className="sp-ring" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}>
          <Ring size={size} length={seconds} preview={at && now.source === 'preview' ? seconds : null} at={at?.seconds} heard={heard} start={start} />
        </div>
      )}
      <Readout ref={box} className={stage && 'sp-corner br'} at={at?.seconds} length={seconds} playing={now.playing} note={note} failed={now.failed} from={stage && from} />
    </>
  )
}
