import type { ReactNode } from 'react'

/** A round progress bar with content in the middle. */
export function Ring({ value, max, label, children }: { value: number; max: number; label: string; children: ReactNode }) {
  return (
    <div className="ring">
      <svg viewBox="0 0 100 100" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <circle cx="50" cy="50" r="46" />
        {value > 0 && <circle className="done" cx="50" cy="50" r="46" pathLength={100} strokeDasharray={`${(value / max) * 100} 100`} />}
      </svg>
      <div>{children}</div>
    </div>
  )
}
