import { describe, expect, it } from 'vitest'
import { registerSchema } from '../../src/auth/dto/auth.schemas.js'
import { updateProfileSchema } from '../../src/candidate/candidate.controller.js'

const valid = { fullName: '  Asha   Rao ', email: ' Asha@Example.COM ', password: 'Correct-horse-42', confirmPassword: 'Correct-horse-42' }

describe('registerSchema', () => {
  it('normalizes the name and email', () => {
    expect(registerSchema.parse(valid)).toMatchObject({ fullName: 'Asha Rao', email: 'asha@example.com' })
  })
  it.each([
    ['a role', { role: 'PLATFORM_ADMIN' }], ['a status', { status: 'ACTIVE' }],
    ['a bad email', { email: 'nope' }], ['markup in the name', { fullName: '<script>x</script>' }],
    ['a short password', { password: 'abc1', confirmPassword: 'abc1' }],
    ['a password with no number', { password: 'abcdefghijkl', confirmPassword: 'abcdefghijkl' }],
    ['a password over 72 bytes', { password: 'a1'.repeat(40), confirmPassword: 'a1'.repeat(40) }],
    ['mismatched passwords', { confirmPassword: 'Other-horse-42' }],
  ])('rejects %s', (_, change) => {
    expect(registerSchema.safeParse({ ...valid, ...change }).success).toBe(false)
  })
})

describe('updateProfileSchema', () => {
  it('normalizes phone numbers and lets them be cleared', () => {
    expect(updateProfileSchema.parse({ phone: '+91 98765-43210' })).toEqual({ phone: '+919876543210' })
    expect(updateProfileSchema.parse({ phone: '' })).toEqual({ phone: null })
  })
  it.each([{}, { phone: '98765' }, { role: 'RECRUITER' }, { email: 'x@y.com' }, { userId: 'x' }])('rejects %j', (body) => {
    expect(updateProfileSchema.safeParse(body).success).toBe(false)
  })
})
