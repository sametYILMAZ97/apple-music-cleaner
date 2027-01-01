import { animate, motion, useMotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { Card as CardData, SessionView } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { api, message, onChange, onPhone } from './api.ts'
import { Band, Page, Sheet, Strip, Strips, Zone } from './Band.tsx'
import { Control, Key, usePress, type Look } from './Control.tsx'
import type { HeapRef } from './Heap.tsx'
import { KeptZone, type KeptRef, type Seen } from './KeptZone.tsx'
import { number, songs, songWord } from './measure.ts'
import { RETURN } from './physics.ts'
import { RedZone } from './RedZone.tsx'
import { CountRuler, RoundRuler } from './Rulers.tsx'
import * as sound from './sound.ts'
import { LEAN, SwipeRecord, type Lean, type Throw } from './SwipeRecord.tsx'
import { SwipeRow, type Deed } from './SwipeRow.tsx'
import { advance, landed, markedLine } from './SwipeState.ts'
import { SwipeLine, SwipeText } from './SwipeText.tsx'
import { SwipeTime } from './SwipeTime.tsx'
import { calm, cls, spring } from './ui.tsx'

type Leaving = { key: number; card: CardData; decision: Decision; from: Throw; turn: number }
type Returning = { decision: Decision; waits: boolean; seen: Seen | null }

const TAUGHT = 'swipes-explained'
const REST: Throw = { x: 0, y: 0, vx: 0, vy: 0 }
/** A record lands long before this. Only for a zone that closes while the record is in the air. */
const LATEST = 4000

/** The round is over: what happens now, and where to go. The counts stand in the side zones. */
function Finished({ session, onMore, onReview, onExit }: { session: SessionView; onMore: () => void; onReview: () => void; onExit: () => void }) {
  const check = !onPhone && session.marked > 0
  return (
    <div className="sw-end">
      <h1 className="poster">Round finished</h1>
      <p>
        {session.marked
          ? `Nothing is deleted yet. ${onPhone ? 'Check the marked songs on your Mac.' : 'You can stop here and check the list later.'}`
          : 'No songs are marked for deletion.'}
      </p>
      <div>
        {session.more > 0 && <Control tone="ink" end="right" onClick={onMore}>Next {songs(session.more)}</Control>}
        {check && <Control tone={session.more ? undefined : 'ink'} end="right" onClick={onReview}>Check {number(session.marked)} marked {songWord(session.marked)}</Control>}
        <Control tone={session.more || check ? undefined : 'ink'} end="right" onClick={onExit}>Back to the start page</Control>
      </div>
    </div>
  )
}

const WAYS = [
  ['left', 'Left', 'Mark for deletion'],
  ['right', 'Right', 'Keep the song'],
  ['up', 'Up', 'Decide later in this round'],
] as const

export function Deck({ first, onExit, onReview }: { first: SessionView; onExit: () => void; onReview: () => void }) {
  const [session, setSession] = useState(first)
  const [leaving, setLeaving] = useState<Leaving[]>([])
  const [returning, setReturning] = useState<Returning | null>(null)
  const [round, setRound] = useState(0)
  /** Goes up with a new round. It has a new heap, or the old records would come back and fly away. */
  const [rounds, setRounds] = useState(0)
  const [error, setError] = useState('')
  const [taught, setTaught] = useState(() => !!localStorage.getItem(TAUGHT))
  /** Records that fly to a zone. They are decided, but the counts wait until they land. */
  const [air, setAir] = useState<ReadonlySet<string>>(new Set())
  /** The control of the decision the record leans to. */
  const [lean, setLean] = useState<{ deed: Decision; look: Look } | null>(null)
  const [down, press] = usePress<Deed>()
  const now = sound.useSound()
  const pull = useMotionValue(0)
  const turn = useMotionValue(0)
  const heap = useRef<HeapRef>(null)
  const kept = useRef<KeptRef>(null)
  /** The record on top, with its lean. */
  const record = useRef<HTMLDivElement>(null)
  /** The place of the record. It is also there when the round is finished, so Undo knows where the pieces must go. */
  const spot = useRef<HTMLDivElement>(null)
  const requests = useRef<Promise<unknown>>(Promise.resolve())
  const waiting = useRef(0)
  /** An undo has no answer yet. The song on top is not the one I will see, so nothing is decided until then. */
  const undoing = useRef(false)
  /** A key or a click for the song that is on its way back. It counts when the song is there. */
  const early = useRef<Decision | null>(null)
  const nextKey = useRef(0)
  /** True when the other device brought up this card. Only the device I swipe on plays by itself. */
  const quiet = useRef(false)
  const missed = useRef(false)
  const saved = useRef(first)
  const card: CardData | undefined = session.queue[0]
  const top = useRef(card?.id)
  top.current = card?.id

  /** Sends requests in order. Only the last answer is shown, older ones are out of date. `worked`: the server did not refuse it. */
  function sync(path: string, body?: object, onAnswer?: (answer: SessionView, worked: boolean) => void) {
    waiting.current++
    requests.current = requests.current.then(async () => {
      let answer: SessionView | undefined
      let worked = false
      try {
        answer = await api<SessionView>(path, body)
        worked = true
        setError('')
      } catch (err) {
        setError(message(err))
        answer = await api<SessionView>('session').catch(() => undefined)
      }
      if (answer) saved.current = answer
      if (--waiting.current > 0) return
      // No connection: bring back the cards whose swipe was not saved.
      if (!answer) return setSession(saved.current)
      onAnswer?.(answer, worked)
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
    // A spring that settles passes the middle a little. That is no decision.
    const look: Look | null = strength >= 1 ? 'pressed' : strength > 0.15 ? 'hover' : null
    setLean((old) => (!look ? null : old?.deed === decision && old.look === look ? old : { deed: decision, look }))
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
    sync('session', { again: true }, (_, worked) => worked && setRounds((r) => r + 1))
  }

  const land = (id: string) => setAir((old) => (old.has(id) ? new Set([...old].filter((x) => x !== id)) : old))

  /** Throws the record on the heap or to the kept ones. False when it has to leave in another way. */
  function throwAway({ id, clip }: CardData, decision: Decision, from: Throw) {
    if (decision === 'later' || !record.current) return false
    const box = record.current.getBoundingClientRect()
    const home = spot.current!.getBoundingClientRect()
    const middle = { x: home.x + home.width / 2, y: home.y + home.height / 2 }
    // From its real place, not from the hand: after Undo it may still be on its way back.
    const lean = calm() ? 0 : (box.x + box.width / 2 - middle.x) / LEAN
    // The box of a record that leans is wider than the record. It may also still be on its way up to full size.
    const angle = (Math.abs(lean) * Math.PI) / 180
    const thrown = {
      id,
      art: clip?.artworkUrl,
      colour: clip?.colour,
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      size: box.width / (Math.abs(Math.cos(angle)) + Math.sin(angle)),
      turn: turn.get() + lean,
    }
    // Before the throw: with reduced motion it lands at once.
    setAir((old) => new Set(old).add(id))
    const gone =
      decision === 'keep'
        ? kept.current!.put(thrown)
        : // It leaves whole, also after a click or a key. It breaks where it hits the heap.
          heap.current!.drop({ ...thrown, thrown: { x: from.vx, y: from.vy }, home: middle })
    if (gone) setTimeout(() => land(id), LATEST)
    else land(id)
    return gone
  }

  /** False when nothing is decided now. Then the record goes back to its place. */
  function decide(decision: Decision, from: Throw = REST) {
    if (undoing.current) {
      // A dragged record is the wrong song, so only a key or a click waits.
      if (from === REST) early.current = decision
      return false
    }
    if (!card) return false
    if (!taught) learned()
    quiet.current = false
    sound.stop()
    setLean(null)
    setReturning(null)
    const key = nextKey.current++
    if (!throwAway(card, decision, from)) setLeaving((l) => [...l, { key, card, decision, from, turn: turn.get() }])
    turn.jump(0)
    pull.jump(0)
    if (decision === 'later') setRound((r) => r + 1)
    setSession(advance(session, decision))
    sync('decide', { songId: card.id, decision })
    return true
  }

  function undo() {
    if (!session.last || undoing.current) return
    undoing.current = true
    early.current = null
    let back = false
    sound.stop()
    // Not twice on the screen, when it is still flying away.
    setLeaving([])
    const { songId, decision } = session.last
    sync('undo', { songId }, (_, worked) => {
      // Refused, or I left the page before the answer.
      if (!worked || !spot.current) return
      back = true
      quiet.current = false
      const at = spot.current.getBoundingClientRect()
      const seen = kept.current!.take(songId)
      // With reduced motion they are back at once.
      const waits = heap.current!.recall(songId, { x: at.x + at.width / 2, y: at.y + at.height / 2, size: at.width }) && !calm()
      // The pieces come back upright. A kept record comes back with the angle it had there.
      turn.jump(seen && !calm() ? seen.turn - (seen.x - at.x - at.width / 2) / LEAN : 0)
      land(songId)
      setReturning({ decision: decision as Decision, waits, seen })
      setRound((r) => r + 1)
    })
    // Also after an error, and when a later request is waiting.
    void requests.current.then(() => {
      undoing.current = false
      if (!back) early.current = null
    })
  }
  // The song is back on top: now the early key counts.
  useEffect(() => {
    const decision = early.current
    if (!decision || undoing.current) return
    early.current = null
    decide(decision)
  }, [session])

  const deeds: Record<Deed, () => void> = {
    remove: () => decide('remove'),
    keep: () => decide('keep'),
    later: () => decide('later'),
    undo,
    play: () => card && sound.toggle(card),
    skip: sound.skip,
    full: () => card && sound.playFull(card.id),
  }
  const help = !!card && !taught
  // Under the sheet of the first use no key works.
  const keys: Record<string, Deed> = help ? {} : { ArrowLeft: 'remove', ArrowRight: 'keep', ArrowUp: 'later', z: 'undo', f: 'skip', p: 'full', ...(card && { ' ': 'play' as const }) }
  const latest = useRef<(key: string, repeat: boolean) => boolean>(() => false)
  latest.current = (key, repeat) => {
    if (key === 'Escape' && !help) {
      if (!repeat) onExit()
      return true
    }
    const deed = keys[key]
    if (!deed) return false
    if (!repeat) {
      press(deed)
      deeds[deed]()
    }
    return true
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const command = e.metaKey || e.ctrlKey
      if (e.altKey || e.shiftKey || (command && key !== 'z')) return
      // Also stops Space from pressing the button that was clicked last.
      if (latest.current(key, e.repeat)) e.preventDefault()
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

  const shown = landed(session, air)
  const other = now.playing && !playing ? now.songId : null
  const look = (deed: Deed): Look | undefined => (down === deed ? 'pressed' : lean?.deed === deed ? lean.look : undefined)
  const ruler = (className: string) => <RoundRuler marks={shown.marks} className={className} />

  return (
    <Page kind="swipe" colour={card?.clip?.colour ?? null} className="touch-none select-none [-webkit-touch-callout:none]">
      <Band esc onBack={onExit}>
        <p className="sw-where">
          <b>{number(card ? session.done + 1 : session.done)}</b> of {number(session.total)}
        </p>
        {ruler('flex-1 max-lg:hidden')}
        {/* One column has no red zone. The phone cannot open the list. */}
        {shown.marked > 0 &&
          (onPhone ? (
            <p className="ml-auto text-[15px] font-semibold lg:hidden">{number(shown.marked)} marked</p>
          ) : (
            <Control className="ml-auto lg:hidden" end="right" onClick={onReview}>Check the list</Control>
          ))}
      </Band>
      <Strips>{error && <Strip key="error">{error}</Strip>}</Strips>
      <div className="border-b border-ink px-3 pt-2.5 pb-1 lg:hidden">{ruler('h-6')}</div>

      <RedZone
        key={rounds}
        ref={heap}
        songs={session.removedDiscs}
        value={shown.removed}
        head="removed"
        line={markedLine(shown.marked, shown.removed)}
        onCheck={shown.marked ? onReview : undefined}
        off={onPhone}
        onLand={land}
      />

      {/* The record leaves this zone while it is dragged, so nothing cuts it, and it is above the other zones. */}
      <Zone as="main" tone="tint" className="sw-song lg:z-2 lg:overflow-visible">
        <div className={cls('sw-in', Math.max(shown.removed, shown.kept) >= 100 && 'wide', !card && 'invisible')}>
          <div className="sw-spread">
            {card && <SwipeText card={card} playing={other} />}
            <div className="sw-disc">
              <div ref={spot} className="sw-spot">
                {next && <SwipeRecord key={`${next.id}-${round}`} card={next} role="next" pull={pull} />}
                {card && <SwipeRecord key={cardKey} card={card} role="top" enterFrom={returning?.waits ? null : returning?.decision} seen={returning?.seen} waits={returning?.waits} pull={pull} turn={turn} record={record} onLean={onLean} onDecide={decide} />}
                {leaving.map((l) => (
                  <SwipeRecord key={`leaving-${l.key}`} card={l.card} role="leaving" leave={l} turn={l.turn} pull={pull} onGone={() => setLeaving((list) => list.filter((x) => x !== l))} />
                ))}
              </div>
            </div>
          </div>
          {card ? (
            <>
              <SwipeLine card={card} playing={other} />
              <SwipeTime card={card} now={now} />
            </>
          ) : (
            // As high as the time, so the place of the record stays right.
            <div className="sw-time h-[89px] box-content" />
          )}
        </div>
        {!card && <Finished session={session} onMore={more} onReview={onReview} onExit={onExit} />}
        {card && <CountRuler side="left" count={shown.removed} />}
        {card && <CountRuler side="right" count={shown.kept} />}
      </Zone>

      <KeptZone ref={kept} songs={session.keptDiscs} value={shown.kept} head="kept" line="They stay in your library." onLand={land} />

      <SwipeRow open={!!card} playing={playing} canSkip={!!now.source} canUndo={!!session.last} look={look} onDeed={(deed) => deeds[deed]()} />

      {/* One column: the edge of the screen says where the record went. */}
      {leaving.map(
        (l) =>
          l.decision !== 'later' && (
            <motion.span
              key={l.key}
              className={cls('pointer-events-none fixed inset-y-0 z-6 w-1.5 lg:hidden', l.decision === 'keep' ? 'right-0 bg-blue' : 'left-0 bg-red')}
              initial={{ opacity: 1 }}
              animate={{ opacity: 0 }}
              transition={{ delay: 0.2, duration: 0.1 }}
              aria-hidden
            />
          ),
      )}

      <Sheet
        open={help}
        onClose={learned}
        title="Throw the record"
        className="sw-how"
        actions={<Control tone="ink" end="right" onClick={learned}>Got it</Control>}
      >
        <ul>
          {WAYS.map(([key, way, text]) => (
            <li key={key}>
              <Key className="size-7.5">{key}</Key>
              <span>
                <b>{way}</b>
                {text}
              </span>
            </li>
          ))}
        </ul>
        <p>You can also use the buttons{onPhone ? '' : ' or the arrow keys'}. Swiping deletes nothing, and you can undo.</p>
      </Sheet>
    </Page>
  )
}
