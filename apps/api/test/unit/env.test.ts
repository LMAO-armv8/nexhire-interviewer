import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env.js'

const required = { WEB_ORIGIN: 'http://localhost:3000', SUPABASE_URL: 'http://localhost:1', SUPABASE_SECRET_KEY: 'x'.repeat(20), DATABASE_URL: 'postgres://x' }

describe('Payments', () => {
  it('are off unless switched on, and go to Razorpay', () => {
    expect(loadEnv(required)).toMatchObject({ OPEN_INTERVIEWS: 'off', RAZORPAY_ENDPOINT: 'https://api.razorpay.com/v1' })
  })
  it('cannot go to another address in production', () => {
    const settings = { ...required, NODE_ENV: 'production', WEB_ORIGIN: 'https://app.test', SUPABASE_URL: 'https://x.test', RAZORPAY_ENDPOINT: 'https://other.test' }
    expect(() => loadEnv(settings)).toThrow('RAZORPAY_ENDPOINT')
  })
})

describe('Number of database connections', () => {
  it('is 10 unless set', () => {
    expect([loadEnv(required), loadEnv({ ...required, DATABASE_POOL_SIZE: '3' })].map((e) => e.DATABASE_POOL_SIZE)).toEqual([10, 3])
  })
  it.each(['0', '1000', 'many'])('refuses %s', (DATABASE_POOL_SIZE) => {
    expect(() => loadEnv({ ...required, DATABASE_POOL_SIZE })).toThrow('DATABASE_POOL_SIZE')
  })
})
