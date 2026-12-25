import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { HomeView } from '../server/app.ts'
import { renderSVG } from 'uqr'
import { api, message, onChange, onPhone } from './api.ts'
import { Disc } from './Disc.tsx'
import { Icon } from './Icon.tsx'
import { Bar, Button, Count, Empty, field, Notice, spring, Stat, Stats } from './ui.tsx'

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
  return min < 1 ? 'Less than 1 min' : min < 90 ? `About ${min} min` : `About ${Math.round(min / 60)} h`
}

type SwitchProps = { label: string; hint: ReactNode; checked: boolean; risky?: boolean; disabled: boolean; onChange: (on: boolean) => void }

const Switch = ({ label, hint, checked, risky = false, disabled, onChange }: SwitchProps) => (
  <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-3">
    <span className="flex-1">
      {label}
      <span className={`block text-sm ${risky && checked ? 'text-warn' : 'text-muted'}`}>{hint}</span>
    </span>
    <input
      type="checkbox"
      role="switch"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className={`h-8 w-13 shrink-0 cursor-pointer appearance-none rounded-full bg-[#5a5a64] p-0.75 transition-colors before:block before:size-6.5 before:rounded-full before:bg-white before:transition-transform before:duration-250 before:ease-[cubic-bezier(.3,1.3,.6,1)] checked:before:translate-x-5 motion-reduce:before:transition-none ${
        risky ? 'checked:bg-[#d8434f]' : 'checked:bg-[#2f9e57]'
      }`}
    />
  </label>
)

type Props = { onOpen: (filter?: object) => void; onReview: () => void; onRun: () => void; error: string }

