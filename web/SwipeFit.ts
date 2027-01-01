import { columnRecord, roomAt, type Stage } from './SwipeMeasure.ts'
import { fitText } from './ui.tsx'

// How the texts of the swipe page give way, until all of it fits beside the ring. They change the elements before the page is drawn.

const all = (box: HTMLElement, what: string) => [...box.querySelectorAll<HTMLElement>(what)].filter((e) => e.offsetParent)
const inner = (e: HTMLElement) => {
  const range = document.createRange()
  range.selectNodeContents(e)
  return [...range.getClientRects()]
}

/** The title takes the largest size at which title and artist end above the middle, and no word is wider than its line. */
export function fitTitle(corner: HTMLElement, stage: Stage) {
  const title = corner.querySelector('h1')!
  const artist = title.nextElementSibling as HTMLElement
  const page = corner.parentElement!.getBoundingClientRect()
  const top = corner.getBoundingClientRect().top
  const high = stage.height / 2 - stage.inset - 34
  /** Each line ends before the ring. A word that is too wide goes below the free circle, or over it. */
  const clear = (e: HTMLElement) => inner(e).every((line) => line.right - page.left <= stage.inset + roomAt(stage, line.bottom - page.top) + 3)
  const fits = () => artist.getBoundingClientRect().bottom - top <= high && title.getBoundingClientRect().top <= top + 2 && clear(title) && clear(artist)
  const most = Math.min(stage.width * 0.125, 168)
  const lines = () => {
    const { paddingTop, lineHeight } = getComputedStyle(artist)
    return Math.round((artist.offsetHeight - parseFloat(paddingTop)) / parseFloat(lineHeight))
  }
  delete corner.dataset.break
  // An artist of more than three lines gets smaller, and the title is fitted again.
  for (const less of ['1', '0.85', '0.72']) {
    corner.style.setProperty('--less', less)
    if (fitText(title, most, 20, fits) && lines() <= 3) return
  }
  if (fits()) return
  // The last step: one word is too long, so it may break.
  corner.dataset.break = ''
  fitText(title, most, 14, fits)
}

/** What gives way in the lower left corner, one after the other. See `data-slim` in Swipe.css. */
const SLIM = ['', 'one', 'one pair', 'one pair brief', 'one pair brief bare', 'one pair brief bare other', 'one pair brief bare other tiny', 'one pair brief bare other tiny break']
/** No row of the facts is longer. */
const LONG = 330

/** The facts and the other versions. Every row ends before the ring. */
export function fitFacts(corner: HTMLElement, stage: Stage) {
  const page = corner.parentElement!.getBoundingClientRect()
  /** The free width of a row. Its upper edge is the one closer to the ring. */
  const free = (e: HTMLElement) => Math.min(LONG, Math.max(60, roomAt(stage, page.bottom - e.getBoundingClientRect().top) - 6))
  for (const slim of SLIM) {
    corner.dataset.slim = slim
    for (const e of corner.querySelectorAll<HTMLElement>('.fact')) e.style.width = ''
    const ruled = all(corner, slim.includes('pair') ? '.sp-facts > .fact, .sp-pair, .sp-also-head' : '.fact, .sp-also-head')
    const rows = [...ruled, ...all(corner, '.sp-also, .sp-more')]
    for (const e of rows) e.style.width = `${LONG}px`
    // From the lowest row up: the height of a row moves only the rows above it.
    const upwards = [...rows].reverse()
    for (let pass = 0; pass < 4; pass++) for (const e of upwards) e.style.width = `${Math.min(LONG, free(e) + (e.matches('.sp-also') ? 14 : 0))}px`
    // The lines have one length: that of the narrowest row.
    for (let pass = 0; pass < 2; pass++) {
      const least = Math.min(...ruled.map(free))
      for (const e of ruled) e.style.width = `${least}px`
    }
    const whole = rows.every((e) => e.scrollWidth <= e.clientWidth + 1 && (!e.matches('.sp-also') || e.lastElementChild!.clientWidth >= 92))
    const top = rows.length ? Math.min(...rows.map((e) => e.getBoundingClientRect().top)) - page.top : stage.height
    if (whole && top >= stage.height / 2 + 22) return
  }
  // Nothing is left that can give way. The facts reach the middle line, so the two arrows there go.
  corner.dataset.slim += ' over'
}

/** The dark display is as wide as its corner allows. First its quiet line gives way, then the size of the time, then the length goes below it. `bare`: at last the note may go too. False when it is still too large. */
export function fitReadout(box: HTMLElement, stage: Stage, bare: boolean) {
  const quiet = box.querySelector<HTMLElement>('.from')
  const time = box.querySelector<HTMLElement>('.time')!
  const { paddingLeft, paddingRight } = getComputedStyle(box)
  const grow = (least = 150) => {
    for (let width = 264; width >= least; width -= 6) {
      box.style.width = `${width}px`
      if (width <= roomAt(stage, box.offsetHeight + stage.inset) && time.scrollWidth <= box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)) return true
    }
    return false
  }
  box.classList.remove('small', 'two', 'bare')
  if (quiet) quiet.hidden = false
  if (grow()) return true
  if (quiet) quiet.hidden = true
  for (const step of ['', 'small', 'two']) {
    if (step) box.classList.add(step)
    if (grow()) return true
  }
  if (!bare) return false
  box.classList.add('bare')
  return grow(90)
}

/** One column: the record should not be smaller than this. It is what I throw. */
const GRAB = 160
/** With less than this the title and the artist are cut. Only a very low screen needs it. */
const LOW = 120
/** What gives way for it, one after the other. See `data-slim` in Swipe.css. */
const LESS = ['', 'facts', 'facts also', 'facts also title', 'facts also title cut']

/** One column: the title in two lines if it can, and what is left for the record. */
export function fitColumn(column: HTMLElement, seconds: number) {
  const title = column.querySelector('h1')!
  const disc = column.querySelector<HTMLElement>('.sp-disc')!
  const fits = () => title.scrollWidth <= title.clientWidth + 1 && Math.round(title.offsetHeight / (parseFloat(title.style.fontSize) * 0.9)) <= 2
  const room = () => columnRecord(column.clientWidth, disc.clientHeight, seconds)
  // A phone held sideways: the record stands beside the words and has the full height. Then only the words must fit.
  const beside = getComputedStyle(disc).position === 'absolute'
  const inside = () => column.lastElementChild!.getBoundingClientRect().bottom - column.firstElementChild!.getBoundingClientRect().top <= column.clientHeight - 6
  const enough = () => {
    if (beside) return inside()
    const { size, most, ring } = room()
    return ring && size >= Math.min(GRAB, most)
  }
  column.dataset.slim = ''
  delete column.dataset.break
  let size = fitText(title, 44, 22, fits) ?? 22
  // Then it takes the lines it needs, and only a word that is too long breaks.
  if (title.scrollWidth > title.clientWidth + 1) column.dataset.break = ''
  for (const slim of LESS) {
    column.dataset.slim = slim
    if (slim.includes('title')) while (!enough() && size > 22) title.style.fontSize = `${(size = Math.max(22, size - 2))}px`
    if (enough()) break
    if (!beside && slim === 'facts also title' && room().size >= LOW) break
  }
  const { size: record, ring } = room()
  return { size: record, ring, x: disc.offsetLeft + disc.offsetWidth / 2, y: disc.offsetTop + disc.offsetHeight / 2 }
}
