import type { ReactNode } from 'react'

const line = (d: string, width = 1.7) => <path d={d} fill="none" stroke="currentColor" strokeWidth={width} />
const fill = (d: string) => <path d={d} fill="currentColor" />

/** Small pictures for controls, drawn in a box of 16 and 16 px large without another size. */
const ICONS = {
  play: fill('M4 2.5v11l9.5-5.5z'),
  pause: fill('M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z'),
  stop: fill('M3.5 3.5h9v9h-9z'),
  note: fill('M6 2.5l7-1.5v9.2a2.3 2.3 0 1 1-1.5-2.1V4.3L7.5 5.2v7a2.3 2.3 0 1 1-1.5-2.1z'),
  undo: line('M6 3 2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6'),
  left: line('M7 3 2 8l5 5M2.5 8H14'),
  right: line('M9 3l5 5-5 5M13.5 8H2'),
  up: line('M3 7l5-5 5 5M8 2.5V14'),
  down: line('M4 6.2 8 10l4-3.8'),
  check: line('M2.5 8.5 6.2 12 13.5 4', 1.9),
  /** Two small arrows: a menu. */
  chevron: line('M5 6.2 8 3.2l3 3M5 9.8l3 3 3-3', 1.5),
  /** A short line: not liked there. */
  dash: line('M3 8h10', 2),
  folder: line('M1.5 3.5h4.2l1.5 1.8h7.3v7.7h-13z', 1.5),
  warn: (
    <>
      {line('M8 1.8 15 14H1z', 1.5)}
      {line('M8 6.2v4M8 11.4v1.2', 1.6)}
    </>
  ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

export const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  <svg className={`ic ${className}`} viewBox="0 0 16 16" aria-hidden>
    {ICONS[name]}
  </svg>
)
