import type { Card, Disc, SessionView } from '../server/app.ts'
import type { Decision } from '../server/deck.ts'
import { sameArtist } from '../server/match.ts'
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

/**
 * The small line at the box of the removed songs. The top panel has the count of all marked ones.
 * Songs of this round can be deleted or off the list by now. Then the line must not say that all of them are marked.
 */
export function markedLine(marked: number, removed: number) {
  if (!marked) return removed ? 'No songs are marked now.' : 'Throw a record to the left to mark its song.'
  return marked >= removed ? 'Marked, not deleted yet.' : `${number(marked)} marked in all. Not deleted yet.`
}

export function likedLabel({ likedOn, group }: Pick<Card, 'likedOn' | 'group'>) {
  if (group === 'new') return 'New in your library'
  if (!likedOn) return ''
  if (likedOn.length === 2) return 'Liked on Spotify and YouTube'
  return likedOn.length ? `Liked on ${likedOn[0] === 'spotify' ? 'Spotify' : 'YouTube'} only` : 'Not liked on Spotify or YouTube'
}

/** The artist of another version, when it is not the artist of the song. Else a song with the same title looks like the same song. */
export const otherArtist = (song: Pick<Card, 'artist'>, { artist }: Pick<Card, 'artist'>) => (sameArtist(song.artist, artist) ? '' : artist)

/** An error of the sound that is too long for the display. It stands in a notice then, and the display has a short text. */
export const longFault = ({ failed, note }: Pick<Sound, 'failed' | 'note'>) => (failed && note.length > 48 ? note : '')

/** A note that may go when there is no room, because the time says it too: "Playing in Music". An error and a doubt ("Preview may be another version") stay. */
export const canGo = ({ failed, note, placed }: Pick<Sound, 'failed' | 'note' | 'placed'>) => placed && !failed && !note.includes('may be')

/** Music starts a song here, in parts of its length. The server does the same. */
const THIRD = 0.33

type Sound = { songId: string | null; source: 'preview' | 'music' | null; note: string; full: boolean; failed: boolean; placed: boolean }
/**
 * What stands at the time of the song: whose sound it is, the length of the scale, the note,
 * the quiet line that explains the start, and the place where Music starts.
 * `length`: the length of what plays, when it is known. `brief`: there is no room for the title of the other version.
 */
export function readout(now: Sound, card: Pick<Card, 'id' | 'title' | 'durationSec' | 'related'>, length?: number, brief = false) {
  const other = now.songId === card.id ? undefined : card.related.find((r) => r.id === now.songId)
  const song = other ?? card
  const inMusic = now.source === 'music' || now.failed
  const start = inMusic ? (now.full ? 0 : song.durationSec * THIRD) : null
  // After a failed pause or skip the song is still in Music, and it may play on.
  const note = longFault(now) ? (now.source === 'music' ? 'Music did not answer' : 'No sound') : now.note
  return {
    seconds: length ?? song.durationSec,
    note: note && other ? `Other version${brief ? '' : `: ${other.title}`} · ${note}` : note,
    from:
      // An error needs the room, and nothing starts.
      now.failed ? '' : start !== null
        ? now.full ? 'The full song, from the start' : `Music starts at one third of the song: ${clock(start)}`
        : now.source === 'preview' && now.placed && length ? `A preview is ${Math.round(length)} s of the song` : '',
    start,
  }
}
