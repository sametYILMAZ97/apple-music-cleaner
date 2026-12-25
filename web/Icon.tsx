import { motion } from 'motion/react'

const PATHS = {
  remove: 'M6 6l12 12M18 6L6 18',
  keep: 'M5 12.5l4.5 4.5L19 7.5',
  later: 'M12 19V5M6 11l6-6 6 6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8.5 6v12M15.5 6v12',
  forward: 'M4 6.5v11l7.5-5.5zM12.5 6.5v11L20 12z',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z',
  back: 'M15 5l-7 7 7 7',
}
export type IconName = keyof typeof PATHS

/** `draw`: the line draws itself when it appears. */
export const Icon = ({ name, className = 'size-[1.4em]', draw = false }: { name: IconName; className?: string; draw?: boolean }) => (
  <svg className={`shrink-0 fill-none stroke-current stroke-[2.2] ${className}`} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
    {draw ? (
      <motion.path d={PATHS[name]} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.25, ease: 'easeOut' }} />
    ) : (
      <path d={PATHS[name]} />
    )}
  </svg>
)
