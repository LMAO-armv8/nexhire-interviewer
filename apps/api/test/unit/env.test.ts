import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env.js'

const required = { WEB_ORIGIN: 'http://localhost:3000', SUPABASE_URL: 'http://localhost:1', SUPABASE_SECRET_KEY: 'x'.repeat(20), DATABASE_URL: 'postgres://x' }

describe('Number of database connections', () => {
  it('is 10 unless set', () => {
    expect([loadEnv(required), loadEnv({ ...required, DATABASE_POOL_SIZE: '3' })].map((e) => e.DATABASE_POOL_SIZE)).toEqual([10, 3])
  })
  it.each(['0', '1000', 'many'])('refuses %s', (DATABASE_POOL_SIZE) => {
    expect(() => loadEnv({ ...required, DATABASE_POOL_SIZE })).toThrow('DATABASE_POOL_SIZE')
  })
})
