import { CONSENT_TEXTS, CURRENT_CONSENT } from '@app/contracts'
import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env.js'
import { isQuiet } from '../../src/interviews/domain/recording.js'
import { needsFileDeletion } from '../../src/storage/files.js'

describe('Consent text', () => {
  const all = [CURRENT_CONSENT.intro, ...CURRENT_CONSENT.points, CURRENT_CONSENT.withdraw, CURRENT_CONSENT.agreement].join(' ')
  it.each([
    ['the interviewer is an AI', /interviewer is an AI/], ['voice and camera are recorded', /record your voice and your camera/],
    ['who can see it', /Recruiters of the hiring organization can see your recording, your answers and your scores/],
    ['platform admins can see it', /administrators of this platform can see your name, your email address, your scores and your recording/],
    ['people decide', /People make the hiring decision/], ['deletion after 90 days', /delete the recording after 90 days/],
    ['how to withdraw', /Withdraw consent/],
  ])('says %s', (_, pattern) => expect(all).toMatch(pattern))
  it('names no outside company, while the versions accepted earlier keep theirs', () => {
    expect(JSON.stringify(CURRENT_CONSENT)).not.toMatch(/LiveKit|Groq|Soniox|Google|Supabase/)
    for (const t of CONSENT_TEXTS.slice(0, 2)) expect(t.providers?.map((p) => p.name).sort()).toEqual(['Google Cloud', 'Groq', 'LiveKit', 'Soniox', 'Supabase'])
  })
  it('keeps versions unique, with the newest as the current one', () => {
    expect(new Set(CONSENT_TEXTS.map((t) => t.version)).size).toBe(CONSENT_TEXTS.length)
    expect(CONSENT_TEXTS.at(-1)).toBe(CURRENT_CONSENT)
  })
})

describe('Recording rules', () => {
  const at = (seconds: number) => new Date(seconds * 1000)
  it('counts a recording as over 2 minutes after the last part, or after the start', () => {
    const files = [{ path: 'b', savedAt: at(500), size: 1 }, { path: 'a', savedAt: at(400), size: 1 }]
    expect([619, 620].map((s) => isQuiet(files, at(0), at(s), 120_000))).toEqual([false, true])
    expect([119, 120].map((s) => isQuiet([], at(0), at(s), 120_000))).toEqual([false, true])
  })
  it('deletes files again until every upload link has expired', () => {
    const interview = { withdrawnAt: at(0) }
    expect([null, at(599), at(600)].map((filesDeletedAt) => needsFileDeletion({ ...interview, filesDeletedAt }))).toEqual([true, true, false])
    expect(needsFileDeletion({ withdrawnAt: null, filesDeletedAt: null })).toBe(false)
  })
})

describe('Storage settings', () => {
  const base = { WEB_ORIGIN: 'https://a.example', SUPABASE_URL: 'https://b.example', SUPABASE_SECRET_KEY: 'x'.repeat(20), DATABASE_URL: 'postgres://x' }
  it('are optional, and the local server is refused in production', () => {
    expect(loadEnv({ ...base, STORAGE_BUCKET: '', STORAGE_ENDPOINT: '' })).toMatchObject({ STORAGE_BUCKET: undefined, RECORDING_QUIET_SECONDS: 120 })
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', STORAGE_ENDPOINT: 'http://127.0.0.1:1' })).toThrow('only for local use')
  })
})
