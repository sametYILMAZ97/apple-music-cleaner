import { motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'
import { cls, spring } from './ui.tsx'

// The one control. A button, a choice, a switch, a field and a menu are the same object: one height, one corner, one look (.ctl and .seg in style.css).

const ARROWS = ['left', 'right', 'up'] as const

/** A key of the keyboard. `left`, `right` and `up` are drawn as arrows. Only for a key the page really has. */
export const Key = ({ children, className = '' }: { children: string; className?: string }) => (
  <kbd className={`key ${className}`}>{ARROWS.includes(children as (typeof ARROWS)[number]) ? <Icon name={children as IconName} className="size-3" /> : children}</kbd>
)

export type Look = 'hover' | 'pressed'
type ControlProps = ComponentProps<'button'> & {
  /** A filled form. Blue: the one main action of a page, and Keep. Red: remove, delete. */
  tone?: 'red' | 'blue'
  /** A picture in front of the word. */
  icon?: IconName
  /** A picture after the word, mostly an arrow: the control opens something. */
  end?: IconName
  /** The key that does the same, as a key cap in front of the word. Only the right arrow stands after it: it points the way the record goes. */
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
    {keys && keys !== 'right' && <Key>{keys}</Key>}
    {icon && <Icon name={icon} />}
    {children}
    {end && <Icon name={end} />}
    {keys === 'right' && <Key>right</Key>}
  </button>
)

/** A small lamp: grey, blue or red. */
export const Led = ({ tone }: { tone?: 'blue' | 'red' }) => <i className={cls('led', tone)} aria-hidden />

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

/** The light plate under the chosen place. With one `id` for a control, it slides from the old place to the new one. */
const Plate = ({ id }: { id: string }) => <motion.span layoutId={id} className="plate" style={{ borderRadius: 4 }} transition={spring} />

type Options<T> = readonly (readonly [value: T, text: string])[]

/** A choice of one between some places. The label stands in front of it. */
export function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: Options<T>; onChange: (value: T) => void }) {
  const id = useId()
  return (
    <div className="lab-row">
      <span aria-hidden>{label}</span>
      <div role="radiogroup" aria-label={label} className="seg">
        {options.map(([v, text]) => (
          <label key={v} className={cls(v === value && 'on')}>
            {/* A real radio button, so the arrow keys move the choice. */}
            <input type="radio" className="sr-only" name={id} checked={v === value} onChange={() => onChange(v)} />
            {v === value && <Plate id={id} />}
            <span>{text}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/**
 * A switch: a choice with the places Off and On. A click anywhere on it changes it. `risk`: the lamp of "On" is red (Allow deleting).
 * The label stands at the left, with a line of text below it (`text`).
 */
export function Switch({ label, text, on, onChange, risk = false, ...props }: Omit<ComponentProps<'button'>, 'onChange' | 'className'> & { label: ReactNode; text?: ReactNode; on: boolean; onChange: (on: boolean) => void; risk?: boolean }) {
  const id = useId()
  return (
    <div className="opt">
      <div>
        <label htmlFor={id}>{label}</label>
        {text}
      </div>
      <button type="button" role="switch" id={id} aria-checked={on} {...props} className="seg switch" onClick={() => onChange(!on)}>
        {[false, true].map((place) => (
          <span key={String(place)} className={cls(place === on && 'on')}>
            {place === on && (
              <>
                <Plate id={`${id}plate`} />
                <Led tone={!on ? undefined : risk ? 'red' : 'blue'} />
              </>
            )}
            <span>{place ? 'On' : 'Off'}</span>
          </span>
        ))}
      </button>
    </div>
  )
}

/** A field to type in. The label stands in front of it, or `above` it. All other props go to the input. */
export const Field = ({ label, above = false, ...props }: Omit<ComponentProps<'input'>, 'className'> & { label: string; above?: boolean }) => (
  <label className={cls('lab-row', above && 'above')}>
    <span>{label}</span>
    <span className={cls('ctl input', props.disabled && 'off')}>
      <input autoComplete="off" {...props} />
    </span>
  </label>
)

/** A menu: the label in front, the value, two small arrows. The menu itself is the one of the system. */
export function Menu<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Options<T>; onChange: (value: T) => void }) {
  return (
    <label className="lab-row">
      <span>{label}</span>
      <span className="ctl input">
        <span className="val" aria-hidden>{options.find(([v]) => v === value)?.[1] ?? value}</span>
        <Icon name="chevron" />
        <select value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      </span>
    </label>
  )
}
