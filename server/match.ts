export type Track = { title: string; artist: string; album: string; durationSec: number }

export type SearchResult = {
  trackId: number
  trackName: string
  trackCensoredName?: string
  artistName: string
  collectionName?: string
  trackTimeMillis?: number
  trackViewUrl?: string
  previewUrl?: string
  artworkUrl100?: string
}

const NOT_DECOMPOSED: Record<string, string> = { ı: 'i', ø: 'o', ł: 'l', đ: 'd', æ: 'ae', œ: 'oe', ß: 'ss' }

/** Keeps `*`, so censored titles still differ from each other. */
export function normalize(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ıøłđæœß]/g, (c) => NOT_DECOMPOSED[c])
  // A title made only of symbols or emoji would become empty and match every other one.
  return plain.replace(/['’‘ʼ`´]/g, '').replace(/[^\p{L}\p{N}*]+/gu, ' ').trim() || plain.trim()
}

const FEAT = /\s*[([](?:feat|ft)\.?\s[^)\]]*[)\]]|\s+(?:feat|ft)\.\s[^([]*$/gi
const REMASTER = String.raw`(?:\d{4}\s*[-–]?\s*)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+version)?(?:\s*[-–]?\s*\d{4})?`
const REMASTERED = new RegExp(String.raw`\s*[([]${REMASTER}[)\]]|\s+[-–]\s+${REMASTER}$`, 'gi')

/** Drops only "(feat. …)" and "Remastered". Live, remix and other version words stay, so they never match the original. */
export const bareTitle = (title: string) => title.replace(FEAT, '').replace(REMASTERED, '')

export const titleKey = (title: string) => normalize(bareTitle(title))

const artistNames = (artist: string) =>
  new Set(artist.split(/,|&|\s(?:feat|ft)\.?\s/i).map(normalize).filter(Boolean))

/** "Barış Manço" and "Barış Manço & Kurtalan Ekspres" count as the same artist. */
export function sameArtist(a: string, b: string): boolean {
  const x = artistNames(a)
  const y = artistNames(b)
  return x.size > 0 && y.size > 0 && (x.isSubsetOf(y) || y.isSubsetOf(x))
}

export function pickMatch(song: Track, results: SearchResult[]): { result: SearchResult; sameLength: boolean } | undefined {
  const key = titleKey(song.title)
  const lengthGap = (r: SearchResult) => Math.abs((r.trackTimeMillis ?? Infinity) / 1000 - song.durationSec)
  const score = (r: SearchResult) =>
    (r.previewUrl ? 0 : 4) + (lengthGap(r) <= 3 ? 0 : 2) + (normalize(r.collectionName ?? '') === normalize(song.album) ? 0 : 1)
  const result = results
    .filter((r) => [r.trackName, r.trackCensoredName ?? ''].some((t) => titleKey(t) === key) && sameArtist(song.artist, r.artistName))
    .sort((a, b) => score(a) - score(b) || lengthGap(a) - lengthGap(b))[0]
  return result && { result, sameLength: lengthGap(result) <= 3 }
}
