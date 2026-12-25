import { useEffect, useRef, useState } from 'react'
import type { Card as CardData, SessionView } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { api, message, onChange, onPhone } from './api.ts'
import { Icon } from './Icon.tsx'
import { count } from './Review.tsx'
import { SwipeCard, type Throw } from './SwipeCard.tsx'
import * as sound from './sound.ts'

type Leaving = { key: number; card: CardData; decision: Decision; from: Throw }

/** What the server will answer, so the next card never waits for it. */
function advance(s: SessionView, decision: Decision): SessionView {
  const [card, ...rest] = s.queue
  const last = { songId: card.id, decision }
  if (decision === 'later') return { ...s, last, queue: [...rest, card] }
  return { ...s, last, queue: rest, done: s.done + 1, removed: s.removed + (decision === 'remove' ? 1 : 0), marked: s.marked + (decision === 'remove' ? 1 : 0) }
}

export function Deck({ first, onExit, onReview }: { first: SessionView; onExit: () => void; onReview: () => void }) {
  const [session, setSession] = useState(first)
  const [leaving, setLeaving] = useState<Leaving[]>([])
  const [returning, setReturning] = useState<Decision | null>(null)
  const [round, setRound] = useState(0)
  const [error, setError] = useState('')
  const now = sound.useSound()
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

  function decide(decision: Decision, from: Throw = { x: 0, y: 0, vx: 0, vy: 0 }) {
    if (!card) return
    quiet.current = false
    sound.stop()
    setReturning(null)
    setLeaving((l) => [...l, { key: nextKey.current++, card, decision, from }])
    if (decision === 'later') setRound((r) => r + 1)
    setSession(advance(session, decision))
    sync('decide', { songId: card.id, decision })
  }

  function undo() {
    if (!session.last) return
    sound.stop()
    const { decision } = session.last
    sync('undo', { songId: session.last.songId }, () => {
      quiet.current = false
      setReturning(decision as Decision)
      setRound((r) => r + 1)
    })
  }

  const actions: Record<string, () => void> = {
    ArrowLeft: () => decide('remove'),
    ArrowRight: () => decide('keep'),
    ArrowUp: () => decide('later'),
    z: undo,
    ' ': () => card && sound.toggle(card),
    f: sound.skip,
    p: () => card && sound.playFull(card.id),
  }
  const latest = useRef(actions)
  latest.current = actions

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
  return (
    <main className="deck">
      {card?.clip?.artworkUrl && <div className="glow" style={{ backgroundImage: `url("${card.clip.artworkUrl}")` }} />}
      <header>
        <button className="round" onClick={onExit} aria-label="Stop and go back">
          <Icon name="back" />
        </button>
        <p>
          <b>{card ? `${session.done + 1} of ${session.total}` : `${session.done} done`}</b>
          <span className="muted">{session.marked} marked for deletion</span>
        </p>
        <button className="round" onClick={undo} disabled={!session.last} aria-label="Undo" title="Undo (Z)">
          <Icon name="undo" />
        </button>
      </header>
      <progress value={session.done} max={session.total} aria-label="Session progress" />

      <div className="stack">
        {next && <SwipeCard key={`${next.id}-${round}`} card={next} role="next" />}
        {card && <SwipeCard key={cardKey} card={card} role="top" enterFrom={returning} onDecide={decide} />}
        {leaving.map((l) => (
          <SwipeCard
            key={`leaving-${l.key}`}
            card={l.card}
            role="leaving"
            leave={l}
            onGone={() => setLeaving((list) => list.filter((x) => x !== l))}
          />
        ))}
        {!card && (
          <div className="finished">
            <h1>Session finished</h1>
            <dl className="stats">
              <div className="kept">
                <dt>Kept</dt>
                <dd>{session.done - session.removed}</dd>
              </div>
              <div className="marked">
                <dt>Removed</dt>
                <dd>{session.removed}</dd>
              </div>
            </dl>
            <p>
              {session.marked
                ? `${count(session.marked)} marked for deletion in total. ${onPhone ? 'Review the list on your Mac.' : 'Nothing is deleted until you confirm.'}`
                : 'No songs are marked for deletion.'}
            </p>
            {!onPhone && session.marked > 0 && (
              <button className="primary" onClick={onReview}>
                Review marked songs
              </button>
            )}
            <button onClick={onExit}>Done</button>
          </div>
        )}
      </div>

      <p className="sound" role="status">
        {card && now.note && `${now.playing ? '♪ ' : ''}${now.songId === card.id ? '' : 'Other song: '}${now.note}`}
      </p>
      {error && <p role="alert">{error}</p>}

      <div className="decide">
        <button className="remove" onClick={() => decide('remove')} disabled={!card}>
          <span><Icon name="remove" /></span>
          Remove <kbd>←</kbd>
        </button>
        <button className="later" onClick={() => decide('later')} disabled={!card}>
          <span><Icon name="later" /></span>
          Later <kbd>↑</kbd>
        </button>
        <button className="keep" onClick={() => decide('keep')} disabled={!card}>
          <span><Icon name="keep" /></span>
          Keep <kbd>→</kbd>
        </button>
      </div>
      <div className="player">
        <button onClick={actions[' ']} disabled={!card}>
          <Icon name={playing ? 'pause' : 'play'} /> {playing ? 'Pause' : 'Play'} <kbd>Space</kbd>
        </button>
        <button onClick={sound.skip} disabled={!now.source}>
          <Icon name="forward" /> 15 s <kbd>F</kbd>
        </button>
        <button onClick={actions.p} disabled={!card}>
          <Icon name="music" /> Full song <kbd>P</kbd>
        </button>
      </div>
    </main>
  )
}
