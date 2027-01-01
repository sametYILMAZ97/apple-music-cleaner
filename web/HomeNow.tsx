import type { ReactNode } from 'react'
import type { HomeView } from '../server/app.ts'
import { Control } from './Control.tsx'
import { Count } from './HomeCount.tsx'
import { checked, time } from './HomeMeasure.ts'
import { bind, number, songs, songWord } from './measure.ts'
import { Name, Panel } from './Panel.tsx'
import { LibraryRuler, RoundRuler } from './Rulers.tsx'
import { Record } from './Vinyl.tsx'

const STEPS = [
  ['Listen:', 'Each record plays a short part of one song.'],
  ['Swipe:', 'Right keeps the song. Left marks it for deletion.'],
  ['Check the list:', 'Nothing is deleted until you look at the list and confirm.'],
] as const

/** The upper panel of the left column: the name of the app, what the children say, and the three counts of the library. */
export const Library = ({ home, children }: { home: HomeView; children: ReactNode }) => (
  <Panel as="main" area="open" className="st-open">
    <Name large />
    <div>{children}</div>
    <dl className="st-counts">
      {([['Library', home.songs, ''], ['Kept', home.kept, 'text-blue'], ['Deleted', home.deleted, 'text-red']] as const).map(([label, value, colour]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={colour}>
            <Count value={value} />
          </dd>
        </div>
      ))}
    </dl>
  </Panel>
)

/** `first`: songs I did not check yet. `trusted`: the ones that are probably right, they come after them. */
type Props = { home: HomeView; first: number; trusted: number }

/** What is left to check, and the ruler of the library. */
export function Left({ home, first, trusted }: Props) {
  // The most important songs first. After them, the rest is still open.
  const open = first || trusted
  return (
    <Library home={home}>
      {open ? (
        <>
          <Count value={open} className="st-big" />
          <h1 className="st-head">{songWord(open)} left to check</h1>
        </>
      ) : (
        <h1 className="st-head large">You checked every song.</h1>
      )}
      <div className="st-library">
        <LibraryRuler done={checked(home)} total={home.songs} sweep className="flex-1" />
        <b>out of a library of {number(home.songs)}</b>
      </div>
      <p className="say text-pretty">
        {open ? `${time(open * home.secondsPerSong)} of listening left, at your speed.` : 'Pick a group under "Start with other songs" to look at songs again.'}
        {first > 0 && trusted > 0 && (
          <span className="st-after">
            {' '}
            After that, {songs(trusted)} that {trusted === 1 ? 'is' : 'are'} probably right.
          </span>
        )}
      </p>
    </Library>
  )
}

/** The open round, in the colour of its next song. Without one: what the next round will be. */
export function Round({ home, first, trusted, beginner, onOpen }: Props & { beginner: boolean; onOpen: (filter?: object) => void }) {
  const { session } = home
  const next = Math.min(50, first + trusted)
  if (!session) {
    return (
      <Panel area="round" className="st-round none">
        <div className="st-words">
          <h2 className="st-cap">No round is open</h2>
          <p className="st-done">
            <Count value={next} className="st-count" />
            {songWord(next)} in the next round
          </p>
          {first > 0 && trusted > 0 && <p className="say">New and doubtful ones first.</p>}
          {beginner && (
            <ol className="st-steps">
              {STEPS.map(([title, text], i) => (
                <li key={title}>
                  <span className="mono">{i + 1}</span>
                  <p>
                    <b>{title}</b> <span className="say">{text}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
          {next > 0 && (
            <Control tone="blue" end="right" wide onClick={() => onOpen({})}>
              Start swiping
            </Control>
          )}
        </div>
      </Panel>
    )
  }
  const song = session.next
  return (
    <Panel area="round" colour={song.colour} className="st-round">
      <div className="st-words">
        <h2 className="st-cap">The round you started</h2>
        <p className="st-done">
          <Count value={session.done} className="st-count" />
          of {songs(session.total)} done
        </p>
        <RoundRuler marks={session.marks} strip sweep />
        <p className="st-next">
          <span className="say">Next</span> <b>{bind(song.title)}</b> <span className="block">{song.artist}</span>
        </p>
        <Control tone="blue" end="right" wide onClick={() => onOpen()}>
          Continue swiping
        </Control>
      </div>
      <span className="st-record">
        <Record id={song.id} art={song.artworkUrl} colour={song.colour} turn={-14} />
      </span>
    </Panel>
  )
}
