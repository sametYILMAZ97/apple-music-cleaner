import { MusicError, OsascriptBridge } from './music.ts'
import { compare, loadSeed, type Group } from './seed.ts'

const line = (s: { id: string; title: string; artist: string; album: string | null }) =>
  `  ${s.id}  ${s.title} – ${s.artist}  [${s.album || 'no album'}]`

try {
  const library = await new OsascriptBridge().readLibrary()
  const seed = loadSeed()
  const { missing, added, changed } = compare(library, seed)
  const unstarred = library.filter((s) => !s.starred)
  const unavailable = library.filter((s) => s.cloudStatus === 'no longer available')

  console.log(`Library: ${library.length} songs, ${library.length - unstarred.length} starred. Seed file: ${seed.length}.`)

  console.log(`\nIn the seed file but not in the library: ${missing.length}`)
  for (const group of ['duplicate', 'new', 'check', 'trusted', 'reviewed'] satisfies Group[]) {
    const songs = missing.filter((s) => s.group === group)
    if (!songs.length) continue
    console.log(` ${group}: ${songs.length} of ${seed.filter((s) => s.group === group).length}`)
    if (group !== 'duplicate') songs.forEach((s) => console.log(line(s)))
  }

  for (const [label, songs] of [
    ['In the library but not in the seed file', added],
    ['Title, artist or length changed', changed],
    ['Not starred', unstarred],
    ['No longer available on Apple Music', unavailable],
  ] as const) {
    console.log(`\n${label}: ${songs.length}`)
    songs.forEach((s) => console.log(line(s)))
  }
} catch (err) {
  if (!(err instanceof MusicError)) throw err
  console.error(err.message)
  process.exitCode = 1
}
