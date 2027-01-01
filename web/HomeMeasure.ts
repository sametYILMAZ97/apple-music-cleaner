import type { HomeView } from '../server/app.ts'

// The numbers of the start page. No drawing here, so it can be tested.

/** The songs of the library that are checked: kept, marked, or heard before. Songs that are probably right are still to check. */
export const checked = ({ kept, marked, left }: Pick<HomeView, 'kept' | 'marked' | 'left'>) => kept + marked + (left.reviewed ?? 0)

/** Rounded, because it is an estimate. */
export function time(seconds: number) {
  const min = Math.round(seconds / 60)
  return min < 1 ? 'Less than 1 min' : min < 90 ? `About ${min} min` : `About ${Math.round(min / 60)} h`
}
