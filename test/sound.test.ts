import assert from 'node:assert/strict'
import { test } from 'node:test'

const actions: string[] = []
let started = () => {}
/** What the server says about the place in Music. */
let place: object | null = null
/** The next command to Music fails. */
let broken = false
/** The browser wants a click before it plays. */
let blocked = false
let audio: { onplay(): void; pause(): void }
Object.assign(globalThis, {
  Audio: class {
    paused = true
    onplay() {}
    constructor() { audio = this }
    pause() { this.paused = true }
    async play() {
      if (blocked) throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' })
      this.paused = false
      this.onplay()
    }
  },
  location: { hostname: 'localhost' },
  addEventListener() {},
  async fetch(_: string, { body }: { body: string }) {
    const { action } = JSON.parse(body)
    actions.push(action)
    if (action === 'play') await new Promise<void>((r) => (started = r))
    if (broken && action === 'toggle') return Response.json({ error: 'Music did not answer' }, { status: 500 })
    return Response.json(action === 'position' ? { place } : {})
  },
})
const sound = await import('../web/sound.ts')
const soon = () => new Promise((r) => setTimeout(r, 5))

test('play or pause while Music still starts stops it', async () => {
  place = { songId: 'S1', seconds: 10, length: 200, playing: true }
  sound.playFull('S1')
  // Not started yet: there is no place, and nobody asks for it.
  assert.equal(sound.place(), null)
  sound.toggle({ id: 'S1' })
  assert.deepEqual(actions, ['play', 'pause'])
  started()

  sound.playFull('S1')
  started()
  await soon()
  sound.toggle({ id: 'S1' })
  await soon()
  // After each command Music says where it is.
  assert.deepEqual(actions.slice(2), ['play', 'position', 'toggle', 'position'])
  sound.stop()
})

test('the place of a song in Music comes from Music, and goes away when Music has no answer', async () => {
  place = { songId: 'S2', seconds: 72, length: 200, playing: false }
  sound.playFull('S2')
  started()
  await soon()
  assert.deepEqual([sound.place(), sound.heard()], [{ seconds: 72, length: 200 }, [[72, 72]]])
  // A jump of 15 s starts a new part. What was skipped was not heard.
  place = { songId: 'S2', seconds: 87, length: 200, playing: false }
  sound.skip()
  await soon()
  assert.deepEqual([sound.place()?.seconds, sound.heard()], [87, [[72, 72], [87, 87]]])
  // The song ended, or something else plays there.
  place = null
  sound.skip()
  await soon()
  assert.deepEqual([sound.place(), sound.heard()], [null, []])
})

test('an error of Music stays until a command works again', async () => {
  place = { songId: 'S3', seconds: 10, length: 200, playing: true }
  sound.playFull('S3')
  started()
  await soon()
  const { note } = sound.current()
  broken = true
  sound.toggle({ id: 'S3' })
  await soon()
  // Music still plays, and says so right after the error. That must not wipe the error.
  const { playing, failed, note: error } = sound.current()
  assert.deepEqual([playing, failed, error], [true, true, 'Music did not answer'])
  broken = false
  sound.toggle({ id: 'S3' })
  await soon()
  assert.deepEqual([sound.current().failed, sound.current().note], [false, note])
  sound.stop()
})

test('the request for a click goes when the preview plays', async () => {
  const song = { id: 'S4', clip: { status: 'other-length' as const, previewUrl: 'p', artworkUrl: null, catalogId: 1, link: null, colour: null } }
  blocked = true
  await sound.play(song)
  assert.match(sound.current().note, /to play$/)
  blocked = false
  sound.toggle(song)
  await soon()
  assert.deepEqual([sound.current().playing, sound.current().note], [true, 'Preview may be another version'])
  audio.pause()
  sound.stop()
})
