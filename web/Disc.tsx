import { motion } from 'motion/react'
import type { ReactNode } from 'react'

type Props = { value: number; max: number; label: string; children: ReactNode }

/** Progress around a record. */
export function Ring({ value, max, label, children }: Props) {
  return (
    <div className="relative mx-auto grid aspect-square w-[min(20rem,100%)] place-items-center text-center">
      {children}
      <svg
        className="absolute inset-0 -rotate-90 fill-none stroke-[1.8]"
        viewBox="0 0 100 100"
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <circle className="stroke-line" cx="50" cy="50" r="48.5" />
        {value > 0 && (
          <motion.circle
            className="stroke-later"
            strokeLinecap="round"
            cx="50"
            cy="50"
            r="48.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: value / max }}
            transition={{ type: 'spring', bounce: 0, duration: 1.2 }}
          />
        )}
      </svg>
    </div>
  )
}

/** A record with progress around its edge and content on its label. */
export const Disc = ({ children, ...ring }: Props) => (
  <Ring {...ring}>
    <motion.div
      className="vinyl absolute inset-[4.5%]"
      initial={{ rotate: -200, scale: 0.9 }}
      animate={{ rotate: 0, scale: 1 }}
      transition={{ type: 'spring', bounce: 0, duration: 1.2 }}
    />
    <div className="relative grid size-[56%] place-content-center justify-items-center rounded-full bg-later leading-tight text-ink">{children}</div>
  </Ring>
)
