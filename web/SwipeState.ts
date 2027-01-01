import type { Card, Disc, SessionView } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { clock, number } from './measure.ts'

// What the swipe page shows, worked out from the round and from the sound. No drawing here, so it can be tested.

const disc = ({ id, clip }: Card): Disc => ({ id, artworkUrl: clip?.artworkUrl ?? null, colour: clip?.colour ?? null })

/** What the server will answer, so the next record never waits for it. */
export function advance(s: SessionView, decision: Decision): SessionView {
  const [card, ...rest] = s.queue
  const last = { songId: card.id, decision }
  if (decision === 'later') return { ...s, last, queue: [...rest, card] }
  const now = s.marks.indexOf(null)
  const next = { ...s, last, queue: rest, done: s.done + 1, marks: s.marks.map((mark, i) => (i === now ? decision : mark)) }
  if (decision === 'keep') return { ...next, keptDiscs: [...s.keptDiscs, disc(card)] }
  return { ...next, removed: s.removed + 1, marked: s.marked + 1, removedIds: [...s.removedIds, card.id], removedDiscs: [...s.removedDiscs, disc(card)] }
}

/**
 * The counts and the marks without the records that are still in the air: a number changes when its record lands.
 * The ruler waits for the oldest one in the air, so no mark ever moves.
 */
export function landed(s: SessionView, air: ReadonlySet<string>) {
  const removed = s.removedDiscs.map((d) => air.has(d.id))
  const kept = s.keptDiscs.map((d) => air.has(d.id))
  const flying = (list: boolean[]) => list.filter(Boolean).length
  const order = { remove: removed.values(), keep: kept.values() }
  let waits = false
  const marks = s.marks.map((mark) => {
    if (mark) waits = order[mark].next().value || waits
    return waits ? null : mark
  })
  return { marks, removed: s.removed - flying(removed), kept: s.done - s.removed - flying(kept), marked: s.marked - flying(removed) }
}

/** The small line in the red zone. Removed songs of this round can be deleted or off the list by now, so the two counts differ both ways. */
export function markedLine(marked: number, removed: number) {
  if (!marked) return removed ? 'No songs are marked now.' : 'Throw a record to the left to mark its song.'
  return marked === removed ? 'Marked, not deleted yet.' : `${number(marked)} marked in all. Not deleted yet.`
}

export function likedLabel({ likedOn, group }: Pick<Card, 'likedOn' | 'group'>) {
  if (group === 'new') return 'New in your library'
  if (!likedOn) return ''
  if (likedOn.length === 2) return 'Liked on Spotify and YouTube'
  return likedOn.length ? `Liked on ${likedOn[0] === 'spotify' ? 'Spotify' : 'YouTube'} only` : 'Not liked on Spotify or YouTube'
}

/** Music starts a song here, in parts of its length. The server does the same. */
const THIRD = 0.33

type Sound = { songId: string | null; source: 'preview' | 'music' | null; note: string; full: boolean; failed: boolean; placed: boolean }
/**
 * What stands at the time of the song: whose sound it is, the length of the scale, the note,
 * the quiet line that explains the start, and the place where Music starts.
 * `length`: the length of what plays, when it is known.
 */
export function readout(now: Sound, card: Pick<Card, 'id' | 'title' | 'durationSec' | 'related'>, length?: number) {
  const other = now.songId === card.id ? undefined : card.related.find((r) => r.id === now.songId)
  const song = other ?? card
  const inMusic = now.source === 'music' || now.failed
  const start = inMusic ? (now.full ? 0 : song.durationSec * THIRD) : null
  return {
    seconds: length ?? song.durationSec,
    note: now.note && other ? `Other version: ${other.title} · ${now.note}` : now.note,
    from:
      start !== null
        ? now.full ? 'The full song, from the start' : `Music starts at one third of the song: ${clock(start)}`
        : now.source === 'preview' && now.placed && length ? `A preview is ${Math.round(length)} s of the song` : '',
    start,
  }
}
