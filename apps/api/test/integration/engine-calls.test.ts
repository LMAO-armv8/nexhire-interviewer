import { expect, it } from 'vitest'
import { engineTests } from '../support/engine.js'
import { env } from '../support/helpers.js'

it('holds real calls on LiveKit: whole, interrupted, abandoned and failing ones', async () => {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = env
  const output = await engineTests(['-n', '3', 'tests/test_call.py'], { LIVEKIT_URL: LIVEKIT_URL!, LIVEKIT_API_KEY: LIVEKIT_API_KEY!, LIVEKIT_API_SECRET: LIVEKIT_API_SECRET! })
  expect(output).toMatch(/^6 passed/m)
}, 240_000)
