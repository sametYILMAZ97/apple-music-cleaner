import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { HomeView } from '../server/app.ts'
import { renderSVG } from 'uqr'
import { api, message, onChange, onPhone } from './api.ts'
import { Disc } from './Disc.tsx'
import { Icon } from './Icon.tsx'
import { Button, Count, Empty, field, Notice, spring, Stat, Stats } from './ui.tsx'

/** The groups come from the optional song list. */
const GROUPS = [
  ['', 'Recommended', 'New and doubtful songs first'],
  ['new', 'New', 'Added last, not checked yet'],
  ['check', 'Doubtful', 'Liked on one service only, or on none'],
  ['other', 'Unknown', 'Not in your song list'],
  ['trusted', 'Probably right', 'Liked on Spotify and YouTube Music'],
  ['reviewed', 'Listened to before', 'Checked before you used this app'],
  ['kept', 'Kept', 'Change your mind about songs you kept'],
] as const

const STEPS = [
  ['Listen', 'Each record plays a short part of one song.'],
  ['Swipe', 'Right keeps the song. Left marks it for deletion.'],
  ['Check the list', 'Nothing is deleted until you look at the list and confirm.'],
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
  const [size, setSize] = useState(50)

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
    onOpen({ ...Object.fromEntries(form), size, sameTitle: form.has('sameTitle') })
  }

  const count = (group: string) => (group === 'kept' ? home.kept : (home.left[group] ?? 0))
  const first = count('new') + count('check') + count('other')
  const trusted = count('trusted')
  // The most important songs first. After them, the rest is still open.
  const open = first || trusted
  const next = Math.min(50, first + trusted)
  const beginner = !home.checked && !home.kept && !home.marked && !home.deleted && !home.session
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
          <div className="w-full max-w-56 lg:max-w-88">
            <Disc value={first ? home.checked : home.songs - trusted} max={first ? home.checked + first : home.songs} label="Songs checked">
              {open > 0 ? (
                <>
                  <b className="text-5xl font-bold tracking-tighter lg:text-6xl"><Count value={open} /></b>
                  <span className="text-sm font-medium">{open === 1 ? 'song' : 'songs'} {first ? 'to check' : 'left'}</span>
                </>
              ) : (
                <>
                  <Icon name="keep" className="size-16" draw />
                  <span className="font-semibold">All checked</span>
                </>
              )}
            </Disc>
          </div>
          <p className="max-w-80 text-center text-balance text-muted">
            {open > 0 ? `${time(open * home.secondsPerSong)} at your speed.` : 'You checked every song.'}
            {first > 0 && trusted > 0 && ` After that, ${trusted.toLocaleString('en')} songs that are probably right.`}
          </p>
        </div>
        <Stats>
          <Stat label="Library" value={home.songs} />
          <Stat label="Kept" value={home.kept} tone="keep" />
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
                {home.deletion.running ? 'Songs are being deleted now.' : `The deletion stopped with ${home.deletion.left} of ${home.deletion.total} songs left. ${home.deletion.problem ?? ''}`}
              </p>
              <Button onClick={onRun}>{home.deletion.running ? 'Show it' : 'Continue or cancel'}</Button>
            </Notice>
          )}
          {home.session ? (
            <Button
              kind="primary"
              className="grid min-h-18 place-content-center py-3 text-lg"
              // The button fills up from the left.
              style={{ backgroundImage: `linear-gradient(90deg, var(--color-later) ${(home.session.done / home.session.total) * 100}%, transparent 0)` }}
              onClick={() => onOpen()}
            >
              Continue swiping
              <span className="text-sm font-normal">
                {home.session.done} of {home.session.total} songs done
              </span>
            </Button>
          ) : (
            next > 0 && (
              <Button kind="primary" className="grid min-h-18 place-content-center py-3 text-lg" onClick={() => onOpen({})}>
                Start swiping
                <span className="text-sm font-normal">
                  {next} {next === 1 ? 'song' : 'songs'}
                  {first > 0 && trusted > 0 && ', new and doubtful ones first'}
                </span>
              </Button>
            )
          )}
          {beginner && (
            <ol className="mt-4 grid gap-4">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="flex items-center gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-raised font-semibold">
                    {i + 1}
                  </span>
                  <span className="text-muted">
                    <b className="block font-semibold text-paper">{title}</b>
                    {text}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {home.marked > 0 && (
            <div className="flex items-center justify-between gap-4 rounded-3xl bg-sleeve py-4 pr-4 pl-5">
              <p>
                <b className="block font-semibold text-remove">
                  {home.marked} {home.marked === 1 ? 'song' : 'songs'} marked
                </b>
                <span className="text-sm text-muted">{onPhone ? 'Check the list on your Mac.' : 'Not deleted yet.'}</span>
              </p>
              {!onPhone && (
                <Button className="shrink-0 font-semibold" onClick={onReview}>
                  Check the list
                </Button>
              )}
            </div>
          )}
        </div>

        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
            <Icon name="back" className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            Choose other songs
          </summary>
          <form onSubmit={start} className="grid gap-5 pt-3">
            {groups.length > 1 && (
              <fieldset className="grid min-w-0 gap-1">
                <legend className="mb-2 text-sm text-muted">Which songs?</legend>
                {groups.map(([value, label, hint]) => (
                  <label
                    key={value}
                    className="relative isolate flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 py-2 transition-colors has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-later"
                  >
                    {picked === value && <motion.span layoutId="picked" className="absolute inset-0 -z-1 rounded-2xl bg-paper" transition={spring} />}
                    <input className="absolute inset-0 cursor-pointer appearance-none outline-none" type="radio" name="group" value={value} checked={picked === value} onChange={() => setGroup(value)} />
                    <span>
                      <span className="block font-medium">{label}</span>
                      <span className="block text-sm opacity-70">{hint}</span>
                    </span>
                    <span className="text-sm tabular-nums opacity-70">{(value ? count(value) : first + trusted).toLocaleString('en')}</span>
                  </label>
                ))}
              </fieldset>
            )}
            <fieldset className="grid grid-cols-4 gap-2">
              <legend className="mb-2 text-sm text-muted">How many?</legend>
              {[20, 50, 100, 2000].map((n) => (
                <label
                  key={n}
                  className="relative isolate grid min-h-11 cursor-pointer place-items-center rounded-full bg-sleeve transition-colors has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-later"
                >
                  {size === n && <motion.span layoutId="size" className="absolute inset-0 -z-1 rounded-full bg-paper" transition={spring} />}
                  <input className="absolute inset-0 cursor-pointer appearance-none outline-none" type="radio" name="size" value={n} checked={size === n} onChange={() => setSize(n)} />
                  {n < 2000 ? n : home.songs > 2000 ? '2,000' : 'All'}
                </label>
              ))}
            </fieldset>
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
              Only titles that I have from different artists
            </label>
            <div className="grid gap-2">
              <Button className="min-h-14 font-semibold">Start with these songs</Button>
              {home.session && <p className="text-center text-sm text-muted">This replaces your open round. Your decisions stay.</p>}
            </div>
          </form>
        </details>

        {!onPhone && (
          <section>
            <h2 className="mb-1 text-2xl font-semibold tracking-tight">Settings</h2>
            <div className="divide-y divide-line">
              <div>
                <Switch
                  label="Swipe on your iPhone"
                  hint={home.phoneUrl ? 'On. Your iPhone can swipe, but not delete.' : 'Off. Turn it on to see a QR code.'}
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
                label="Allow deleting"
                hint={
                  home.realDeletion
                    ? '⚠ On. Marked songs can be deleted for good, after you confirm.'
                    : 'Off. You can only test. Nothing can be deleted.'
                }
                checked={home.realDeletion}
                risky
                disabled={busy}
                onChange={(realDeletion) => load('settings', { realDeletion })}
              />
              {home.deleted > 0 && (
                <button className="flex min-h-16 w-full items-center justify-between gap-4 py-3 text-left" onClick={onRun}>
                  <span>
                    Last test or deletion
                    <span className="block text-sm text-muted">The result, and where the backup is</span>
                  </span>
                  <Icon name="back" className="size-5 rotate-180 text-muted" />
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
