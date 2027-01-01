import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { fieldRoom } from './RunMeasure.ts'
import { cls, fitText } from './ui.tsx'

/** In one column the heap has this height, and the panel grows with its words. Run.css keeps the room free. */
const HEAP = 150
/** With little room the large letters and the record get smaller in these steps. */
const STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5]
const LOW = 24

/**
 * One line as large as the panel allows: from `share` of the height of the window, but not more than `most` px.
 * It gets its size from the `Words` around it.
 */
export const Fit = ({ as: Tag = 'div', share, most, className, label, children }: { as?: 'div' | 'h1'; share: number; most: number; className: string; label?: string; children: ReactNode }) => (
  <Tag data-share={share} data-most={most} className={cls('big', className)} role={label && 'img'} aria-label={label}>
    {children}
  </Tag>
)

/**
 * The words of the left panel. On the red field they share the height above the heap, with the same space between them.
 * `top`: how high the heap lies now, in px. `onRoom`: how high it may get. Without `onRoom` there is no heap, and the words are only as high as they are.
 */
export function Words({ top, onRoom, children }: { top?: number; onRoom?: (high: number) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  /** For one size of the panel the words and the heap never get more room again. So a short title after a long one moves nothing. */
  const least = useRef({ size: '', step: 0, high: Infinity })
  const now = useRef({ top, onRoom })
  now.current = { top, onRoom }

  const place = () => {
    const words = box.current
    const panel = words?.closest<HTMLElement>('.panel')
    if (!words || !panel) return
    const { top, onRoom } = now.current
    const narrow = matchMedia('(max-width: 1023px)').matches
    const size = `${panel.clientWidth} ${narrow || panel.clientHeight}`
    if (least.current.size !== size) {
      least.current = { size, step: 0, high: Infinity }
      words.classList.remove('soft')
    }
    const above = parseFloat(getComputedStyle(panel).paddingTop)
    const lines = [...words.querySelectorAll<HTMLElement>('[data-most]')]
    const fit = (k: number) => {
      words.style.setProperty('--k', String(k))
      for (const el of lines) fitText(el, Math.min(innerHeight * Number(el.dataset.share), Number(el.dataset.most)) * k, LOW, () => el.offsetWidth <= words.clientWidth)
      return fieldRoom(panel.clientHeight - above, [...words.children].reduce((sum, e) => sum + (e as HTMLElement).offsetHeight, 0))
    }
    let room = fit(STEPS[least.current.step])
    if (!onRoom) return
    if (narrow) {
      words.style.height = ''
      return onRoom(HEAP)
    }
    while (room.tight && least.current.step < STEPS.length - 1) room = fit(STEPS[++least.current.step])
    least.current.high = Math.min(least.current.high, room.high)
    onRoom(least.current.high)
    if (top === undefined) return
    words.style.height = `${room.tall(Math.min(top, least.current.high))}px`
    // The first place is there at once. Later the words follow the heap.
    requestAnimationFrame(() => words.classList.add('soft'))
  }

  useLayoutEffect(place)
  useLayoutEffect(() => {
    const words = box.current!
    const watch = new ResizeObserver(place)
    watch.observe(words.closest('.panel')!)
    // A new number is drawn one frame later, and it can be wider than the old one.
    for (const el of words.querySelectorAll('[data-most]')) watch.observe(el)
    void document.fonts.ready.then(place)
    return () => watch.disconnect()
  }, [])

  return (
    <div ref={box} className="ru-words">
      {children}
    </div>
  )
}
