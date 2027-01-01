import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Card, Related } from '../server/app.ts'
import { fieldOf } from './colour.ts'
import { Play } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { bind, clock } from './measure.ts'
import * as sound from './sound.ts'
import { fitColumn, fitFacts, fitTitle } from './SwipeFit.ts'
import type { Stage } from './SwipeMeasure.ts'
import { likedLabel, otherArtist } from './SwipeState.ts'
import { SwipeTime, type Now } from './SwipeTime.tsx'
import { calm, cls, Fact, spring, useSize } from './ui.tsx'
import { smallArt } from './Vinyl.tsx'

/** Where the record lies on the stage: its width, its middle, and if there is room for the ring. */
export type Place = { size: number; x: number; y: number; ring: boolean }

/** Goes up when letters of the app arrive. Another letter has another width. Letters like ş are in a file of their own, and it loads with the first title that has one. */
function useLetters() {
  const [loads, setLoads] = useState(0)
  // Before the page is drawn: from here on no file can arrive without this.
  useLayoutEffect(() => {
    const more = () => setLoads((n) => n + 1)
    document.fonts.addEventListener('loadingdone', more)
    return () => document.fonts.removeEventListener('loadingdone', more)
  }, [])
  return loads
}

const Services = ({ likedOn }: Pick<Card, 'likedOn'>) => (
  <div className="sp-services say">
    {([['spotify', 'Spotify'], ['youtube', 'YouTube Music']] as const).map(([id, name]) => {
      const liked = likedOn?.includes(id)
      return (
        <p key={id}>
          {name}
          <span className="sr-only">: {liked ? 'liked' : 'not liked'}</span>
          <Icon name={liked ? 'check' : 'dash'} />
        </p>
      )
    })}
  </div>
)

/** Another version of the song: its own play control, its cover and its text. `who`: its artist, when it is another one. */
function Version({ song, who, playing }: { song: Related; who: string; playing: boolean }) {
  const art = song.clip?.artworkUrl
  return (
    <div className="sp-also">
      <Play playing={playing} label={`${song.title} by ${song.artist}`} onClick={() => sound.toggle(song)} />
      {art && <img className="art" src={smallArt(art)} alt="" draggable={false} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}
      <p title={`${song.title} by ${song.artist}`}>
        <b className="full">{song.title}</b>
        <b className="brief">Other version</b>
        {who && <span className="who">{who} · </span>}
        {song.album && <span>{song.album} · </span>}
        {clock(song.durationSec)}
      </p>
    </div>
  )
}

type Props = {
  card: Card
  now: Now
  /** The other version that plays now. */
  playing: string | null
  place: Place
  stage: Stage
}

/** The four corners of the stage: the title, the note with the services, the facts, and the time. */
function Corners({ card, now, playing, place, stage }: Props) {
  const title = useRef<HTMLDivElement>(null)
  const facts = useRef<HTMLDivElement>(null)
  const letters = useLetters()
  const { related } = card
  // The same card comes again with every answer of the server. Only another text or another room needs another size.
  const room = JSON.stringify([stage, letters])
  useLayoutEffect(() => fitTitle(title.current!, stage), [card.title, card.artist, room])
  const text = JSON.stringify([card.album, card.year, card.durationSec, related.map((r) => [r.id, r.title, r.artist, r.album, !!r.clip?.artworkUrl])])
  useLayoutEffect(() => fitFacts(facts.current!, stage), [text, room])
  const label = likedLabel(card)
  return (
    <>
      <div className="sp-axis left" aria-hidden>
        <span>Remove</span>
      </div>
      <div className="sp-axis right" aria-hidden>
        <span>Keep</span>
      </div>
      <Rise>
        <div ref={title} className="sp-corner tl">
          <i className="sp-round" />
          <h1>{bind(card.title)}</h1>
          <p className="sp-by">{card.artist}</p>
        </div>
        <div className="sp-corner tr">
          <i className="sp-round" />
          {label && <p className="sp-note">{label}</p>}
          <Services likedOn={card.likedOn} />
        </div>
        <div ref={facts} className="sp-corner bl">
          <dl className="sp-facts">
            {card.album && <Fact label="Album">{card.album}</Fact>}
            <div className="sp-pair">
              {card.year > 0 && <Fact label="Year" measure>{card.year}</Fact>}
              <Fact label="Length" measure>{clock(card.durationSec)}</Fact>
            </div>
          </dl>
          {related.length > 0 && <p className="sp-also-head say">You also have</p>}
          {related.slice(0, 2).map((r) => <Version key={r.id} song={r} who={otherArtist(card, r)} playing={playing === r.id} />)}
          {/* In the small form only one version shows, so the line counts one more. */}
          {related.length > 2 && <p className="sp-more two say">and {related.length - 2} more</p>}
          {related.length > 1 && <p className="sp-more one say">and {related.length - 1} more</p>}
        </div>
      </Rise>
      <SwipeTime card={card} now={now} place={place} stage={stage} />
    </>
  )
}

