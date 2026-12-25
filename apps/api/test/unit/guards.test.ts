import 'reflect-metadata'
import type { ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { describe, expect, it, vi } from 'vitest'
import type { AuthUser, Role } from '../../src/common/request.js'
import { AnyOrigin, Public, Roles } from '../../src/security/decorators.js'
import { AuthGuard, OriginGuard, RolesGuard } from '../../src/security/guards.js'

class Routes {
  @Public() open() {}
  @Roles('PLATFORM_ADMIN') adminOnly() {}
  forgotten() {}
  @AnyOrigin() webhook() {}
}
const context = (method: keyof Routes, req: Record<string, unknown>) =>
  ({ getHandler: () => Routes.prototype[method], getClass: () => Routes, switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext
const user = (role: Role, status: AuthUser['status'] = 'ACTIVE') => ({ id: 'u1', role, status }) as AuthUser

describe('OriginGuard', () => {
  const guard = new OriginGuard(new Reflector(), { WEB_ORIGIN: 'https://app.test' } as never)
  it('accepts reads and same-origin writes', () => {
    expect(guard.canActivate(context('open', { method: 'GET', headers: {} }))).toBe(true)
    expect(guard.canActivate(context('open', { method: 'POST', headers: { origin: 'https://app.test' } }))).toBe(true)
  })
  it.each(['https://evil.test', 'https://app.test.evil.test', 'null', undefined])('rejects a write from %s', (origin) => {
    expect(() => guard.canActivate(context('open', { method: 'POST', headers: { origin } }))).toThrow('origin')
  })
})

describe('A route for another service', () => {
  it('needs no origin, and only when it says so', () => {
    const guard = new OriginGuard(new Reflector(), { WEB_ORIGIN: 'https://app.test' } as never)
    expect(guard.canActivate(context('webhook', { method: 'POST', headers: {} }))).toBe(true)
    expect(() => guard.canActivate(context('forgotten', { method: 'POST', headers: {} }))).toThrow('origin')
  })
})

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector(), { record: vi.fn() } as never)
  const run = (route: keyof Routes, u?: AuthUser) => guard.canActivate(context(route, { user: u, headers: {}, path: '/', method: 'GET' }))
  it('allows public routes and matching roles', async () => {
    await expect(run('open')).resolves.toBe(true)
    await expect(run('adminOnly', user('PLATFORM_ADMIN'))).resolves.toBe(true)
  })
  it('rejects other roles', async () => {
    await expect(run('adminOnly', user('CANDIDATE'))).rejects.toThrow('access')
    await expect(run('adminOnly', user('RECRUITER'))).rejects.toThrow('access')
  })
  it('denies everyone when a route has no role declared', async () => {
    await expect(run('forgotten', user('PLATFORM_ADMIN'))).rejects.toThrow('access')
  })
})

describe('AuthGuard', () => {
  const run = (resolved: unknown, access: string | undefined = 'token') =>
    new AuthGuard(new Reflector(), { resolve: async () => resolved } as never, { read: () => ({ access }) } as never)
      .canActivate(context('adminOnly', { headers: {} }))
  it('accepts an active account with a live session', async () => {
    await expect(run({ user: user('CANDIDATE'), sessionActive: true })).resolves.toBe(true)
  })
  it('rejects missing tokens, ended sessions, invited and disabled accounts', async () => {
    await expect(run(null, '')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(run({ user: user('CANDIDATE'), sessionActive: false })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(run({ user: user('RECRUITER', 'INVITED'), sessionActive: true })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(run({ user: user('CANDIDATE', 'DISABLED'), sessionActive: false })).rejects.toMatchObject({ code: 'ACCOUNT_DISABLED' })
  })
})
