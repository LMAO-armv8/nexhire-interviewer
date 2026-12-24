import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env.js'
import { CallRooms } from '../../src/live/call-rooms.js'
import { InterviewEngine } from '../../src/live/interview-engine.js'

const required = { WEB_ORIGIN: 'http://localhost:3000', SUPABASE_URL: 'http://localhost:1', SUPABASE_SECRET_KEY: 'x'.repeat(20), DATABASE_URL: 'postgres://x' }

describe('Without the settings of the engine and LiveKit', () => {
  const env = loadEnv({ ...required, ENGINE_URL: '', LIVEKIT_API_KEY: 'key' })
  const log: string[] = []
  const report = (message: string, error: unknown) => { log.push(`${message} ${(error as Error).message}`) }

  it('names what is missing in the log, not in the answer', async () => {
    const order = { applicationId: '', jobId: '', candidateName: '', organizationName: '', title: '', description: '', skills: [], questionsPerSkill: 1 }
    await expect(new InterviewEngine(env, report).prepare('i', order, '')).rejects.toMatchObject({ code: 'ENGINE_NOT_CONFIGURED', message: 'The AI interviewer is not set up on this server.' })
    await expect(new CallRooms(env, report).ticket('i')).rejects.toMatchObject({ code: 'CALLS_NOT_CONFIGURED', message: 'Live calls are not set up on this server.' })
    expect(log).toEqual([
      'The AI interviewer is not set up on this server. missing ENGINE_URL, INTERNAL_API_SECRET',
      'Live calls are not set up on this server. missing LIVEKIT_URL, LIVEKIT_API_SECRET',
    ])
  })
  it('can still end an interview', async () => {
    await expect(new CallRooms(env, report).end('i')).resolves.toBeUndefined()
  })
})
