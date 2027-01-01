import { useLayoutEffect, type RefObject } from 'react'
import { fitText } from './ui.tsx'

// What css alone cannot do on the start page: the sizes of the big number and of the record, and how the page gives way in a low window.

const find = (box: HTMLElement, name: string) => box.querySelector<HTMLElement>(`.${name}`)
const inside = (panel: HTMLElement) => panel.clientWidth - 2 * parseFloat(getComputedStyle(panel).paddingLeft)

/** How far the last part of a panel stands below its padding, in px. A sheet lies over the page and does not count. */
function over(panel: HTMLElement) {
  const last = [...panel.children].filter((el) => el.tagName !== 'DIALOG' && el.getBoundingClientRect().height > 0).at(-1)
  if (!last) return 0
  const { paddingBottom } = getComputedStyle(panel)
  return last.getBoundingClientRect().bottom - (panel.getBoundingClientRect().bottom - 1 - parseFloat(paddingBottom))
}

/** The record is as high as the panel, at most 46 % of its width. With a long title it gives room to the words, so the panel takes about a third of the window. */
function fitRecord(panel: HTMLElement) {
  const [record, words] = [find(panel, 'st-record')!, find(panel, 'st-words')!]
  if (!record.offsetWidth) return
  const width = inside(panel)
  for (const share of [0.46, 0.4, 0.34]) {
    // Without its own height the record cannot make the panel higher.
    record.style.marginBlock = '-999px'
    let size = Math.floor(width * share)
    for (;;) {
      record.style.width = `${size}px`
      const room = Math.max(120, words.clientHeight)
      if (size <= room) break
      size = Math.min(size - 1, room)
    }
    record.style.marginBlock = ''
    if (panel.offsetHeight <= innerHeight * 0.34) break
  }
}

/** "34 of 50 songs done" stands on one line. The words get smaller, and only when they are at 12 px the number does. */
function fitDone(line: HTMLElement) {
  const count = find(line, 'st-count')!
  line.style.fontSize = count.style.fontSize = ''
  const fits = () => line.scrollWidth <= line.clientWidth
  const px = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize)
  if (fitText(line, px(line), 12, fits) === null) fitText(count, px(count), 24, fits)
}

/** When the seven rows do not fit, artist and genre share one row. The long hint only stands in a field that is wide enough for it. */
function fitOther(panel: HTMLElement) {
  const name = panel.querySelector<HTMLInputElement>('input[list]')
  if (!name) return
  panel.toggleAttribute('data-tight', false)
  panel.toggleAttribute('data-tight', innerWidth >= 1024 && over(panel.firstElementChild as HTMLElement) > 1)
  name.placeholder = name.clientWidth < 255 ? 'Type a name' : 'Type a name, or leave it for all artists'
}

/** The big number is as wide as the panel and at most 30 % of the window. In a low window "After that" goes first, then the number gets smaller. */
function fitOpen(panel: HTMLElement) {
  const [count, after] = [find(panel, 'st-big'), find(panel, 'st-after')]
  if (after) after.hidden = false
  const high = () => over(panel) <= 1
  // The last number has a little air at its right side.
  const size = count && fitText(count, innerHeight * 0.3, 40, () => count.offsetWidth <= inside(panel) * 1.02)
  if (after && !high()) after.hidden = true
  if (count && !high()) fitText(count, size ?? 40, 40, high)
}

function fit(page: HTMLElement) {
  const panels = find(page, 'panels')!
  const area = (name: string) => panels.querySelector<HTMLElement>(`[data-area="${name}"]`)
  const sizes = () => {
    const [round, other, open] = [area('round'), area('other'), area('open')]
    if (round && find(round, 'st-record')) fitRecord(round)
    const done = round && find(round, 'st-done')
    if (done) fitDone(done)
    if (other) fitOther(other)
    // Last: the round above took its room, the number takes the rest.
    if (open) fitOpen(open)
  }
  panels.style.removeProperty('--tall')
  sizes()
  // Very long texts in a low window: the page gets higher and scrolls, so nothing is cut.
  const form = find(panels, 'st-other')
  const more = Math.max(...[...panels.querySelectorAll<HTMLElement>('.panel'), ...(form ? [form] : [])].map(over))
  if (innerWidth >= 1024 && more > 1) {
    panels.style.setProperty('--tall', `${Math.ceil(find(panels, 'col')!.clientHeight + more)}px`)
    sizes()
  }
}

/** Sets all sizes again when `state` changes, when a panel or its text changes its size, and when the letters are there. */
export function useFit(page: RefObject<HTMLElement | null>, state: unknown) {
  useLayoutEffect(() => {
    const el = page.current!
    const again = () => fit(el)
    again()
    const watch = new ResizeObserver(again)
    for (const part of el.querySelectorAll('.panels, .panels .panel, .st-opts')) watch.observe(part)
    let gone = false
    void document.fonts.ready.then(() => gone || again())
    return () => {
      gone = true
      watch.disconnect()
    }
  }, [state])
}
