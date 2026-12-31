import { motion } from 'motion/react'
import type { ReactNode } from 'react'

/** The top of the player is drawn 400 wide and 320 deep. The arm turns around this point. */
const PIVOT = { x: 335, y: 74 }
/** The direction of the arm in degrees: on its rest, at the first groove, and at the last one. */
const REST = 106
const FIRST = 117
const LAST = 131.6

/**
 * A record player, seen from the front and a little from above: a black body with a silver front.
 * The arm shows the progress: it moves over the record from the edge to the label.
 */
export function Turntable({ value, max, label, children }: { value: number; max: number; label: string; children: ReactNode }) {
  const angle = max ? FIRST + (LAST - FIRST) * Math.min(1, value / max) : REST
  return (
    <div className="@container w-full select-none" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      {/* The eye is above the back edge. The distance follows the width, so a small player has the same shape as a big one. */}
      <div className="relative aspect-[10/6.7]" style={{ perspective: '260cqw', perspectiveOrigin: '50% 0%' }}>
        <div className="absolute inset-x-[4%] bottom-[1%] h-[12%] rounded-[50%] bg-black blur-[min(5cqw,1.5rem)]" />
        {/* The top lies back. The front hangs down from its near edge. */}
        <div className="absolute inset-x-[8%] top-0 aspect-[5/4] origin-top" style={{ transform: 'rotateX(50deg)', transformStyle: 'preserve-3d' }}>
          <div className="absolute inset-0 rounded-t-[4%_5%] rounded-b-[1%] bg-linear-170 from-[#303135] via-[#1d1e21] to-[#141517] inset-shadow-[0_1px_0_#ffffff40,0_0_0_1px_#000]" />
          <svg viewBox="0 0 400 320" className="absolute inset-0 size-full" aria-hidden>
            <defs>
              {/* Polished metal throws back the room: light and dark bands. */}
              <linearGradient id="tt-rim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fafbfc" />
                <stop offset="0.22" stopColor="#8b8d93" />
                <stop offset="0.42" stopColor="#eceded" />
                <stop offset="0.6" stopColor="#6b6d73" />
                <stop offset="0.8" stopColor="#d9dadd" />
                <stop offset="1" stopColor="#7c7e84" />
              </linearGradient>
              <linearGradient id="tt-tube" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="0.45" stopColor="#b9bbc1" />
                <stop offset="1" stopColor="#5f6167" />
              </linearGradient>
              <linearGradient id="tt-black" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3a3b3f" />
                <stop offset="0.5" stopColor="#1a1b1d" />
                <stop offset="1" stopColor="#0b0b0c" />
              </linearGradient>
              <radialGradient id="tt-base" cx="0.4" cy="0.3">
                <stop offset="0" stopColor="#3b3c40" />
                <stop offset="1" stopColor="#141517" />
              </radialGradient>
            </defs>
            {/* The platter: a polished rim around a black felt mat. */}
            <circle cx="150" cy="160" r="142" fill="#000" opacity="0.55" />
            <circle cx="150" cy="160" r="139.5" fill="url(#tt-rim)" />
            <circle cx="150" cy="160" r="139.5" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.7" />
            <circle cx="150" cy="160" r="131.5" fill="#0e0e0f" stroke="#000" strokeWidth="1.5" />
            {/* The holder for the adapter of small records. */}
            <circle cx="34" cy="36" r="15" fill="url(#tt-base)" stroke="#000" />
            <circle cx="34" cy="36" r="9" fill="#0c0c0d" stroke="#4a4b50" strokeWidth="0.8" />
            <circle cx="34" cy="36" r="3.4" fill="#2c2d30" />
            {/* The arm stands on a round base, with its rest next to it. */}
            <circle cx={PIVOT.x} cy={PIVOT.y} r="33" fill="url(#tt-base)" stroke="#000" />
            <circle cx={PIVOT.x} cy={PIVOT.y} r="33" fill="none" stroke="#fff" strokeWidth="0.7" opacity="0.18" />
            <rect x="279" y="229" width="19" height="13" rx="3" fill="#0a0a0b" stroke="#3a3b3f" strokeWidth="0.7" />
            {/* The switch for the size of the record. */}
            <rect x="330" y="272" width="38" height="17" rx="3.5" fill="#0a0a0b" stroke="#3a3b3f" strokeWidth="0.7" />
            <rect x="334" y="275" width="15" height="11" rx="2.5" fill="url(#tt-black)" />
          </svg>

          <div className="absolute top-[10.625%] left-[6%] aspect-square w-[63%]">
            <span className="grooves absolute inset-0 shadow-[0_2px_6px_#000]" />
            <span className="absolute inset-1/4 rounded-full bg-later" />
            <span className="shine absolute inset-0" />
            {/* The label. The middle row stays free for the hole. */}
            <div className="absolute inset-1/4 grid grid-rows-[1fr_16%_1fr] justify-items-center text-center leading-none text-ink">{children}</div>
            <span className="absolute top-1/2 left-1/2 size-[3.2%] -translate-1/2 rounded-full bg-radial-[at_35%_30%] from-white to-[#6f7177] shadow-[0_1px_2px_#000]" />
          </div>

          {/* The shadow stays below the arm while the arm turns. Clipped, or the turned box would make a narrow page wider. */}
          <div className="absolute inset-0 overflow-clip drop-shadow-[3px_8px_4px_#000c]" aria-hidden>
            <motion.div
              className="size-full"
              style={{ transformOrigin: `${PIVOT.x / 4}% ${PIVOT.y / 3.2}%` }}
              initial={{ rotate: REST }}
              animate={{ rotate: angle }}
              transition={{ type: 'spring', bounce: 0, duration: 1.6, delay: 0.4 }}
            >
              <svg viewBox="0 0 400 320" className="size-full overflow-visible">
                <g transform={`translate(${PIVOT.x} ${PIVOT.y})`}>
                  {/* The weight at the back holds the arm in balance. */}
                  <rect x="-56" y="-12" width="32" height="24" rx="4" fill="url(#tt-black)" />
                  {[-50, -45, -40, -35, -30].map((x) => (
                    <rect key={x} x={x} y="-12" width="1.4" height="24" fill="#fff" opacity="0.1" />
                  ))}
                  <rect x="-26" y="-3.2" width="20" height="6.4" fill="#8d8f96" />
                  <rect x="12" y="-2.8" width="166" height="5.6" rx="2.8" fill="url(#tt-tube)" />
                  {/* The black block the arm turns in. */}
                  <rect x="-17" y="-16" width="34" height="32" rx="6" fill="url(#tt-black)" stroke="#000" strokeWidth="0.8" />
                  <rect x="-13" y="-12" width="26" height="9" rx="3" fill="#fff" opacity="0.07" />
                  <g transform="translate(174 0) rotate(20)">
                    <rect x="-3" y="-8" width="31" height="16" rx="2.5" fill="url(#tt-black)" stroke="#000" strokeWidth="0.6" />
                    <rect x="20" y="-6" width="10" height="12" rx="1.5" fill="#e9e9e6" />
                    <path d="M11 8L23 21" stroke="#d2d4d9" strokeWidth="2.4" strokeLinecap="round" />
                  </g>
                </g>
              </svg>
            </motion.div>
          </div>

          {/* The front: brushed silver, with the buttons for the speed, start, stop and the lift. */}
          <div className="absolute inset-x-0 top-full aspect-[400/70] origin-top" style={{ transform: 'rotateX(-90deg)' }}>
            <svg viewBox="0 0 400 70" className="size-full" aria-hidden>
              <defs>
                <linearGradient id="tt-front" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#f1f2f3" />
                  <stop offset="0.12" stopColor="#c9cbcf" />
                  <stop offset="0.7" stopColor="#a7a9ae" />
                  <stop offset="1" stopColor="#8a8c91" />
                </linearGradient>
                <radialGradient id="tt-button" cx="0.4" cy="0.3">
                  <stop offset="0" stopColor="#fbfbfc" />
                  <stop offset="0.7" stopColor="#b4b6bb" />
                  <stop offset="1" stopColor="#7d7f85" />
                </radialGradient>
                <pattern id="tt-brush" width="400" height="2" patternUnits="userSpaceOnUse">
                  <rect width="400" height="1" fill="#fff" opacity="0.14" />
                </pattern>
              </defs>
              <rect width="400" height="70" rx="4" fill="#0d0d0e" />
              <rect x="1.5" y="0" width="397" height="58" rx="3" fill="url(#tt-front)" />
              <rect x="1.5" y="0" width="397" height="58" rx="3" fill="url(#tt-brush)" />
              {[42, 286, 322, 358].map((x) => (
                <g key={x}>
                  <circle cx={x} cy="29" r="15" fill="#5a5c61" />
                  <circle cx={x} cy="29" r="13.4" fill="#1c1d1f" />
                  <circle cx={x} cy="29" r="10" fill="url(#tt-button)" />
                </g>
              ))}
              {/* The name is engraved where the maker's would be. */}
              <text x="170" y="35" textAnchor="middle" fontSize="17" fontWeight="700" letterSpacing="-0.2" fill="#3b3c40" fontFamily="var(--font-display)">
                Keep or remove
              </text>
            </svg>
          </div>
        </div>
      </div>
    </div>
  )
}
