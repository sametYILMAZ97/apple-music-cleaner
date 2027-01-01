import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from './Icon.tsx'
import { number } from './measure.ts'

/** No bounce. For everything I did not throw. */
export const spring = { type: 'spring', bounce: 0, duration: 0.4 } as const
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** The soft spring, or no time at all for someone who wants no motion. For a height or a size: Motion only stops moves by itself. */
export const soft = () => (calm() ? { duration: 0 } : spring)

/** Class names without the empty ones. */
export const cls = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')

/** The width and height of an element, also after the window changed. 0 x 0 while it is closed. `parent`: of its parent. */
export function useSize(box: RefObject<HTMLElement | null>, parent = false) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = parent ? box.current?.parentElement : box.current
    if (!el) return
    const measure = () => setSize((old) => (old.width === el.clientWidth && old.height === el.clientHeight ? old : { width: el.clientWidth, height: el.clientHeight }))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return size
}

/**
 * A big number. `className` gives the size.
 * A new value moves it up by 6 px and back. `rise`: it counts up from 0 once, when the page opens.
 */
export function Numeral({ value, rise = false, className = '' }: { value: number; rise?: boolean; className?: string }) {
  const shown = useMotionValue(rise && !calm() ? 0 : value)
  const text = useTransform(shown, (v) => number(Math.round(v)))
  const y = useMotionValue(0)
  const opened = useRef(false)
  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      if (shown.get() !== value) return animate(shown, value, { duration: 0.6, ease: 'easeOut' }).stop
      return
    }
    shown.jump(value)
    if (calm()) return
    y.jump(-6)
    return animate(y, 0, spring).stop
  }, [value])
  return (
    <motion.span className={`num ${className}`} style={{ y }}>
      {text}
    </motion.span>
  )
}

/**
 * The largest size from `max` down to `min` px (steps of 4 %) at which `ok` is true. It sets the size of the element while it looks.
 * Null when none fits; then the element keeps the last size. Call it in a layout effect, and again when the fonts are there.
 */
export function fitText(el: HTMLElement, max: number, min: number, ok: () => boolean) {
  for (let size = max; size >= min; size = Math.min(size - 1, size * 0.96)) {
    el.style.fontSize = `${size.toFixed(1)}px`
    if (ok()) return size
  }
  return null
}

/** Facts between lines, on a panel: the label at the left, the value at the right end. */
export const Ruled = ({ children }: { children: ReactNode }) => <dl className="ruled">{children}</dl>
/** One row of the facts. `measure`: the value is a year, a time or a count, in typewriter letters. `warn`: label and value are a warning. */
export const Fact = ({ label, measure = false, warn = false, children }: { label: ReactNode; measure?: boolean; warn?: boolean; children: ReactNode }) => (
  <div className={cls('fact', warn && 'alert')}>
    <dt>{label}</dt>
    <dd className={measure ? 'mono' : undefined}>{children}</dd>
  </div>
)

/** A warning line: the sign, then the text. On a strong colour it has the colour of the letters there. */
export const Warn = ({ className = '', children }: { className?: string; children: ReactNode }) => (
  <p className={`warn ${className}`}>
    <Icon name="warn" />
    <span>{children}</span>
  </p>
)
