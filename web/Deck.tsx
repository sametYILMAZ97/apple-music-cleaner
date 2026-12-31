import { animate, AnimatePresence, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { Card as CardData, SessionView } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { api, message, onChange, onPhone } from './api.ts'
import { Disc } from './Disc.tsx'
import { Heap, type HeapRef } from './Heap.tsx'
import { Icon } from './Icon.tsx'
import { count } from './Review.tsx'
import { RETURN } from './physics.ts'
import { Rack, type RackRef } from './Sleeves.tsx'
import * as sound from './sound.ts'
import { LEAN, Related, SwipeRecord, type Lean, type Throw } from './SwipeRecord.tsx'
import { Bar, Button, calm, Ledge, Playing, spring, Stat, Stats } from './ui.tsx'

type Leaving = { key: number; card: CardData; decision: Decision; from: Throw; turn: number }

/** What the server will answer, so the next record never waits for it. */
function advance(s: SessionView, decision: Decision): SessionView {
  const [card, ...rest] = s.queue
  const last = { songId: card.id, decision }
  if (decision === 'later') return { ...s, last, queue: [...rest, card] }
  return { ...s, last, queue: rest, done: s.done + 1, removed: s.removed + (decision === 'remove' ? 1 : 0), marked: s.marked + (decision === 'remove' ? 1 : 0) }
}

/** Paints the cover without details. A CSS blur looks the same, but Safari calculates it again for every frame of the falling records. */
const soften = (src: string) => (canvas: HTMLCanvasElement | null) => {
  if (!canvas || canvas.dataset.src === src) return
  canvas.dataset.src = src
  const image = new Image()
  image.onload = () => {
    const c = canvas.getContext('2d')!
    canvas.width = canvas.height = 256
    c.imageSmoothingQuality = 'high'
    c.drawImage(image, 0, 0, 5, 5)
    // Bigger in small steps, or the five big pixels would show.
    for (let size = 5; size < 256; size *= 1.5) c.drawImage(canvas, 0, 0, size, size, 0, 0, size * 1.5, size * 1.5)
  }
  image.src = src
}

const TAUGHT = 'swipes-explained'
/** The column in the middle that stays free: as wide as the biggest record and a small margin. The rack uses the same number. */
const COLUMN = 560

const CHOICES = {
  remove: { label: 'Remove', hint: '←', size: 'size-18 text-2xl short:size-15', text: 'text-remove', fill: 'bg-remove' },
  later: { label: 'Later', hint: '↑', size: 'size-14 text-lg short:size-12', text: 'text-later', fill: 'bg-later' },
  keep: { label: 'Keep', hint: '→', size: 'size-18 text-2xl short:size-15', text: 'text-keep', fill: 'bg-keep' },
} as const

/** Fills up while a card is dragged towards this decision. */
function Choice({ decision, lean, onClick }: { decision: Decision; lean: MotionValue<number>; onClick: () => void }) {
  const { label, hint, size, text, fill } = CHOICES[decision]
  const scale = useTransform(lean, [0, 1], [1, 1.14])
  return (
    <Button kind="bare" className="min-w-16 rounded-2xl text-sm" onClick={onClick}>
      <motion.span style={{ scale }} className={`relative mx-auto mb-1.5 grid place-items-center rounded-full bg-sleeve ${size} ${text}`}>
        <Icon name={decision} />
        <motion.span style={{ opacity: lean }} className={`absolute inset-0 grid place-items-center rounded-full text-ink ${fill}`}>
          <Icon name={decision} />
        </motion.span>
      </motion.span>
      {label} <Key>{hint}</Key>
    </Button>
  )
}

const PLAYER = 'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-sleeve/70 px-2 whitespace-nowrap'
const Key = ({ children }: { children: string }) => <kbd className="font-sans text-xs text-muted touch:hidden">{children}</kbd>

export function Deck({ first, onExit, onReview }: { first: SessionView; onExit: () => void; onReview: () => void }) {
  const [session, setSession] = useState(first)
  const [leaving, setLeaving] = useState<Leaving[]>([])
  const [returning, setReturning] = useState<{ decision: Decision; waits: boolean } | null>(null)
  const [round, setRound] = useState(0)
  const [error, setError] = useState('')
  const [taught, setTaught] = useState(() => !!localStorage.getItem(TAUGHT))
  const now = sound.useSound()
  const pull = useMotionValue(0)
  const turn = useMotionValue(0)
  const heap = useRef<HeapRef>(null)
  const rack = useRef<RackRef>(null)
  const record = useRef<HTMLDivElement>(null)
  const lean = { remove: useMotionValue(0), keep: useMotionValue(0), later: useMotionValue(0) }
  const requests = useRef<Promise<unknown>>(Promise.resolve())
  const waiting = useRef(0)
  const nextKey = useRef(0)
  /** True when the other device brought up this card. Only the device I swipe on plays by itself. */
  const quiet = useRef(false)
  const missed = useRef(false)
  const saved = useRef(first)
  const card: CardData | undefined = session.queue[0]
  const top = useRef(card?.id)
  top.current = card?.id

  /** Sends requests in order. Only the last answer is shown, older ones are out of date. */
  function sync(path: string, body?: object, onAnswer?: (answer: SessionView) => void) {
    waiting.current++
    requests.current = requests.current.then(async () => {
      let answer: SessionView | undefined
      try {
        answer = await api<SessionView>(path, body)
        setError('')
      } catch (err) {
        setError(message(err))
        answer = await api<SessionView>('session').catch(() => undefined)
      }
      if (answer) saved.current = answer
      if (--waiting.current > 0) return
      // No connection: bring back the cards whose swipe was not saved.
      if (!answer) return setSession(saved.current)
      onAnswer?.(answer)
      setSession(answer)
      if (missed.current) {
        missed.current = false
        refetch()
      }
    })
  }

  function refetch() {
    sync('session', undefined, (answer) => {
      if (answer.queue[0]?.id !== top.current) quiet.current = true
    })
  }

  function onLean({ decision, strength }: Lean) {
    pull.set(strength)
    for (const d of ['remove', 'keep', 'later'] as const) {
      lean[d].stop()
      lean[d].set(d === decision ? strength : 0)
    }
  }

  function learned() {
    localStorage.setItem(TAUGHT, '1')
    setTaught(true)
  }

  /** Another round with the same choice. */
  function more() {
    sound.unlock()
    quiet.current = false
    setReturning(null)
    setRound((r) => r + 1)
    sync('session', { again: true })
  }

  /** Throws the record on the heap or into the rack. False when it has to leave in another way. */
  function throwAway({ id, clip }: CardData, decision: Decision, from: Throw) {
    if (decision === 'later' || !record.current) return false
    const box = record.current.getBoundingClientRect()
    const thrown = {
      id,
      art: clip?.artworkUrl,
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      size: record.current.offsetWidth,
      // It leans while it is dragged.
      turn: turn.get() + from.x / LEAN,
    }
    if (decision === 'keep') return rack.current!.put({ ...thrown, speed: Math.hypot(from.vx, from.vy) })
    const home = { x: thrown.x - from.x, y: thrown.y - from.y }
    // It leaves whole, also after a click or a key. It breaks where it hits the heap.
    heap.current!.drop({ ...thrown, thrown: { x: from.vx, y: from.vy }, home })
    return true
  }

  function decide(decision: Decision, from: Throw = { x: 0, y: 0, vx: 0, vy: 0 }) {
    if (!card) return
    if (!taught) learned()
    quiet.current = false
    sound.stop()
    // Also answers a click or a key with a short flash.
    for (const d of ['remove', 'keep', 'later'] as const) lean[d].jump(d === decision && !calm() ? 1 : 0)
    animate(lean[decision], 0, { duration: 0.35, delay: 0.1 })
    setReturning(null)
    const key = nextKey.current++
    if (!throwAway(card, decision, from)) setLeaving((l) => [...l, { key, card, decision, from, turn: turn.get() }])
    turn.jump(0)
    if (decision === 'later') setRound((r) => r + 1)
    setSession(advance(session, decision))
    sync('decide', { songId: card.id, decision })
  }

  function undo() {
    if (!session.last) return
    sound.stop()
    // Not twice on the screen, when it is still flying away.
    setLeaving([])
    const { songId, decision } = session.last
    sync('undo', { songId }, () => {
      quiet.current = false
      rack.current?.take(songId)
      // With reduced motion they are back at once.
      const waits = !!heap.current?.recall(songId) && !calm()
      // The pieces come back upright.
      if (waits) turn.jump(0)
      setReturning({ decision: decision as Decision, waits })
      setRound((r) => r + 1)
    })
  }

  const togglePlay = () => card && sound.toggle(card)
  const playFull = () => card && sound.playFull(card.id)

  const shortcuts: Record<string, () => void> = {
    ArrowLeft: () => decide('remove'),
    ArrowRight: () => decide('keep'),
    ArrowUp: () => decide('later'),
    z: undo,
    // Otherwise Space must press the focused button.
    ...(card && taught && { ' ': togglePlay }),
    f: sound.skip,
    p: playFull,
    Escape: onExit,
  }
  const latest = useRef(shortcuts)
  latest.current = shortcuts

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const command = e.metaKey || e.ctrlKey
      if (e.altKey || e.shiftKey || (command && key !== 'z') || !latest.current[key]) return
      // Also stops Space from pressing the button that was clicked last.
      e.preventDefault()
      if (!e.repeat) latest.current[key]()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const cardKey = card && `${card.id}-${round}`
  useEffect(() => {
    if (quiet.current) sound.stop()
    else if (card) void sound.play(card)
  }, [cardKey])

  // While my own request is open, the message is most likely about that one. Look again after its answer.
  useEffect(() => onChange(() => (waiting.current ? (missed.current = true) : refetch())), [])
  useEffect(() => sound.stop, [])

  // Previews and artwork are found while I swipe, so ask again until the next cards have them.
  useEffect(() => {
    if (session.queue.slice(0, 10).every((c) => c.clip)) return
    const timer = setTimeout(() => sync('session'), 2000)
    return () => clearTimeout(timer)
  }, [session])

  const next = session.queue[1]
  const playing = now.playing && now.songId === card?.id
  // Slow, so the artwork stays easy to see. When the music stops, the record turns back upright.
  useEffect(() => {
    if (calm()) return
    const at = turn.get()
    if (playing) return animate(turn, at + 360, { duration: 9, ease: 'linear', repeat: Infinity, delay: returning?.waits ? RETURN / 60 : 0 }).stop
    return animate(turn, Math.round(at / 360) * 360, spring).stop
  }, [playing, cardKey])

  const glow = card?.clip?.artworkUrl?.replace('600x600bb', '120x120bb')
  return (
    // A turning or flying record must not make the page wider.
    <div className="h-dvh overflow-clip">
    <main className="mx-auto flex h-full max-w-[29rem] touch-none flex-col gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] select-none min-[1000px]:pb-12 [-webkit-touch-callout:none]">
      <AnimatePresence>
        {glow && (
          <motion.canvas
            key={glow}
            ref={soften(glow)}
            className="pointer-events-none fixed inset-0 -z-1 size-full object-cover"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.38 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
          />
        )}
      </AnimatePresence>
      <Heap ref={heap} gap={COLUMN} className="fixed inset-x-0 top-0 z-3 h-full w-full min-[1000px]:h-[calc(100%-2rem)]" />
      <Ledge className="fixed inset-x-0 bottom-5 z-2 max-[1000px]:hidden" />
      <Rack ref={rack} kept={session.done - session.removed} />
      <header className="flex items-center justify-between gap-4 text-center">
        <Button kind="round" onClick={onExit} aria-label="Back to the start page. Your place is saved." title="Back (Esc). Your place is saved.">
          <Icon name="back" />
        </Button>
        <p className="font-semibold tabular-nums">{card ? `${session.done + 1} of ${session.total}` : `${session.done} done`}</p>
        <motion.button
          key={session.marked}
          className={`flex min-h-12 items-center gap-1.5 rounded-full bg-raised/80 px-4 text-sm disabled:pointer-events-none ${session.marked ? '' : 'invisible'}`}
          initial={{ scale: 1.12 }}
          animate={{ scale: 1 }}
          transition={spring}
          onClick={onReview}
          disabled={onPhone}
          title="Check the marked songs"
        >
          <b className="font-semibold text-remove tabular-nums">{session.marked}</b> marked
          {!onPhone && <Icon name="back" className="-mr-1 size-3.5 rotate-180 text-muted" />}
        </motion.button>
      </header>
      <Bar value={session.done} max={session.total} label="Session progress" className="bg-white/15" />

      <motion.div
        className="relative min-h-0 flex-1"
        initial={{ y: 70, scale: 0.9 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: 'spring', bounce: 0.15, duration: 0.55 }}
      >
        {card && (
          <div className="flex h-full flex-col gap-2">
            {/* As big as the height allows. It may be wider than the buttons below, but not as wide as the free column. */}
            <div className="flex min-h-0 flex-1 items-center justify-center @container-size">
              <div className="relative size-[min(100cqh,100vw-2rem,33rem)] shrink-0">
                {next && <SwipeRecord key={`${next.id}-${round}`} card={next} role="next" pull={pull} />}
                <SwipeRecord key={cardKey} card={card} role="top" enterFrom={returning?.waits ? null : returning?.decision} waits={returning?.waits} pull={pull} turn={turn} record={record} onLean={onLean} onDecide={decide} />
                {leaving.map((l) => (
                  <SwipeRecord
                    key={`leaving-${l.key}`}
                    card={l.card}
                    role="leaving"
                    leave={l}
                    turn={l.turn}
                    pull={pull}
                    onGone={() => setLeaving((list) => list.filter((x) => x !== l))}
                  />
                ))}
              </div>
            </div>
            {/* Always the same height, so the records stay in one place. */}
            <div key={card.id} className="h-11 shrink-0 snap-y overflow-y-auto px-1 *:*:snap-start">
              <Related card={card} />
            </div>
          </div>
        )}
        {card && !taught && (
          <motion.div
            className="absolute inset-0 z-4 grid place-content-center justify-items-center gap-6 rounded-4xl bg-ink/88 p-6 text-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
          >
            <h1 className="text-2xl font-bold tracking-tight">Throw the record</h1>
            <ul className="grid gap-4 text-left">
              {(
                [
                  ['remove', 'Left', 'Mark for deletion', 'bg-remove'],
                  ['keep', 'Right', 'Keep the song', 'bg-keep'],
                  ['later', 'Up', 'Decide later in this round', 'bg-later'],
                ] as const
              ).map(([icon, way, text, color]) => (
                <li key={icon} className="flex items-center gap-4">
                  <span className={`grid size-12 place-items-center rounded-full text-ink ${color}`}>
                    <Icon name={icon} />
                  </span>
                  <span>
                    <b className="block font-semibold">{way}</b>
                    {text}
                  </span>
                </li>
              ))}
            </ul>
            <p className="max-w-64 text-sm text-paper/75">You can also use the buttons{onPhone ? '' : ' or the arrow keys'}. Swiping deletes nothing, and you can undo.</p>
            <Button kind="primary" onClick={learned}>
              Got it
            </Button>
          </motion.div>
        )}
        {!card && (
          <div className="grid h-full place-content-center justify-items-center gap-5 text-center">
            <div className="w-56 short:w-40">
              <Disc value={session.done} max={session.total} label="Songs decided">
                <Icon name="keep" className="size-16 short:size-12" draw />
              </Disc>
            </div>
            <h1 className="text-3xl font-bold tracking-tight">Round finished</h1>
            <Stats className="text-left">
              <Stat label="Kept" value={session.done - session.removed} tone="keep" />
              <Stat label="Removed" value={session.removed} tone="remove" />
            </Stats>
            <div className="grid w-72 gap-3">
              {session.more > 0 && (
                <Button kind="primary" onClick={more}>
                  Next {count(session.more)}
                </Button>
              )}
              {!onPhone && session.marked > 0 && (
                <Button kind={session.more ? 'quiet' : 'primary'} className="min-h-14 font-semibold" onClick={onReview}>
                  Check {session.marked} marked {session.marked === 1 ? 'song' : 'songs'}
                </Button>
              )}
              <Button kind={session.more || (!onPhone && session.marked) ? 'bare' : 'primary'} className="min-h-12" onClick={onExit}>
                Back to the start page
              </Button>
            </div>
            <p className="max-w-80 text-sm text-paper/75">
              {session.marked
                ? `Nothing is deleted yet. ${onPhone ? 'Check the marked songs on your Mac.' : 'You can stop here and check the list later.'}`
                : 'No songs are marked for deletion.'}
            </p>
          </div>
        )}
      </motion.div>

      {card && (
        <div className="mt-2 grid gap-2">
          <p className="flex min-h-5 items-center justify-center gap-2 text-center text-sm text-paper/75" role="status">
            {now.note && now.playing && <Playing />}
            {now.note && `${now.songId === card.id ? '' : 'Other song: '}${now.note}`}
          </p>
          <div className="flex justify-center gap-2 text-sm">
            <Button kind="bare" className={PLAYER} onClick={togglePlay}>
              <Icon name={playing ? 'pause' : 'play'} className="size-4.5" /> {playing ? 'Pause' : 'Play'} <Key>Space</Key>
            </Button>
            <Button kind="bare" className={PLAYER} onClick={sound.skip} disabled={!now.source} aria-label="15 seconds forward">
              <Icon name="forward" className="size-4.5" /> 15 s <Key>F</Key>
            </Button>
            <Button kind="bare" className={PLAYER} onClick={playFull} title={onPhone ? 'Plays in Music on your Mac' : 'Plays in Music'}>
              <Icon name="music" className="size-4.5" /> Full song <Key>P</Key>
            </Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-center text-warn">{error}</p>}

      <div className="flex items-end justify-between px-2">
        <Button kind="bare" className="min-w-12 rounded-2xl text-sm" onClick={undo} disabled={!session.last}>
          <span className="mx-auto mb-1.5 grid size-12 place-items-center rounded-full bg-sleeve text-lg">
            <Icon name="undo" />
          </span>
          Undo <Key>Z</Key>
        </Button>
        {card && (['remove', 'later', 'keep'] as const).map((d) => <Choice key={d} decision={d} lean={lean[d]} onClick={() => decide(d)} />)}
      </div>
    </main>
    </div>
  )
}
