import { motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'
import { cls, spring } from './ui.tsx'

// The one control. A button, a choice, a switch, a field and a menu are the same object: one height, one corner, one look (.ctl in style.css).

const ARROWS = ['left', 'right', 'up'] as const

/** A key of the keyboard. `left`, `right` and `up` are drawn as arrows. Only for a key the page really has. */
export const Key = ({ children, className = '' }: { children: string; className?: string }) => (
  <kbd className={`key ${className}`}>{ARROWS.includes(children as (typeof ARROWS)[number]) ? <Icon name={children as IconName} className="size-3" /> : children}</kbd>
)

export type Look = 'hover' | 'pressed'
type ControlProps = ComponentProps<'button'> & {
  /** A filled form. Ink: the one main action of a page. Red: remove, delete. Blue: only the throw to the right. */
  tone?: 'ink' | 'red' | 'blue'
  /** A picture in front of the word. */
  icon?: IconName
  /** A picture at the right end, mostly an arrow. */
  end?: IconName
  /** The key that does the same, as a key cap at the right end. */
  keys?: string
  /** A square with one picture. */
  sq?: boolean
  /** As wide as its place. */
  wide?: boolean
  /** A state the pointer did not cause: the record leans to this decision (hover), or its key was pressed (pressed). */
  look?: Look
}

export const Control = ({ tone, icon, end, keys, sq, wide, look, className, children, ...props }: ControlProps) => (
  <button type="button" {...props} className={cls('ctl', tone, sq && 'sq', wide && 'wide', look, className)}>
    {icon && <Icon name={icon} />}
    {children}
    {end && <Icon name={end} className="end size-4" />}
    {keys && <Key>{keys}</Key>}
  </button>
)

/** The small play control: a square that plays or pauses. `label` says what, for a screen reader. */
export const Play = ({ playing, label, ...props }: Omit<ControlProps, 'children'> & { playing: boolean; label: string }) => (
  <Control sq aria-label={`${playing ? 'Pause' : 'Play'} ${label}`} {...props}>
    <Icon name={playing ? 'pause' : 'play'} />
  </Control>
)

/**
 * The pressed look for 120 ms after a key. `press('keep')` in the key handler,
 * then `look={down === 'keep' ? 'pressed' : undefined}` on the control.
 */
export function usePress<T>() {
  const [down, setDown] = useState<T | null>(null)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const press = (what: T) => {
    clearTimeout(timer.current)
    setDown(what)
    timer.current = window.setTimeout(() => setDown(null), 120)
  }
  return [down, press] as const
}

/** The ink plate under the chosen place. With one `id` for a control, it slides from the old place to the new one. */
const Plate = ({ id }: { id: string }) => <motion.span layoutId={id} className="plate" style={{ borderRadius: 5 }} transition={spring} />

type Options<T> = readonly (readonly [value: T, text: string])[]

/** A choice of one between some places. The label stands inside, the places at the right end. */
export function Pick<T extends string | number>({ label, value, options, onChange, disabled = false, className }: { label: string; value: T; options: Options<T>; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-label={label} className={cls('ctl pick', disabled && 'off', className)}>
      <span className="lab">{label}</span>
      {options.map(([v, text]) => (
        <label key={v} className={cls('opt', v === value && 'on')}>
          {/* A real radio button, so the arrow keys move the choice. */}
          <input type="radio" className="sr-only" name={id} checked={v === value} disabled={disabled} onChange={() => onChange(v)} />
          {v === value && <Plate id={id} />}
          <span>{text}</span>
        </label>
      ))}
    </div>
  )
}

/** A switch: a choice with the places Off and On. A click anywhere on it changes it. `risk`: "On" is red (Allow deleting). */
export function Switch({ label, on, onChange, risk = false, className, ...props }: Omit<ComponentProps<'button'>, 'onChange'> & { label: ReactNode; on: boolean; onChange: (on: boolean) => void; risk?: boolean }) {
  const id = useId()
  return (
    <button type="button" role="switch" aria-checked={on} {...props} className={cls('ctl pick', className)} onClick={() => onChange(!on)}>
      <span className="lab">{label}</span>
      {[false, true].map((place) => (
        <span key={String(place)} className={cls('opt', place === on && 'on', place && risk && 'risk')}>
          {place === on && <Plate id={id} />}
          <span>{place ? 'On' : 'Off'}</span>
        </span>
      ))}
    </button>
  )
}

/** A field to type in. The label stands inside, in grey. All other props go to the input. */
export const Field = ({ label, className, ...props }: ComponentProps<'input'> & { label: string }) => (
  <label className={cls('ctl field', props.disabled && 'off', className)}>
    <span className="lab">{label}</span>
    <input autoComplete="off" {...props} />
  </label>
)

/** A menu: the label in grey, the value, an arrow down. The menu itself is the one of the system. */
export function Menu<T extends string>({ label, value, options, onChange, disabled = false, className }: { label: string; value: T; options: Options<T>; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  return (
    <label className={cls('ctl menu', disabled && 'off', className)}>
      <span className="lab">{label}</span>
      <span className="val">{options.find(([v]) => v === value)?.[1] ?? value}</span>
      <Icon name="down" className="end size-4" />
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
