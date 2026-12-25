import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickMatch, sameArtist, titleKey, type SearchResult } from '../server/match.ts'

const same = (a: string, b: string) => assert.equal(titleKey(a), titleKey(b))
const differ = (a: string, b: string) => assert.notEqual(titleKey(a), titleKey(b))

test('spelling differences are ignored', () => {
  same('İşçi Marşı', 'isci marsi')
  same("Sofya'da Dans", 'Sofya’Da Dans')
  same('Voilà', 'Voila')
  same('Lean On (feat. MØ)', 'Lean On')
  same('Paranoid (2012 - Remaster)', 'Paranoid')
  same('Happy Nation (2015 Remastered)', 'Happy Nation')
  same('Wonderwall - Remastered', 'Wonderwall')
  same('Separate Ways (Worlds Apart) [feat. Lzzy Hale]', 'Separate Ways (Worlds Apart)')
})

test('other versions and other songs stay different', () => {
  differ('Six Days (feat. Mos Def) [Remix]', 'Six Days')
  for (const v of ['Live', 'Remix', 'Acoustic', 'Akustik', 'Sped Up', 'Slowed + Reverb', 'Instrumental', 'Live - Remastered']) differ(`Song (${v})`, 'Song')
  differ('Bitch N****z', 'Bitch')
  differ('Умри, если меня не любишь', 'Добър вечер, лека нощ')
  differ('🔥', '🌧️')
  differ('???', '!!!')
})

test('artists', () => {
  assert.ok(sameArtist('Barış Manço', 'Baris Manco & Kurtalan Ekspres'))
  assert.ok(sameArtist('Sir Simon Rattle & Berlin Philharmonic', 'Berlin Philharmonic, Sir Simon Rattle'))
  assert.ok(sameArtist('浜田麻里', '浜田麻里'))
  assert.ok(!sameArtist('Deniz Seki', 'Tarkan'))
  assert.ok(!sameArtist('', ''))
})

test('a preview is only used for the right song', () => {
  const song = { title: 'Masal', artist: 'Deniz Seki', album: 'Aşk Denizi', durationSec: 220 }
  const result = (trackId: number, r: Partial<SearchResult>): SearchResult => ({
    trackId, trackName: 'Masal', artistName: 'Deniz Seki', collectionName: 'Best Of', trackTimeMillis: 219_880, previewUrl: 'p', ...r,
  })
  const pick = (...results: SearchResult[]) => pickMatch(song, results)

  assert.equal(pick(result(1, { artistName: 'Tarkan' }), result(2, { trackName: 'Masal (Live)' })), undefined)
  assert.deepEqual([pick(result(1, { trackTimeMillis: 260_000 }))?.sameLength, pick(result(1, {}))?.sameLength], [false, true])
  assert.equal(pick(result(1, { trackTimeMillis: 260_000, collectionName: 'Aşk Denizi' }), result(2, {}))?.result.trackId, 2)
  assert.equal(pick(result(1, {}), result(2, { collectionName: 'Aşk Denizi' }))?.result.trackId, 2)
  assert.equal(pick(result(1, { previewUrl: undefined }), result(2, {}))?.result.trackId, 2)
})
