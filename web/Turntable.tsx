import { motion } from 'motion/react'
import type { ReactNode } from 'react'

/** The drawing is 400 wide and 320 high. The arm turns around this point. */
const PIVOT = { x: 335, y: 72 }
/** The direction of the arm in degrees: on its rest, at the first groove, and at the last one. */
const REST = 106
const FIRST = 117
const LAST = 131.6

/** A record player, seen from above. The arm shows the progress: it moves over the record from the edge to the label. */
export function Turntable({ value, max, label, children }: { value: number; max: number; label: string; children: ReactNode }) {
  const angle = max ? FIRST + (LAST - FIRST) * Math.min(1, value / max) : REST
  return (
    <div className="relative aspect-[5/4] w-full select-none" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      {/* The plinth: a walnut frame around a dark metal plate. */}
      <div className="wood absolute inset-0 rounded-[1.3rem] shadow-[0_34px_50px_-12px_#000,inset_0_1px_0_#ffe3c166,inset_0_-7px_10px_#0009]" />
      <div className="absolute inset-x-[1.9%] inset-y-[2.4%] rounded-[0.95rem] bg-linear-160 from-[#37383d] to-[#1a1b1e] inset-shadow-[0_1px_0_#ffffff2e] shadow-[0_0_0_1px_#000a]" />
      <svg viewBox="0 0 400 320" className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <radialGradient id="tt-platter">
            <stop offset="0.9" stopColor="#8c8e94" />
            <stop offset="0.955" stopColor="#e4e5e8" />
            <stop offset="1" stopColor="#6d6f75" />
          </radialGradient>
          <linearGradient id="tt-tube" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4f5f7" />
            <stop offset="0.5" stopColor="#b3b5bb" />
            <stop offset="1" stopColor="#5d5f65" />
          </linearGradient>
          <linearGradient id="tt-weight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8f9197" />
            <stop offset="0.35" stopColor="#4a4b50" />
            <stop offset="1" stopColor="#1c1d20" />
          </linearGradient>
          <radialGradient id="tt-knob" cx="0.35" cy="0.3">
            <stop offset="0" stopColor="#f1f2f4" />
            <stop offset="1" stopColor="#6c6e74" />
          </radialGradient>
        </defs>
        {/* The platter, with the dots on its edge that show the speed, and the rubber mat. */}
        <circle cx="150" cy="160" r="141" fill="#0009" />
        <circle cx="150" cy="160" r="138" fill="url(#tt-platter)" />
        <circle cx="150" cy="160" r="133.6" fill="none" stroke="#1b1c1e" strokeWidth="4.4" strokeDasharray="1.5 2.7" />
        <circle cx="150" cy="160" r="129.5" fill="#0c0c0d" />
        {/* The rest for the arm. */}
        <rect x="270" y="225" width="20" height="14" rx="3.5" fill="#0e0e0f" />
        <rect x="273.5" y="229.5" width="13" height="5" rx="2.5" fill="#414248" />
        {/* The lamp is on, and the speed is engraved next to it. */}
        <circle cx="24" cy="296" r="7" fill="#ff6a5c" opacity="0.22" />
        <circle cx="24" cy="296" r="2.8" fill="#ff8a7d" />
        <text x="35" y="299.4" fontSize="9.5" fill="#a3a4ab" fontFamily="var(--font-display)" fontWeight="600">
          33⅓
        </text>
      </svg>

      <div className="absolute top-[10.625%] left-[6%] aspect-square w-[63%]">
        <span className="grooves absolute inset-0 shadow-[0_3px_9px_#000]" />
        <span className="absolute inset-1/4 rounded-full bg-later" />
        <span className="shine absolute inset-0" />
        {/* The label. The middle row stays free for the hole. */}
        <div className="absolute inset-1/4 grid grid-rows-[1fr_16%_1fr] justify-items-center text-center leading-none text-ink">{children}</div>
        <span className="absolute top-1/2 left-1/2 size-[2.8%] -translate-1/2 rounded-full bg-radial-[at_35%_30%] from-white to-[#6f7177] shadow-[0_1px_2px_#000]" />
      </div>

      {/* The shadow stays below the arm while the arm turns. Clipped, or the turned box would make a narrow page wider. */}
      <div className="absolute inset-0 overflow-clip drop-shadow-[4px_9px_5px_#000b]" aria-hidden>
        <motion.div
          className="size-full"
          style={{ transformOrigin: `${PIVOT.x / 4}% ${PIVOT.y / 3.2}%` }}
          initial={{ rotate: REST }}
          animate={{ rotate: angle }}
          transition={{ type: 'spring', bounce: 0, duration: 1.6, delay: 0.4 }}
        >
          <svg viewBox="0 0 400 320" className="size-full overflow-visible">
            <g transform={`translate(${PIVOT.x} ${PIVOT.y})`}>
              <circle r="22" fill="#0f0f10" />
              <circle r="17" fill="#2b2c30" />
              {/* The weight at the back holds the arm in balance. */}
              <rect x="-50" y="-11" width="28" height="22" rx="4.5" fill="url(#tt-weight)" />
              <rect x="-42" y="-11" width="1.6" height="22" fill="#0007" />
              <rect x="-24" y="-3" width="26" height="6" fill="#8d8f96" />
              <rect x="0" y="-2.7" width="176" height="5.4" rx="2.7" fill="url(#tt-tube)" />
              <g transform="translate(173 0) rotate(20)">
                <rect x="-3" y="-8" width="33" height="16" rx="2.5" fill="#151617" />
                <rect x="3" y="-5" width="21" height="10" rx="1.5" fill="#2e2f33" />
                <path d="M13 8L25 21" stroke="#c6c8ce" strokeWidth="2.4" strokeLinecap="round" />
              </g>
              <circle r="11" fill="url(#tt-knob)" />
              <circle r="4" fill="#2b2c30" />
            </g>
          </svg>
        </motion.div>
      </div>
    </div>
  )
}
