import assert from 'node:assert/strict'
import { test } from 'node:test'

test('play or pause while Music still starts stops it', async () => {
  const actions: string[] = []
  let started = () => {}
  Object.assign(globalThis, {
    Audio: class { pause() {} },
    location: { hostname: 'localhost' },
    addEventListener() {},
    async fetch(_: string, { body }: { body: string }) {
      const { action } = JSON.parse(body)
      actions.push(action)
      if (action === 'play') await new Promise<void>((r) => (started = r))
      return Response.json({})
    },
  })
  const sound = await import('../web/sound.ts')

  sound.playFull('S1')
  sound.toggle({ id: 'S1' })
  assert.deepEqual(actions, ['play', 'pause'])
  started()

  sound.playFull('S1')
  started()
  await new Promise((r) => setTimeout(r, 5))
  sound.toggle({ id: 'S1' })
  assert.deepEqual(actions.slice(2), ['play', 'toggle'])
})
