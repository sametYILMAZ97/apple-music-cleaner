import { animate, motion, useMotionValue, useTransform, type HTMLMotionProps } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'

/** No bounce. For everything I did not throw. */
export const spring = { type: 'spring', bounce: 0, duration: 0.4 } as const
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const KINDS = {
  primary: 'min-h-14 rounded-full bg-paper px-6 font-semibold text-ink shadow-[inset_0_-3px_0_#0000001f,0_8px_20px_#0006]',
  danger: 'min-h-14 rounded-full bg-remove px-6 font-semibold text-ink shadow-[inset_0_-3px_0_#0000001f,0_8px_20px_#0006]',
  quiet: 'min-h-12 rounded-full bg-raised px-5 inset-shadow-[0_1px_0_#ffffff14]',
  round: 'grid size-12 shrink-0 place-items-center rounded-full bg-raised/80',
  bare: '',
}

export const Button = ({ kind = 'quiet', className = '', ...props }: HTMLMotionProps<'button'> & { kind?: keyof typeof KINDS }) => (
  <motion.button
    whileTap={{ scale: 0.95 }}
    transition={{ type: 'spring', bounce: 0.3, duration: 0.3 }}
    className={`transition-opacity disabled:opacity-35 ${KINDS[kind]} ${className}`}
    {...props}
  />
)

/** One look for everything I can fill in or choose: as high as a button, round ends, the same grey. */
export const control = 'h-12 rounded-full bg-raised text-base text-paper inset-shadow-[0_1px_0_#ffffff14]'
export const field = `${control} w-full px-5 placeholder:text-muted`

/** Counts from the old number to the new one. */
export function Count({ value }: { value: number }) {
  const shown = useMotionValue(value)
  const text = useTransform(shown, (v) => Math.round(v).toLocaleString('en'))
  useEffect(() => {
    if (calm()) return shown.jump(value)
    return animate(shown, value, spring).stop
  }, [value])
  return <motion.span className="tabular-nums">{text}</motion.span>
}

const TONES = { plain: '', keep: 'text-keep', remove: 'text-remove' }

export const Stats = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <dl className={`grid auto-cols-fr grid-flow-col divide-x divide-line ${className}`}>{children}</dl>
)
export const Stat = ({ label, value, tone = 'plain' }: { label: string; value: number; tone?: keyof typeof TONES }) => (
  <div className="flex flex-col-reverse justify-end px-4 first:pl-0 last:pr-0">
    <dt className="text-sm leading-tight text-muted">{label}</dt>
    <dd className={`text-2xl font-semibold tracking-tight ${TONES[tone]}`}><Count value={value} /></dd>
  </div>
)

export function Bar({ value, max, label, className = '' }: { value: number; max: number; label: string; className?: string }) {
  return (
    <div
      className={`h-1 overflow-hidden rounded-full ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <motion.div className="h-full origin-left rounded-full bg-current" initial={false} animate={{ scaleX: max ? value / max : 0 }} transition={spring} />
    </div>
  )
}

/** Opens a gap for itself, so the page below does not jump. `reveal` scrolls it into view. */
export function Notice({ children, reveal = false }: { children: ReactNode; reveal?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <motion.div
      ref={box}
      role="alert"
      className="overflow-hidden"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      transition={spring}
      // The message is above the button I clicked.
      onAnimationComplete={() => reveal && box.current?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })}
    >
      <div className="flex flex-wrap gap-3 rounded-2xl bg-warn/12 p-4 text-warn [&>p]:basis-full">{children}</div>
    </motion.div>
  )
}

export const Empty = ({ icon, title, children }: { icon?: IconName; title: string; children: ReactNode }) => (
  <section className="grid justify-items-center gap-3 px-4 py-14 text-center wrap-anywhere">
    {icon && (
      <span className="vinyl grid size-28 place-items-center">
        <span className="grid size-14 place-items-center rounded-full bg-later text-ink">
          <Icon name={icon} draw />
        </span>
      </span>
    )}
    <h2 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h2>
    {children}
  </section>
)

/** A wooden board, seen from the front. Crates and broken records are on it. */
/** `className` places it. */
export const Shelf = ({ className = 'relative' }: { className?: string }) => (
  <div className={`wood h-7 shadow-[0_-10px_30px_#0009] ${className}`} aria-hidden>
    <span className="absolute inset-0 bg-linear-to-b from-transparent to-black/55" />
    {/* Its upper face. */}
    <span className="absolute inset-x-0 top-0 h-2 border-b border-[#2a170b]/80 bg-[#c2925f] inset-shadow-[0_1px_0_#fff3e0b3]" />
  </div>
)

/** Moves only while something plays. */
export const Playing = () => (
  <span className="inline-flex h-3 items-end gap-0.5" aria-hidden>
    {[0, -400, -700].map((delay) => (
      <span key={delay} className="h-full w-0.5 origin-bottom animate-bar rounded-full bg-current motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
    ))}
  </span>
)
