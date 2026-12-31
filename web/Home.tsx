import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { HomeView } from '../server/app.ts'
import { renderSVG } from 'uqr'
import { api, message, onChange, onPhone } from './api.ts'
import { MOST, Sleeve } from './Sleeves.tsx'
import { Icon } from './Icon.tsx'
import { Turntable } from './Turntable.tsx'
import { Button, control, Count, Empty, field, Ledge, Notice, spring, Stat, Stats } from './ui.tsx'

/** The groups come from the optional song list. */
const GROUPS = [
  ['', 'Recommended', 'New and doubtful songs first'],
  ['new', 'New', 'Added last, not checked yet'],
  ['check', 'Doubtful', 'Liked on one service only, or on none'],
  ['other', 'Unknown', 'Not in your song list'],
  ['trusted', 'Probably right', 'Liked on Spotify and YouTube Music'],
  ['reviewed', 'Heard before', 'Checked before you used this app'],
  ['kept', 'Kept', 'Change your mind about songs you kept'],
] as const

const STEPS = [
  ['Listen', 'Each record plays a short part of one song.'],
  ['Swipe', 'Right keeps the song. Left marks it for deletion.'],
  ['Check the list', 'Nothing is deleted until you look at the list and confirm.'],
] as const

/** The colours of the albums, as hues, and one plain shape for each cover. */
const COLOURS = [285, 25, 160, 55, 215, 340, 110]
const SHAPES = [
  'M100 38A62 62 0 0 0 38 100H100z',
  'M0 100V56L44 100zM0 44V0L100 100H56z',
  'M50 22A28 28 0 1 1 49.9 22zM50 36A14 14 0 1 0 50.1 36z',
  'M0 62H100V74H0zM0 80H100V86H0zM0 92H100V95H0z',
  'M100 0V100H62A62 62 0 0 0 100 0z',
  'M22 100A40 40 0 0 1 102 100z',
  'M100 100H40L100 40z',
]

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

  const hint = groups.find(([value]) => value === picked)?.[2]

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-[84rem] lg:gap-5 lg:px-10 lg:pt-5 2xl:max-w-[100rem]">
        <header className="flex items-baseline justify-between gap-4">
          <h1 className="text-xl font-bold tracking-tight">Keep or remove</h1>
          <p className="text-sm text-muted max-lg:hidden">Your Apple Music library, one record at a time</p>
        </header>

        <div className="my-auto grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-center lg:gap-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(24rem,1fr)_20rem] xl:gap-12">
          {/* As big as its column, but a low window keeps it small enough for the albums below to stay in view. */}
          <div className="mx-auto w-full xl:max-w-[max(24rem,58vh)]">
          <Turntable value={first ? home.checked : home.songs - trusted} max={first ? home.checked + first : home.songs} label="Songs checked">
            {open > 0 ? (
              <>
                <b className={`self-end font-display font-extrabold tracking-tighter ${open > 999 ? 'text-[clamp(1.5rem,2.6vw,2.2rem)]' : 'text-[clamp(1.75rem,3.3vw,2.8rem)]'}`}><Count value={open} /></b>
                <span className="row-start-3 pt-1 text-[clamp(0.7rem,1vw,0.875rem)] font-semibold">{open === 1 ? 'song' : 'songs'} {first ? 'to check' : 'left'}</span>
              </>
            ) : (
              <>
                <Icon name="keep" className="size-12 self-end" draw />
                <span className="row-start-3 pt-1 text-sm font-semibold">All checked</span>
              </>
            )}
          </Turntable>
          </div>

          <section className="grid gap-6">
            <div className="grid gap-2">
              <h2 className="text-4xl leading-[1.05] font-bold tracking-tight text-balance xl:text-5xl">
                {open > 0 ? `${time(open * home.secondsPerSong)} of listening left.` : 'You checked every song.'}
              </h2>
              <p className="text-lg text-muted text-balance">
                {open > 0 ? `${open.toLocaleString('en')} ${open === 1 ? 'song' : 'songs'} at your speed.` : 'Pick an album below to look at songs again.'}
                {first > 0 && trusted > 0 && ` After that, ${trusted.toLocaleString('en')} songs that are probably right.`}
              </p>
            </div>
            <div className="grid max-w-md gap-3 empty:hidden">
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
                  className="grid min-h-18 place-content-center py-3 font-display text-xl"
                  // The button fills up from the left.
                  style={{ backgroundImage: `linear-gradient(90deg, var(--color-later) ${(home.session.done / home.session.total) * 100}%, transparent 0)` }}
                  onClick={() => onOpen()}
                >
                  Continue swiping
                  <span className="font-sans text-sm font-normal">
                    {home.session.done} of {home.session.total} songs done
                  </span>
                </Button>
              ) : (
                next > 0 && (
                  <Button kind="primary" className="grid min-h-18 place-content-center py-3 font-display text-xl" onClick={() => onOpen({})}>
                    Start swiping
                    <span className="font-sans text-sm font-normal">
                      {next} {next === 1 ? 'song' : 'songs'}
                      {first > 0 && trusted > 0 && ', new and doubtful ones first'}
                    </span>
                  </Button>
                )
              )}
              {home.marked > 0 && (
                <div className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 pr-4 pl-5">
                  <p className="min-w-36 flex-1">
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
            <Stats className="max-w-md">
              <Stat label="Library" value={home.songs} />
              <Stat label="Kept" value={home.kept} tone="keep" />
              <Stat label="Deleted" value={home.deleted} />
            </Stats>
          </section>

          <div className="grid gap-6 lg:col-span-2 lg:grid-cols-2 lg:items-start xl:col-span-1 xl:grid-cols-1 xl:self-start">
            {beginner && (
              <ol className="grid gap-3 xl:order-last">
                {STEPS.map(([title, text], i) => (
                  <li key={title} className="flex items-center gap-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-raised font-display text-lg font-bold">{i + 1}</span>
                    <span className="text-sm text-muted">
                      <b className="block text-base font-semibold text-paper">{title}</b>
                      {text}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {!onPhone && (
              <section className="panel px-5 pt-4 pb-2">
                <h2 className="text-lg font-bold tracking-tight">Settings</h2>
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
                        <div className="grid gap-3 pt-1 pb-5 text-sm">
                          <img
                            className="size-40 rounded-2xl bg-white"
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
        </div>

        {/* The other way to start: take an album from the ledge. */}
        <form onSubmit={start} className="grid grid-cols-[minmax(0,1fr)]">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Or pick an album</h2>
              <p className="text-muted">{hint}</p>
            </div>
            <div className="flex flex-wrap items-end gap-3 text-sm text-muted">
              <fieldset>
                <legend className="mb-2">How many?</legend>
                <div className={`flex p-1 ${control}`}>
                  {[20, 50, 100, 2000].map((n) => (
                    <label
                      key={n}
                      className="relative isolate grid min-w-13 cursor-pointer place-items-center rounded-full px-3 transition-colors has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-later"
                    >
                      {size === n && <motion.span layoutId="size" className="absolute inset-0 -z-1 rounded-full bg-paper" transition={spring} />}
                      <input className="absolute inset-0 cursor-pointer appearance-none outline-none" type="radio" name="size" value={n} checked={size === n} onChange={() => setSize(n)} />
                      {n < 2000 ? n : home.songs > 2000 ? '2,000' : 'All'}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="grid w-44 gap-2">
                Artist
                <input className={field} name="artist" list="artists" placeholder="All artists" autoComplete="off" />
                <datalist id="artists">
                  {home.artists.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </label>
              <label className="grid w-40 gap-2">
                Genre
                {/* Without its own arrow, Safari draws its small system menu. */}
                <span className="relative">
                  <select className={`${field} cursor-pointer appearance-none pr-11`} name="genre">
                    <option value="">All genres</option>
                    {home.genres.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <Icon name="back" className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 -rotate-90 text-muted" />
                </span>
              </label>
              <label className={`flex w-52 cursor-pointer items-center gap-3 pr-5 pl-3 text-sm! leading-tight has-focus-visible:outline-3 has-focus-visible:outline-later ${control}`}>
                <input className="peer sr-only" name="sameTitle" type="checkbox" />
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-room text-ink ring-1 ring-white/25 transition-colors peer-checked:bg-later peer-checked:ring-0 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100">
                  <Icon name="keep" className="size-4 stroke-3" />
                </span>
                Only titles I have from different artists
              </label>
              <Button className="font-semibold text-paper">Start with these songs</Button>
            </div>
          </div>
          {home.session && <p className="pt-2 text-sm text-muted xl:text-right">Starting with an album replaces your open round. Your decisions stay.</p>}
          {/* One album per group of songs, face out on the ledge. More songs, more sleeves behind it. Room above for those, and for the one that is lifted. */}
          <fieldset className="-mx-5 flex min-w-0 items-end gap-5 overflow-x-auto px-5 pt-16 lg:-mx-2 lg:px-2">
            <legend className="sr-only">Which songs?</legend>
            {groups.map(([value, label, about], i) => {
              const songs = value ? count(value) : first + trusted
              const sleeves = Math.min(MOST, Math.ceil(Math.log2(songs + 2)))
              const on = picked === value
              return (
                <label key={value} className="relative w-36 shrink-0 cursor-pointer lg:w-40" title={about}>
                  <input className="peer absolute inset-0 z-1 cursor-pointer appearance-none rounded-sm outline-offset-4" type="radio" name="group" value={value} checked={on} onChange={() => setGroup(value)} />
                  <div className={`relative aspect-square transition duration-300 motion-reduce:transition-none ${on ? '-translate-y-2.5' : 'brightness-75 peer-hover:brightness-95'}`}>
                    {Array.from({ length: sleeves }, (_, n) => {
                      const places = sleeves - 1 - n
                      const colour = COLOURS[i % COLOURS.length] + places * 23
                      return places ? (
                        <Sleeve key={n} colour={colour} places={places} />
                      ) : (
                        <Sleeve key={n} colour={colour} places={0}>
                          {/* The cover: a plain shape, the name, and the number of songs as the title. */}
                          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full fill-white/14" aria-hidden>
                            <path d={SHAPES[i % SHAPES.length]} />
                          </svg>
                          <span className="absolute inset-x-[9%] top-[8%] font-display text-[0.95rem] leading-[1.1] font-bold tracking-tight text-balance">{label}</span>
                          <span className="absolute inset-x-[9%] bottom-[5%] flex items-baseline gap-1.5 text-xs font-medium">
                            <b className="font-display text-[2.5rem] leading-none font-extrabold tracking-tighter tabular-nums">{songs.toLocaleString('en')}</b>
                            {songs === 1 ? 'song' : 'songs'}
                          </span>
                        </Sleeve>
                      )
                    })}
                    {on && <span className="absolute -inset-1.5 rounded-md ring-2 ring-later" />}
                  </div>
                </label>
              )
            })}
          </fieldset>
        </form>
      </main>
      <Ledge className="mb-6" />
    </div>
  )
}
