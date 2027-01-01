import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import type { HomeView } from '../server/app.ts'
import { api } from './api.ts'
import { Control, Field, Led, Menu, Pick, Switch } from './Control.tsx'
import { number, songs as songsText } from './measure.ts'
import { Panel } from './Panel.tsx'
import { LevelBar } from './Rulers.tsx'
import { cls, Warn } from './ui.tsx'

/** The groups come from the optional song list. */
const GROUPS = [
  ['', 'Recommended', 'New and doubtful songs first'],
  ['new', 'New', 'Added last, not checked yet'],
  ['check', 'Doubtful', 'Liked on one service only, or on none'],
  ['other', 'Unknown', 'Not in your song list'],
  ['trusted', 'Probably right', 'Liked on Spotify and YouTube'],
  ['reviewed', 'Heard before', 'Checked before you used this app'],
  ['kept', 'Kept', 'Change your mind about songs you kept'],
] as const

/** The server says the same when nothing fits. Then it stands here, above the control, and not in a notice. */
export const NONE = 'There are no songs left for this choice.'
/** The most songs of one round. */
const ALL = 2000

type Props = { home: HomeView; count: (group: string) => number; error: string; onOpen: (filter: object) => void }

/** The middle column of the start page: another choice of songs for a new round. */
export function Other({ home, count, error, onOpen }: Props) {
  const [group, setGroup] = useState('')
  const [size, setSize] = useState(50)
  const [artist, setArtist] = useState('')
  const [genre, setGenre] = useState('')
  const [sameTitle, setSameTitle] = useState(false)
  const [answer, setAnswer] = useState<{ key: string; songs: number } | null>(null)
  const [refused, setRefused] = useState(false)

  const groups = GROUPS.filter(([value]) => !value || count(value) > 0)
  // A group disappears when its last song is decided.
  const picked = groups.some(([value]) => value === group) ? group : ''
  // The counts of all rows are equally wide, so the bars stand in one column.
  const most = Math.max(...groups.map(([value]) => count(value)))

  // The server wants the name as it is in the library. Capitals may be different.
  const typed = artist.trim()
  const known = home.artists.find((a) => a.toLowerCase() === typed.toLowerCase())
  // Half a name has no songs, but that says nothing about the artist.
  const half = !!typed && !known && home.artists.some((a) => a.toLowerCase().includes(typed.toLowerCase()))
  const choice = { group: picked, artist: known ?? typed, genre, sameTitle }
  const key = JSON.stringify(choice)
  const filtered = !!typed || !!genre || sameTitle

  // Only the server knows how many songs fit. It is asked again when I decided songs, also on the other device.
  useEffect(() => {
    if (!filtered || half) return
    let old = false
    const timer = setTimeout(() => {
      // No answer, no number: the text then says "up to".
      api<{ songs: number }>('count', choice).then(({ songs }) => old || setAnswer({ key, songs }), () => {})
    }, 300)
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [key, home, half])
  useEffect(() => setRefused(error === NONE), [error])
  // Another choice may have songs.
  useEffect(() => setRefused(false), [key])

  /** Undefined: not known yet. */
  const fits = refused ? 0 : !filtered ? count(picked) : answer?.key === key ? answer.songs : undefined
  const round = Math.min(size, fits ?? count(picked))

  function start(e: FormEvent) {
    e.preventDefault()
    onOpen({ ...choice, size })
  }

  return (
    <Panel area="other">
      <form onSubmit={start} className="st-other">
        <h2 className="head">Start with other songs</h2>
        <div className="groups st-groups" role="radiogroup" aria-label="Which songs?" style={{ '--digits': number(most).length } as CSSProperties}>
          {groups.map(([value, name, about]) => (
            <label key={value} className={cls(picked === value && 'on')}>
              {/* A real radio button, so the arrow keys move the choice. */}
              <input className="sr-only" type="radio" name="group" value={value} checked={picked === value} onChange={() => setGroup(value)} />
              <Led tone={picked === value ? 'blue' : undefined} />
              <span className="min-w-0 flex-1">
                <b>{name}</b>
                <span className="say quiet block">{about}</span>
              </span>
              <LevelBar value={count(value)} of={home.songs} on={picked === value} />
              <span className="mono">{number(count(value))}</span>
            </label>
          ))}
        </div>

        <div className="st-opts">
          <Pick label="How many?" value={size} options={[[20, '20'], [50, '50'], [100, '100'], [ALL, home.songs > ALL ? number(ALL) : 'All']]} onChange={setSize} />
          {/* HomeFit.ts sets the hint, a shorter one in a narrow field. */}
          <Field label="Artist" list="artists" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <datalist id="artists">
            {home.artists.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Menu label="Genre" value={genre} options={[['', 'All genres'], ...home.genres.map((g) => [g, g] as const)]} onChange={setGenre} />
          <Switch label="Only titles I have from different artists" on={sameTitle} onChange={setSameTitle} />
          <div className="st-sum" aria-live="polite">
            {half ? (
              <p className="say">Pick a name from the list.</p>
            ) : fits === 0 ? (
              <Warn className="say">{NONE}</Warn>
            ) : (
              <p className="say text-pretty">
                {fits === undefined ? (
                  `Up to ${songsText(round)} that fit.`
                ) : (
                  <>
                    You start with{' '}
                    <b>
                      {number(round)} of {songsText(fits)}
                    </b>
                    .
                  </>
                )}
                {home.session && ' This replaces your open round. Your decisions stay.'}
              </p>
            )}
          </div>
          <Control type="submit" end="right" wide disabled={half || fits === 0}>
            {!fits ? 'Start with these songs' : round === 1 ? 'Start with this song' : `Start with these ${number(round)} songs`}
          </Control>
        </div>
      </form>
    </Panel>
  )
}
