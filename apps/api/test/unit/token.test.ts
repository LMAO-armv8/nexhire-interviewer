import { SignJWT } from 'jose'
import { describe, expect, it } from 'vitest'
import { TokenService } from '../../src/security/token.service.js'
import { loadEnv } from '../../src/config/env.js'

const secret = 'a-legacy-shared-secret-of-enough-length'
const ids = { sub: '11111111-1111-4111-8111-111111111111', session_id: '22222222-2222-4222-8222-222222222222' }
const service = new TokenService({ SUPABASE_URL: 'https://p.supabase.co', SUPABASE_JWT_SECRET: secret } as never, null as never)

const sign = (change: Record<string, unknown> = {}, key = secret, alg = 'HS256') =>
  new SignJWT({ ...ids, role: 'authenticated', aud: 'authenticated', iss: 'https://p.supabase.co/auth/v1', exp: Math.floor(Date.now() / 1000) + 60, ...change })
    .setProtectedHeader({ alg }).sign(new TextEncoder().encode(key))

describe('TokenService.verify with a legacy HS256 secret', () => {
  it('accepts a valid token', async () => {
    expect(await service.verify(await sign())).toEqual({ authUserId: ids.sub, sessionId: ids.session_id })
  })
  it.each([
    ['expired', { exp: 1 }], ['wrong issuer', { iss: 'https://evil.test' }], ['wrong audience', { aud: 'anon' }],
    ['service role', { role: 'service_role' }], ['no session', { session_id: undefined }], ['bad subject', { sub: 'x' }],
  ])('rejects: %s', async (_, change) => {
    expect(await service.verify(await sign(change))).toBeNull()
  })
  it('rejects a wrong key, another algorithm, an unsigned token and garbage', async () => {
    expect(await service.verify(await sign({}, 'another-secret-that-is-long-enough!!'))).toBeNull()
    expect(await service.verify(await sign({}, secret.repeat(2), 'HS512'))).toBeNull()
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
    expect(await service.verify(`${b64({ alg: 'none' })}.${b64({ ...ids, role: 'authenticated' })}.`)).toBeNull()
    expect(await service.verify('garbage')).toBeNull()
  })
})

describe('loadEnv', () => {
  it('names bad variables without printing their values', () => {
    expect(() => loadEnv({ SUPABASE_SECRET_KEY: 'short-secret' } as never)).toThrow(/SUPABASE_SECRET_KEY/)
    expect(() => loadEnv({ SUPABASE_SECRET_KEY: 'short-secret' } as never)).not.toThrow(/short-secret/)
  })
})
