import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { HomeView } from '../server/app.ts'
import { renderSVG } from 'uqr'
import { api, message, onChange, onPhone } from './api.ts'
import { Icon } from './Icon.tsx'
import { Ring } from './Ring.tsx'

const GROUPS = [
  ['', 'Default order'],
  ['new', 'New'],
  ['check', 'To check'],
  ['other', 'Not sorted yet'],
  ['trusted', 'Trusted'],
  ['reviewed', 'Reviewed earlier'],
  ['kept', 'Kept in this app'],
] as const

/** Rounded, because it is an estimate. */
const time = (seconds: number) => {
  const min = Math.round(seconds / 60)
  return min < 1 ? 'less than 1 min' : min < 90 ? `about ${min} min` : `about ${Math.round(min / 60)} h`
}

type Props = { onOpen: (filter?: object) => void; onReview: () => void; onRun: () => void; error: string }

export function Home({ onOpen, onReview, onRun, error }: Props) {
  const [home, setHome] = useState<HomeView | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(path: string, body?: object) {
    // Only my own clicks block the buttons, not a refresh in the background.
    if (body) setBusy(true)
    setProblem('')
    try {
      setHome(await api<HomeView>(path, body))
    } catch (err) {
      setProblem(message(err))
    }
    if (body) setBusy(false)
  }
  useEffect(() => {
    void load('home')
    return onChange(() => load('home'))
  }, [])

  // The message is above the button I clicked, so bring it into view.
  const alertBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) alertBox.current?.scrollIntoView({ block: 'center' })
  }, [error])

  if (!home) return <main className="home">{problem ? <p role="alert">{problem}</p> : <p>Loading…</p>}</main>

  function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    onOpen({ ...Object.fromEntries(form), size: Number(form.get('size')), sameTitle: form.has('sameTitle') })
  }

  const count = (group: string) => (group === 'kept' ? home.kept : (home.left[group] ?? 0))
  const first = count('new') + count('check') + count('other')
  const alert = error || problem || home.problem
  // First start, before Music was read once.
  if (!home.songs) {
    return (
      <main className="home">
        <h1>Keep or remove</h1>
        <section className="empty">
          <Icon name="music" />
          <h2>No songs yet</h2>
          <p role="alert">{alert || 'Your Music library is still being read.'}</p>
          {onPhone ? (
            <p className="muted">Check the app on your Mac.</p>
          ) : (
            <button className="primary" onClick={() => load('refresh', {})} disabled={busy}>
              {busy ? 'Reading…' : 'Read the library again'}
            </button>
          )}
        </section>
      </main>
    )
  }


  return (
    <main className="home">
      <h1>Keep or remove</h1>
      <Ring value={home.checked} max={home.checked + first} label="Songs checked">
        {first > 0 ? (
          <>
            <b>{first}</b>
            <span>{first === 1 ? 'song' : 'songs'} to check first</span>
            <span className="muted">{time(first * home.secondsPerSong)} left</span>
          </>
        ) : (
          <>
            <b>
              <Icon name="keep" />
            </b>
            <span>All checked</span>
            <span className="muted">{home.checked} songs</span>
          </>
        )}
      </Ring>
      <dl className="stats">
        <div>
          <dt>Library</dt>
          <dd>{home.songs}</dd>
        </div>
        <div className="kept">
          <dt>Kept</dt>
          <dd>{home.kept}</dd>
        </div>
        <div className="marked">
          <dt>Marked</dt>
          <dd>{home.marked}</dd>
        </div>
        <div>
          <dt>Deleted</dt>
          <dd>{home.deleted}</dd>
        </div>
      </dl>

      {alert && (
        <div className="notice" role="alert" ref={alertBox}>
          <p>{alert}</p>
          {!onPhone && home.problem && (
            <button onClick={() => load('refresh', {})} disabled={busy}>
              Read the library again
            </button>
          )}
        </div>
      )}
      {!onPhone && home.smaller && (
        <div className="notice" role="alert">
          <p>
            Music shows {home.smaller.now} songs now, but {home.smaller.before} last time. It may still be syncing, so I kept the old list.
          </p>
          <button onClick={() => load('refresh', {})} disabled={busy}>
            Read the library again
          </button>
          <button onClick={() => load('refresh', { acceptSmaller: true })} disabled={busy}>
            {home.smaller.now} is correct
          </button>
        </div>
      )}

      {!onPhone && home.deletion && (
        <div className="notice" role="alert">
          <p>
            {home.deletion.running ? 'A deletion is running.' : `A deletion stopped with ${home.deletion.left} of ${home.deletion.total} songs left. ${home.deletion.problem ?? ''}`}
          </p>
          <button onClick={onRun}>{home.deletion.running ? 'Show it' : 'Continue or cancel'}</button>
        </div>
      )}

      {home.session && (
        <button className="primary" onClick={() => onOpen()}>
          Continue ({home.session.done} of {home.session.total} done)
          <progress value={home.session.done} max={home.session.total} aria-hidden />
        </button>
      )}

      {!onPhone && home.marked > 0 && (
        <button onClick={onReview}>
          Review {home.marked} marked {home.marked === 1 ? 'song' : 'songs'}
        </button>
      )}

      <form onSubmit={start}>
        <h2>New session</h2>
        <label>
          Songs
          <input name="size" type="number" min={1} max={2000} defaultValue={50} required />
        </label>
        <fieldset className="pick">
          <legend>Group</legend>
          {GROUPS.filter(([value]) => !value || count(value) > 0).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="group" value={value} defaultChecked={!value} />
              {label} {value && <span className="muted">{count(value)}</span>}
            </label>
          ))}
        </fieldset>
        <details>
          <summary>Filters</summary>
        <label>
          Artist
          <input name="artist" list="artists" placeholder="All artists" autoComplete="off" />
          <datalist id="artists">
            {home.artists.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label>
          Genre
          <select name="genre">
            <option value="">All genres</option>
            {home.genres.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input name="sameTitle" type="checkbox" />
          Only songs with the same title as another artist's song
        </label>
        </details>
        <button className={home.session ? '' : 'primary'}>Start</button>
      </form>

      {onPhone && <p className="muted">Songs you remove here wait on your Mac. Only the Mac can delete them.</p>}
      {!onPhone && (
        <section className="settings">
          <h2>Settings</h2>
          <label>
            <span>
              Phone mode
              <span className="muted">{home.phoneUrl ? 'On. Your iPhone can swipe, but not delete.' : 'Off. Only this Mac can open the app.'}</span>
            </span>
            <input type="checkbox" role="switch" checked={!!home.phoneUrl} disabled={busy} onChange={(e) => load('phone', { on: e.target.checked })} />
          </label>
          {home.phoneUrl && (
            <div className="qr">
              <img src={`data:image/svg+xml,${encodeURIComponent(renderSVG(home.phoneUrl, { border: 2 }))}`} alt="QR code for your iPhone" />
              <p>
                Scan this with your iPhone camera. Both devices must be on the same Wi-Fi. Keep the lid of your Mac open.
                <span className="muted"> Anyone who scans it can swipe, but not delete. Turn phone mode off to lock the phone out.</span>
              </p>
            </div>
          )}
          <label>
            <span>
              Real deletion
              <span className={home.realDeletion ? 'warn' : 'muted'}>
                {home.realDeletion
                  ? '⚠ On. The review list deletes songs from your library for good, after you confirm.'
                  : 'Off. The review list only does a dry run.'}
              </span>
            </span>
            <input className="risky" type="checkbox" role="switch" checked={home.realDeletion} disabled={busy} onChange={(e) => load('settings', { realDeletion: e.target.checked })} />
          </label>
        </section>
      )}
    </main>
  )
}
