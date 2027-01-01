import { AnimatePresence, motion } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import { fieldOf, fieldStyle } from './colour.ts'
import { Control } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { clock } from './measure.ts'
import { calm, cls, Numeral, soft } from './ui.tsx'

// The parts every page is made of: the shell with its panels, the top panel, the notices, the sheet, the dark display.

/**
 * One page: the top panel, the notices below it, then the panels. They find their places by their `area`, see .shell in style.css.
 * `notices`: one `Notice` with a `key`, or a list of them. They open and close, and the panels move with them.
 */
export const Shell = ({ kind, top, notices, className, children, ...props }: ComponentProps<'div'> & { kind: 'start' | 'swipe' | 'list' | 'result' | 'plain'; top?: ReactNode; notices?: ReactNode }) => (
  <div {...props} className={cls('shell', kind, className)}>
    {top}
    <div className="notices">
      <AnimatePresence initial={false}>{notices}</AnimatePresence>
    </div>
    <div className="panels">{children}</div>
  </div>
)

/** The left or the right column of the start page, with two panels. The upper one takes the room that is left. */
export const Col = ({ side, children }: { side: 'left' | 'right'; children: ReactNode }) => <div className={`col ${side}`}>{children}</div>

/**
 * A light panel. It has no padding of its own: `p-(--pad)`.
 * `colour`: the main colour of a cover, or null. The panel then has the strong colour made from it, and letters that can be read there.
 * `red`: the red of delete. Large letters are ink there, small ones white.
 */
export const Panel = ({ area, colour, red = false, as = 'section', className, style, ...props }: ComponentProps<'section'> & { area?: string; colour?: string | null; red?: boolean; as?: 'section' | 'main' | 'aside' | 'footer' | 'div' }) => {
  // All of them take the same props. Only their names differ.
  const Tag = as as 'section'
  const field = colour === undefined ? null : fieldOf(colour)
  return <Tag {...props} data-area={area} className={cls('panel', field && 'field', field?.dark && 'dark', red && 'red', className)} style={{ ...(area && { gridArea: area }), ...(field && fieldStyle(field)), ...style }} />
}

/** The name of the app. `large`: the one of the start page, in two colours and with a fine line up to the edge. */
export const Name = ({ large = false }: { large?: boolean }) => (
  <p className={cls('name', large && 'large')}>
    <span>
      <span className="k">Keep</span> or <span className="r">remove</span>
    </span>
  </p>
)

/**
 * The top panel. `onBack`: the back control. `esc`: the page has the key Esc. `off`: the back control does nothing for now.
 * The children stand after the name and a fine line; without children there is no line. `right`: one quiet line at the right end.
 */
export const Top = ({ onBack, esc = false, off = false, right, children }: { onBack?: () => void; esc?: boolean; off?: boolean; right?: ReactNode; children?: ReactNode }) => (
  <header className="panel top">
    {onBack && (
      <Control className="back" keys={esc ? 'Esc' : undefined} disabled={off} onClick={onBack} aria-label="Back to the start page" title={esc ? 'Back (Esc). Your place is saved.' : undefined}>
        {/* The key cap takes its place, where there is one. */}
        <Icon name="left" className={esc ? 'esc' : ''} />
        <span>Start page</span>
      </Control>
    )}
    <Name />
    {children && <i className="sep" />}
    {children}
    {right && <p className="right say">{right}</p>}
  </header>
)

/** One notice or error: the warning sign, the text, and its controls at the right end. `reveal` scrolls it into view on a page that scrolls. */
export function Notice({ actions, reveal = false, children }: { actions?: ReactNode; reveal?: boolean; children: ReactNode }) {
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
      <div className="panel notice">
        <Icon name="warn" />
        <p>{children}</p>
        {actions}
      </div>
    </motion.div>
  )
}

/**
 * A panel with a grey measuring box: the name, the count, one slanted line, the box, and a control as wide as the box.
 * The children stand in the box. It has a position and cuts what is outside. `large`: the head and the padding of the start page.
 */
export const Bay = ({ area, name, value, line, action, large = false, className, children }: { area?: string; name: string; value: number; line?: ReactNode; action?: ReactNode; large?: boolean; className?: string; children?: ReactNode }) => (
  <Panel as="aside" area={area} className={cls('bay', large && 'large', value > 99 && 'many', className)}>
    <div className="boxhead">
      <h2>{name}</h2>
      {/* The large numbers of the start page count up once. */}
      <Numeral value={value} rise={large} />
    </div>
    {line && <p className="say">{line}</p>}
    <div className="well">{children}</div>
    {action}
  </Panel>
)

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
  /** What had the focus when the sheet opened. An `autoFocus` inside takes it before the browser can remember it. */
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  // A real dialog: the page behind it takes no clicks and no keys, and the focus stays inside.
  useLayoutEffect(() => {
    const dialog = box.current!
    const wanted = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
    dialog.showModal()
    // The dialog takes the focus to its first control. An `autoFocus` inside it wins.
    wanted?.focus()
    return () => {
      dialog.close()
      opener?.focus()
    }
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
      <motion.div className={cls('panel sheet', className)} initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }} transition={soft()}>
        <h2 id={id} className="head">
          {title}
        </h2>
        {children}
        {actions && <div className="two">{actions}</div>}
      </motion.div>
    </motion.dialog>
  )
}

/** A question or a help text over the page: a panel on a veil. The content only exists while it is open. */
export const Sheet = ({ open, ...props }: SheetProps & { open: boolean }) => <AnimatePresence>{open && <Dialog {...props} />}</AnimatePresence>

type DisplayProps = {
  /** The place and the length, in seconds. Without `at` the place is not known: only the length stands there. */
  at?: number | null
  length: number
  /** The sign is a play triangle, else a pause sign. No sign while the place is not known. */
  playing?: boolean
  className?: string
}
const spoken = ({ at, length, playing }: DisplayProps) => (at == null ? `Length ${clock(length)}` : `${playing ? 'Playing' : 'Paused'} at ${clock(at)} of ${clock(length)}`)

const Time = ({ at, length }: DisplayProps) => (
  <>
    <span className="at">{clock(at ?? length)}</span>
    {at != null && <span className="len">/ {clock(length)}</span>}
  </>
)

/** The dark display in the top panel: the title, the place, the kind of sound ("Preview"). At most one display on a page. */
export const Display = ({ title, kind, className, ...time }: DisplayProps & { title?: string; kind?: string }) => (
  <span className={cls('lcd row', className)} role="group" aria-label={spoken(time)}>
    {time.at != null && <Icon name={time.playing ? 'play' : 'pause'} />}
    {title && <span className="t">{title}</span>}
    <Time {...time} />
    {kind && <span className="say">{kind}</span>}
  </span>
)

/**
 * The dark display on the stage of the swipe page: the sign and the note, the place, one quiet line.
 * `failed`: the note is an error.
 */
export const Readout = ({ note, failed = false, from, ref, className, ...time }: DisplayProps & { note?: string; failed?: boolean; from?: string; ref?: Ref<HTMLDivElement> }) => (
  <div ref={ref} className={cls('lcd stand', className)} role="group" aria-label={spoken(time)}>
    {note && (
      <p className="say" role="status">
        {failed ? <Icon name="warn" /> : time.at != null && <Icon name={time.playing ? 'play' : 'pause'} />}
        <span>{note}</span>
      </p>
    )}
    <p className="time">
      <Time {...time} />
    </p>
    {from && <p className="say from">{from}</p>}
  </div>
)
