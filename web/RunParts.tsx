import { motion } from 'motion/react'
import { Fragment, useRef, type ReactNode, type Ref } from 'react'
import type { ReportItem } from '../server/batch.ts'
import { Icon } from './Icon.tsx'
import { bind } from './measure.ts'
import { songMarks, type SongState } from './RunMeasure.ts'
import { calm, cls, spring, useSize } from './ui.tsx'
import { Record } from './Vinyl.tsx'

/** One mark for each song of the deletion, in order. */
export function SongMarks({ states, label }: { states: SongState[]; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const { width } = useSize(box)
  const { marks, per } = songMarks(states, width)
  return (
    <div ref={box} className="ru-each" role="img" aria-label={label} title={per > 1 ? `One mark is ${per} songs` : undefined}>
      {marks.map((state, i) => (
        <i key={i} className={state} />
      ))}
    </div>
  )
}

/** A title with more letters than this gets smaller ones. */
const LONG = 44

/** The song that goes now, and `end` when no song goes any more. When Music confirms, its record falls from the box of `from` on the heap and breaks there. */
export function Now({ song, end, first, from, stop }: { song?: ReportItem; end: string; first: boolean; from: Ref<HTMLDivElement>; stop: ReactNode }) {
  return (
    <div className="ru-now">
      <div ref={from} className="rec">
        {song && (
          // The next one comes in from the left, after the last one fell.
          <motion.div key={song.songId} initial={first ? false : { x: '-130%' }} animate={{ x: 0 }} transition={{ ...spring, delay: 0.25 }}>
            <Record id={song.songId} art={song.artworkUrl} turn={20} className="w-full shadow-[0_1px_2px_rgb(10_12_18/0.5),0_8px_14px_-5px_rgb(10_12_18/0.5)]!" />
          </motion.div>
        )}
      </div>
      {/* After the last record flew over this place, or it would cover the new title. */}
      <motion.div key={song?.songId ?? 'end'} className="what" initial={first ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: calm() ? 0 : 0.4 }}>
        <p className="say">Now</p>
        <h2 className={cls(song && song.title.length > LONG && 'long')}>{song ? bind(song.title) : end}</h2>
        {song && <p className="who">{song.artist}</p>}
      </motion.div>
      {stop}
    </div>
  )
}

/** The folder of the backup in a thin box. A click selects all of it. A long path wraps after a slash. */
export const Folder = ({ path }: { path: string }) => (
  <div className="thin">
    <Icon name="folder" />
    <span className="ru-path">
      {path.split(/(?<=\/)/).map((part, i) => (
        <Fragment key={i}>
          <span>{part}</span>
          <wbr />
        </Fragment>
      ))}
    </span>
  </div>
)
