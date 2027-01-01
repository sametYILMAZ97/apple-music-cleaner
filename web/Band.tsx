import { AnimatePresence, motion } from 'motion/react'
import { useId, useLayoutEffect, useRef, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { Control } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { clock } from './measure.ts'
import { calm, cls, Numeral, soft } from './ui.tsx'

// The parts every page is made of: the page with its zones, the band, the strip for notices, the sheet, the display.

/** A cover with no colour, no cover, or no colour from the server. */
const SAND = '#D9C9A3'

/** Gives an element the colour of a song. `bg-tint` and a tint zone below it then show that colour, mixed into the paper. */
export const song = (colour?: string | null) => ({ '--song': colour || SAND }) as CSSProperties

/**
 * One page: it fills the window. `kind` gives the columns of the zones, see .page in style.css.
 * The first child is the band, the second the strips (also when there is no notice), then the zones in their order. They find their places by this order.
 * `colour`: the colour of the song of this page.
 */
export const Page = ({ kind, colour, className, style, ...props }: ComponentProps<'div'> & { kind: 'start' | 'swipe' | 'list' | 'result' | 'plain'; colour?: string | null }) => (
  <div {...props} className={cls('page', kind, className)} style={colour === undefined ? style : { ...song(colour), ...style }} />
)

/**
 * A zone: one flat colour with one meaning. Red is removed, blue is kept, tint is the song, paper has none.
 * Second text (`quiet`, `text-grey`) and warnings take the right colour for the zone by themselves.
 */
export const Zone = ({ tone = 'paper', as = 'section', className, ...props }: ComponentProps<'section'> & { tone?: 'paper' | 'red' | 'blue' | 'tint'; as?: 'section' | 'main' | 'aside' | 'footer' | 'div' }) => {
  // All of them take the same props. Only their names differ.
  const Tag = as as 'section'
  return <Tag {...props} className={cls('zone', tone, className)} />
}

/**
 * A side zone: the numeral, the head, one small line, a control, and the picture in the room that is left.
 * The children are the picture: the heap on red, the kept records on blue.
 */
export const Side = ({ tone, value, rise, head, line, action, className, children }: { tone: 'red' | 'blue'; value: number; rise?: boolean; head: string; line: ReactNode; action?: ReactNode; className?: string; children?: ReactNode }) => (
  <aside className={cls('zone side', tone, value >= 10_000 && 'many', className)}>
    <Numeral value={value} rise={rise} />
    <h2 className="head">{head}</h2>
    <p className="small">{line}</p>
    {action}
    <div className="fill">{children}</div>
  </aside>
)

/** The name of the app. */
const Name = () => (
  <p className="name">
    <span className="k">Keep</span> or <span className="r">remove</span>
  </p>
)

/**
 * The band at the top. `onBack`: the back control "Start page"; the start page has none. `esc`: the page has the key Esc. `off`: it does nothing for now.
 * The children stand after the name and get the room in the middle. `right`: one quiet line at the right end.
 */
export const Band = ({ onBack, esc = false, off = false, right, className, children }: { onBack?: () => void; esc?: boolean; off?: boolean; right?: ReactNode; className?: string; children?: ReactNode }) => (
  <header className={cls('band', className)}>
    {onBack && (
      <Control className="back" icon="left" keys={esc ? 'Esc' : undefined} disabled={off} onClick={onBack} aria-label="Back to the start page" title={esc ? 'Back (Esc). Your place is saved.' : undefined}>
        <span>Start page</span>
      </Control>
    )}
    <Name />
    {children}
    {right && <p className="right small quiet">{right}</p>}
  </header>
)

/**
 * The place of all notices and errors: right under the band. It has no height without a notice.
 * Each notice inside needs a `key`, so it can open and close.
 */
export const Strips = ({ className, children }: { className?: string; children?: ReactNode }) => (
  <div className={cls('strips', className)}>
    <AnimatePresence initial={false}>{children}</AnimatePresence>
  </div>
)

/**
 * One notice or error: the warning sign, the text, and its controls at the right end.
 * Its height opens and closes, and the zones move with it. `reveal` scrolls it into view on a page that scrolls.
 */
export function Strip({ actions, reveal = false, children }: { actions?: ReactNode; reveal?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <motion.div
      ref={box}
      role="alert"
      className="overflow-hidden"
      initial={{ height: 0 }}
      animate={{ height: 'auto' }}
      exit={{ height: 0 }}
      transition={soft()}
      onAnimationComplete={() => reveal && box.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })}
    >
      <div className="strip">
        <Icon name="warn" />
        <p>{children}</p>
        {actions}
      </div>
    </motion.div>
  )
}

