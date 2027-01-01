import { useEffect, useRef, useState } from 'react'
import { Display } from './Panel.tsx'
import * as sound from './sound.ts'
import type { ReviewSong } from '../server/app.ts'

type Now = ReturnType<typeof sound.useSound>

/** The song of the last click: it loads, plays or waits. Not when it ended, and not when there is no sound. After a failed pause it still plays in Music. */
export const isNow = (now: Now, id: string) => now.songId === id && !!now.note && (!now.failed || now.source === 'music')

/** The kind of sound in the words of this page: it has covers to click, and no key for the sound. */
const kind = (note: string) => (note.startsWith('Press Space') ? 'Click the cover to play' : note.replace(/ on this Mac$/, ''))

/** Calls back for each frame while the place in the song is known. */
function useFrames(placed: boolean, show: () => void) {
  const call = useRef(show)
  call.current = show
  useEffect(() => {
    if (!placed) return
    let frame = 0
    const loop = () => {
      call.current()
      frame = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [placed])
}

/** The dark display in the top panel: the song that plays, its place, its length, and the kind of sound. */
export function ReviewDisplay({ now, song }: { now: Now; song: ReviewSong }) {
  const [at, setAt] = useState<ReturnType<typeof sound.place>>(null)
  // Only a new second draws it again.
  useFrames(now.placed, () => {
    const next = sound.place()
    setAt((old) => (Math.round(old?.seconds ?? -1) === Math.round(next?.seconds ?? -1) && old?.length === next?.length ? old : next))
  })
  const known = now.placed ? at : null
  return (
    <Display
      className="max-lg:flex-1 max-sm:[&_.say]:hidden max-lg:[&_.t]:flex-1"
      title={song.title}
      at={known?.seconds}
      length={known?.length ?? song.durationSec}
      playing={now.playing}
      // The error stands in its notice, not here.
      kind={now.failed ? 'Playing in Music' : kind(now.note)}
    />
  )
}
