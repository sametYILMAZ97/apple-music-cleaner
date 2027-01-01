import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import type { HomeView } from '../server/app.ts'
import { api } from './api.ts'
import { Zone } from './Band.tsx'
import { Control, Field, Menu, Pick, Switch } from './Control.tsx'
import { number, songs as songsText } from './measure.ts'
import { Warn } from './ui.tsx'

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

/** The server says the same when nothing fits. Then it stands here, above the control, and not under the band. */
export const NONE = 'There are no songs left for this choice.'
/** The most songs of one round. */
const ALL = 2000

type Props = { home: HomeView; count: (group: string) => number; error: string; onOpen: (filter: object) => void }

/** The lower row of the start page, left: another choice of songs for a new round. */
export function Other({ home, count, error, onOpen }: Props) {
  const [group, setGroup] = useState('')
  const [near, setNear] = useState<string | null>(null)
  const [size, setSize] = useState(50)
  const [artist, setArtist] = useState('')
  const [genre, setGenre] = useState('')
  const [sameTitle, setSameTitle] = useState(false)
  const [answer, setAnswer] = useState<{ key: string; songs: number } | null>(null)
  const [refused, setRefused] = useState(false)

  const groups = GROUPS.filter(([value]) => !value || count(value) > 0)
  // A group disappears when its last song is decided.
  const picked = groups.some(([value]) => value === group) ? group : ''
  const [, name, about] = groups.find(([value]) => value === (near ?? picked)) ?? groups[0]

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
    <Zone className="@container/other p-(--pad)">
      <form onSubmit={start} className="grid content-start gap-x-[clamp(22px,2.2vw,44px)] gap-y-3 lg:grid-cols-[minmax(0,1fr)_clamp(404px,28vw,440px)]">
        <header className="flex flex-wrap items-baseline gap-x-3.5 gap-y-0.75 lg:col-span-2">
          <h2 className="head">Start with other songs</h2>
          <p className="small quiet">
            {name}: {about[0].toLowerCase() + about.slice(1)}.
          </p>
        </header>

        <fieldset
          className="min-w-0 border-t-2 border-ink"
          // The counts of all rows are equally wide, so the bars stand in one column.
          style={{ '--count': most > 9999 ? '58px' : '46px' } as CSSProperties}
          onPointerLeave={() => setNear(null)}
          onBlur={() => setNear(null)}
        >
          <legend className="sr-only">Which songs?</legend>
          {groups.map(([value, name, about]) => {
            const songs = count(value)
            return (
              <label
                key={value}
                title={about}
                // The head shows the text of the row under the pointer or with the focus.
                onPointerEnter={() => setNear(value)}
                className="group grid h-(--h) cursor-pointer grid-cols-[14px_minmax(0,1fr)_clamp(48px,16cqw-80px,72px)_var(--count)] items-center gap-x-2.5 border-b border-hair pr-3 pl-2.5 hover:bg-ink/4 has-checked:bg-ink/7 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 @min-[901px]/other:grid-cols-[14px_auto_minmax(0,1fr)_72px_var(--count)] @min-[901px]/other:gap-x-3"
              >
                <input
                  className="size-3.5 cursor-pointer appearance-none rounded-full border-[1.5px] border-edge bg-face outline-none checked:border-ink checked:bg-[radial-gradient(var(--ink)_3.5px,var(--face)_4px)]"
                  type="radio"
                  name="group"
                  value={value}
                  checked={picked === value}
                  onChange={() => setGroup(value)}
                  onFocus={(e) => e.target.matches(':focus-visible') && setNear(value)}
                />
                <b className="min-w-30 font-display text-base/none font-semibold whitespace-nowrap group-has-checked:font-extrabold">{name}</b>
                <span className="hidden text-[13px]/[1.15] whitespace-nowrap text-grey group-has-checked:text-soft @min-[901px]/other:block">{about}</span>
                {/* The share of the library. */}
                <span className="relative h-1.75 before:absolute before:inset-x-0 before:top-0.75 before:h-px before:bg-ink" aria-hidden>
                  <i className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${Math.min(100, (songs / home.songs) * 100).toFixed(1)}%` }} />
                </span>
                <span className="measure text-right text-xl/none">{number(songs)}</span>
              </label>
            )
          })}
        </fieldset>

        <div className="flex min-w-0 flex-col justify-between gap-2">
          <Pick className="wide" label="How many?" value={size} options={[[20, '20'], [50, '50'], [100, '100'], [ALL, home.songs > ALL ? number(ALL) : 'All']]} onChange={setSize} />
          {/* On a phone the hint is smaller, or its last word is cut. */}
          <Field className="wide max-sm:[&_input]:placeholder:text-[clamp(12px,3.35vw,13px)]" label="Artist" list="artists" placeholder="Type a name, or leave it for all artists" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <datalist id="artists">
            {home.artists.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Menu className="wide" label="Genre" value={genre} options={[['', 'All genres'], ...home.genres.map((g) => [g, g] as const)]} onChange={setGenre} />
          {/* On a phone this label needs two lines. */}
          <Switch className="wide max-sm:[&_.lab]:leading-tight max-sm:[&_.lab]:whitespace-normal" label="Only titles I have from different artists" on={sameTitle} onChange={setSameTitle} />
          <div aria-live="polite">
            {half ? (
              <p className="small quiet">Pick a name from the list.</p>
            ) : fits === 0 ? (
              <Warn className="small">{NONE}</Warn>
            ) : (
              <p className="small text-balance">
                {fits === undefined ? (
                  `Up to ${songsText(round)} that fit.`
                ) : (
                  <>
                    You start with{' '}
                    <b className="font-semibold">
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
    </Zone>
  )
}