type SheetProps = {
  title: ReactNode
  /** Closes the sheet. Esc and a click on the veil call it. */
  onClose: () => void
  /** Esc and the veil do nothing: a number must be typed, or the answer is on its way. */
  locked?: boolean
  /** The controls at the lower edge: one, or two of equal width with the main one at the right. */
  actions?: ReactNode
  className?: string
  children?: ReactNode
}

function Dialog({ title, onClose, locked = false, actions, className, children }: SheetProps) {
  const box = useRef<HTMLDialogElement>(null)
  const id = useId()
  // A real dialog: the page behind it takes no clicks and no keys, and the focus stays inside.
  useLayoutEffect(() => {
    const dialog = box.current!
    const wanted = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
    dialog.showModal()
    // The dialog takes the focus to its first control. An `autoFocus` inside it wins.
    wanted?.focus()
    return () => dialog.close()
  }, [])
  return (
    <motion.dialog
      ref={box}
      className="veil"
      // A click on plain text keeps the focus in the sheet, so its keys never reach the page.
      tabIndex={-1}
      aria-labelledby={id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: calm() ? 0 : 0.2 }}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) onClose()
      }}
      // A browser may close a dialog on a second Esc. Then the page must know.
      onClose={onClose}
      // The second click of a double click on the control that opened it lands here. It closes nothing.
      onClick={(e) => e.target === e.currentTarget && e.detail < 2 && !locked && onClose()}
      // The keys of the page (arrows, Space, Esc) must not work under a sheet.
      onKeyDown={(e) => {
        e.stopPropagation()
        // Without this a browser may close it on its own, and never ask with `onCancel`.
        if (locked && e.key === 'Escape') e.preventDefault()
      }}
    >
      <motion.div className={cls('sheet', className)} initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }} transition={soft()}>
        <h2 id={id} className="head">
          {title}
        </h2>
        {children}
        {actions && <div className="two">{actions}</div>}
      </motion.div>
    </motion.dialog>
  )
}

/** A question or a help text over the page: paper, one line, no corners, on a veil. The content only exists while it is open. */
export const Sheet = ({ open, ...props }: SheetProps & { open: boolean }) => <AnimatePresence>{open && <Dialog {...props} />}</AnimatePresence>

/**
 * The display: a small dark plate for the place in the song. At most one on a page.
 * `at` and `length` are seconds. Without `at` the place is not known: it shows only the length, and no sign.
 * `playing`: the sign is a play triangle, else a pause sign. `title` and `kind` ("Preview") are for the band of the list.
 */
export function Display({ at, length, playing = false, title, kind, className }: { at?: number | null; length: number; playing?: boolean; title?: string; kind?: string; className?: string }) {
  const known = at != null
  return (
    <span className={cls('disp', className)} role="group" aria-label={known ? `${playing ? 'Playing' : 'Paused'} at ${clock(at)} of ${clock(length)}` : `Length ${clock(length)}`}>
      {known && <Icon name={playing ? 'play' : 'pause'} className="size-3" />}
      {title && <span className="t">{title}</span>}
      <b>{clock(known ? at : length)}</b>
      {known && <span className="len">/ {clock(length)}</span>}
      {kind && <span className="q">{kind}</span>}
    </span>
  )
}