/** One column: the words above the record, one line of facts, one other version and the time below it. */
function Column({ card, now, playing, place, onPlace }: Omit<Props, 'stage'> & { onPlace: (place: Place) => void }) {
  const column = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(column)
  const letters = useLetters()
  const label = likedLabel(card)
  const [other] = card.related
  const who = other && otherArtist(card, other)
  const text = JSON.stringify([label, card.title, card.artist, card.album, card.year, other?.id, who, card.related.length])
  useLayoutEffect(() => {
    const again = () => {
      const { clientWidth, clientHeight } = column.current!
      if (clientWidth && clientHeight) onPlace(fitColumn(column.current!, card.durationSec))
    }
    again()
    // A long note makes the display higher.
    const watch = new ResizeObserver(again)
    watch.observe(column.current!.querySelector('.lcd')!)
    return () => watch.disconnect()
  }, [text, width, height, letters])
  return (
    <div ref={column} className="sp-column">
      {label && <p className="sp-note">{label}</p>}
      <h1>{bind(card.title)}</h1>
      <p className="sp-by">{card.artist}</p>
      <div className="sp-disc" />
      {/* On a low screen the album is cut, never the year and the length. */}
      <p className="sp-line">
        <span>{card.album}</span>
        <span>
          {card.album && ' · '}
          {card.year > 0 && `${card.year} · `}
          {clock(card.durationSec)}
        </span>
      </p>
      {other && (
        <div className="sp-other">
          <p>
            <span className="say">You also have</span> <b>{other.title}</b>
            {who && <span className="say"> by {who}</span>}
            {card.related.length > 1 && <span className="say"> and {card.related.length - 1} more</span>}
          </p>
          <Play playing={playing === other.id} label={`${other.title} by ${other.artist}`} onClick={() => sound.toggle(other)} />
        </div>
      )}
      <SwipeTime card={card} now={now} place={place} />
    </div>
  )
}

/** New words move up a little while they fade in. */
const Rise = ({ children }: { children: ReactNode }) => (
  <motion.div className="sp-fill" initial={{ y: 12 }} animate={{ y: 0 }} transition={spring}>
    {children}
  </motion.div>
)

/** What fades when the song changes. The old one goes first, with the letters it had: the new colour may need other ones. */
const Fade = ({ colour, children }: { colour: string | null; children: ReactNode }) => {
  const { on, dark } = fieldOf(colour)
  return (
    <motion.div
      className={cls('sp-fill sp-words', dark && 'dark')}
      style={{ '--on': on } as CSSProperties}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: calm() ? 0 : 0.12 } }}
      transition={calm() ? { duration: 0 } : spring}
    >
      {children}
    </motion.div>
  )
}

type SongProps = Omit<Props, 'card' | 'stage'> & {
  card: Card | undefined
  /** Null in one column. */
  stage: Stage | null
  onPlace: (place: Place) => void
  /** Stands there when there is no song. */
  children: ReactNode
}

/** Everything on the stage but the record. It never turns and never moves with the record. */
export const SwipeText = ({ card, stage, onPlace, children, ...props }: SongProps) => (
  <AnimatePresence mode="wait" initial={false}>
    {card ? (
      <Fade key={card.id} colour={card.clip?.colour ?? null}>
        {stage ? <Corners card={card} stage={stage} {...props} /> : <Column card={card} onPlace={onPlace} {...props} />}
      </Fade>
    ) : (
      <Fade key="end" colour={null}>
        {children}
      </Fade>
    )}
  </AnimatePresence>
)