export function Home({ onOpen, onReview, onRun, error }: Props) {
  const [home, setHome] = useState<HomeView | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [group, setGroup] = useState('')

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

  if (!home) return <main className="p-6">{problem ? <p role="alert" className="text-warn">{problem}</p> : <p className="text-muted">Loading…</p>}</main>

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
      <main className="mx-auto max-w-md p-5">
        <h1 className="font-semibold">Keep or remove</h1>
        <Empty icon="music" title="No songs yet">
          <p role="alert" className={alert ? 'text-warn' : 'text-muted'}>{alert || 'Your Music library is still being read.'}</p>
          {onPhone ? (
            <p className="text-muted">Check the app on your Mac.</p>
          ) : (
            <Button kind="primary" className="mt-3" onClick={() => load('refresh', {})} disabled={busy}>
              {busy ? 'Reading…' : 'Read the library again'}
            </Button>
          )}
        </Empty>
      </main>
    )
  }

  const groups = GROUPS.filter(([value]) => !value || count(value) > 0)
  // A group disappears when its last song is decided.
  const picked = groups.some(([value]) => value === group) ? group : ''

  return (
    <main className="mx-auto grid max-w-md gap-8 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-12 lg:max-w-5xl lg:grid-cols-[1fr_25rem] lg:items-start lg:gap-20 lg:pt-12">
      <section className="grid gap-6 lg:sticky lg:top-12">
        <h1 className="font-semibold">Keep or remove</h1>
        <div className="grid justify-items-center gap-4">
          <div className="w-full max-w-76 lg:max-w-88">
            <Disc value={home.checked} max={home.checked + first} label="Songs checked">
              {first > 0 ? (
                <>
                  <b className="text-6xl font-bold tracking-tighter"><Count value={first} /></b>
                  <span className="text-sm font-medium">{first === 1 ? 'song' : 'songs'} to check</span>
                </>
              ) : (
                <>
                  <Icon name="keep" className="size-16" draw />
                  <span className="font-semibold">All checked</span>
                </>
              )}
            </Disc>
          </div>
          <p className="text-muted">{first > 0 ? `${time(first * home.secondsPerSong)} left at your speed` : `You checked ${home.checked} songs`}</p>
        </div>
        <Stats>
          <Stat label="Library" value={home.songs} />
          <Stat label="Kept" value={home.kept} tone="keep" />
          <Stat label="Marked" value={home.marked} tone="remove" />
          <Stat label="Deleted" value={home.deleted} />
        </Stats>
      </section>

      <div className="grid gap-8">
        <div className="grid gap-3 empty:hidden">
          {alert && (
            <Notice reveal key={alert}>
              <p>{alert}</p>
              {!onPhone && home.problem && (
                <Button onClick={() => load('refresh', {})} disabled={busy}>
                  Read the library again
                </Button>
              )}
            </Notice>
          )}
          {!onPhone && home.smaller && (
            <Notice>
              <p>
                Music shows {home.smaller.now} songs now, but {home.smaller.before} last time. It may still be syncing, so I kept the old list.
              </p>
              <Button onClick={() => load('refresh', {})} disabled={busy}>
                Read the library again
              </Button>
              <Button onClick={() => load('refresh', { acceptSmaller: true })} disabled={busy}>
                {home.smaller.now} is correct
              </Button>
            </Notice>
          )}
          {!onPhone && home.deletion && (
            <Notice>
              <p>
                {home.deletion.running ? 'A deletion is running.' : `A deletion stopped with ${home.deletion.left} of ${home.deletion.total} songs left. ${home.deletion.problem ?? ''}`}
              </p>
              <Button onClick={onRun}>{home.deletion.running ? 'Show it' : 'Continue or cancel'}</Button>
            </Notice>
          )}
          {home.session && (
            <Button kind="primary" className="grid gap-1.5 py-3" onClick={() => onOpen()}>
              Continue ({home.session.done} of {home.session.total} done)
              <Bar value={home.session.done} max={home.session.total} className="bg-ink/15" />
            </Button>
          )}
          {!onPhone && home.marked > 0 && (
            <Button className="flex min-h-14 items-center justify-center gap-2 font-semibold" onClick={onReview}>
              Review {home.marked} marked {home.marked === 1 ? 'song' : 'songs'}
            </Button>
          )}
        </div>

        <form onSubmit={start} className="grid gap-5">
          <h2 className="text-2xl font-semibold tracking-tight">New session</h2>
          <fieldset className="flex min-w-0 flex-wrap gap-2">
            <legend className="mb-2 text-sm text-muted">Group</legend>
            {groups.map(([value, label]) => (
              <label
                key={value}
                className="relative isolate flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-sleeve px-4 transition-colors has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-later"
              >
                {picked === value && <motion.span layoutId="picked" className="absolute inset-0 -z-1 rounded-full bg-paper" transition={spring} />}
                <input className="absolute inset-0 cursor-pointer appearance-none outline-none" type="radio" name="group" value={value} checked={picked === value} onChange={() => setGroup(value)} />
                {label}
                {value && <span className="text-sm tabular-nums opacity-65">{count(value)}</span>}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-2 text-sm text-muted">
            Number of songs
            <input className={field} name="size" type="number" min={1} max={2000} defaultValue={50} required />
          </label>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
              <Icon name="back" className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              Filters
            </summary>
            <div className="grid gap-4 pt-2">
              <label className="grid gap-2 text-sm text-muted">
                Artist
                <input className={field} name="artist" list="artists" placeholder="All artists" autoComplete="off" />
                <datalist id="artists">
                  {home.artists.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </label>
              <label className="grid gap-2 text-sm text-muted">
                Genre
                <select className={field} name="genre">
                  <option value="">All genres</option>
                  {home.genres.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-12 cursor-pointer items-center gap-3">
                <input className="size-5 shrink-0 accent-later" name="sameTitle" type="checkbox" />
                Only songs with the same title as another artist's song
              </label>
            </div>
          </details>
          <Button kind={home.session ? 'quiet' : 'primary'} className="min-h-14 font-semibold">
            Start
          </Button>
        </form>

        {onPhone && <p className="text-sm text-muted">Songs you remove here wait on your Mac. Only the Mac can delete them.</p>}
        {!onPhone && (
          <section>
            <h2 className="mb-1 text-2xl font-semibold tracking-tight">Settings</h2>
            <div className="divide-y divide-line">
              <div>
                <Switch
                  label="Phone mode"
                  hint={home.phoneUrl ? 'On. Your iPhone can swipe, but not delete.' : 'Off. Only this Mac can open the app.'}
                  checked={!!home.phoneUrl}
                  disabled={busy}
                  onChange={(on) => load('phone', { on })}
                />
                {home.phoneUrl && (
                  <motion.div className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} transition={spring}>
                    <div className="flex flex-col gap-4 pt-1 pb-5 text-sm sm:flex-row sm:items-center">
                      <img
                        className="size-44 shrink-0 rounded-2xl bg-white"
                        src={`data:image/svg+xml,${encodeURIComponent(renderSVG(home.phoneUrl, { border: 2 }))}`}
                        alt="QR code for your iPhone"
                      />
                      <p>
                        Scan this with your iPhone camera. Both devices must be on the same Wi-Fi. Keep the lid of your Mac open.
                        <span className="mt-2 block text-muted">Anyone who scans it can swipe, but not delete. Turn phone mode off to lock the phone out.</span>
                      </p>
                    </div>
                  </motion.div>
                )}
              </div>
              <Switch
                label="Real deletion"
                hint={
                  home.realDeletion
                    ? '⚠ On. The review list deletes songs from your library for good, after you confirm.'
                    : 'Off. The review list only does a dry run.'
                }
                checked={home.realDeletion}
                risky
                disabled={busy}
                onChange={(realDeletion) => load('settings', { realDeletion })}
              />
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
