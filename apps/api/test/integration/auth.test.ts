import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { importJWK, SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { acceptInvite, admin, Client, env, linkFromMail, mailCount, NEW_PASSWORD, newCandidate, PASSWORD, uniqueEmail } from '../support/helpers.js'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '../../../..')
const bootstrap = (email: string) =>
  run('node', [resolve(root, 'apps/api/dist/cli/bootstrap-admin.js'), '--email', email, '--name', 'Root Admin'], { env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env } })

type Signed = Awaited<ReturnType<typeof newCandidate>>
let boss: Signed
let recA: Signed
let recB: Signed
let orgA: string
let orgB: string

beforeAll(async () => {
  // Rows left by other test files would block the first-admin bootstrap.
  await admin.query('delete from public.users; delete from public.organizations;')
  const email = uniqueEmail('boss')
  await bootstrap(email)
  boss = await acceptInvite(email)
  orgA = (await boss.client.post('/platform/organizations', { name: 'Acme' })).body.id
  orgB = (await boss.client.post('/platform/organizations', { name: 'Globex' })).body.id
  const invite = async (organizationId: string) => {
    const e = uniqueEmail('recruiter')
    const r = await boss.client.post('/platform/recruiters', { email: e, fullName: 'Ravi Recruiter', organizationId })
    expect(r.status).toBe(201)
    return acceptInvite(e)
  }
  recA = await invite(orgA)
  recB = await invite(orgB)
})
afterAll(() => admin.end())

describe('AC1-2: candidate registration and login', () => {
  it('registers, verifies by email, signs in and reads the profile', async () => {
    const email = uniqueEmail('new')
    const c = new Client()
    const reg = await c.post('/auth/candidate/register', { fullName: 'Asha Rao', email: email.toUpperCase(), password: PASSWORD, confirmPassword: PASSWORD })
    expect(reg.status).toBe(202)
    const early = await c.post('/auth/candidate/login', { email, password: PASSWORD })
    expect([early.status, early.body.error.code]).toEqual([403, 'EMAIL_NOT_VERIFIED'])
    // Before verification a wrong password must not reveal the account state.
    expect((await c.post('/auth/candidate/login', { email, password: 'Wrong-horse-42' })).body.error.code).toBe('INVALID_CREDENTIALS')

    const { url, tokenHash } = await linkFromMail(email, 'Confirm your email')
    expect(url.origin + url.pathname).toBe(`${env.WEB_ORIGIN}/candidate/verify-email`)
    expect((await c.post('/auth/candidate/verify-email', { tokenHash })).status).toBe(200)
    expect(c.cookies.size).toBe(0)
    expect((await c.post('/auth/candidate/verify-email', { tokenHash })).body.error.code).toBe('INVALID_OR_EXPIRED_LINK')

    const login = await c.post('/auth/candidate/login', { email, password: PASSWORD })
    expect(login.status).toBe(200)
    expect(login.body).toEqual({ user: { id: expect.any(String), email, fullName: 'Asha Rao', role: 'CANDIDATE' } })
    for (const cookie of c.setCookies) expect(cookie).toMatch(/HttpOnly.*SameSite=Lax/)
    expect((await c.get('/candidate/profile')).body).toMatchObject({ email, fullName: 'Asha Rao', phone: null })
  })
  it('updates the profile and rejects protected fields', async () => {
    const { client } = await newCandidate()
    const ok = await client.patch('/candidate/profile', { fullName: 'Asha R', phone: '+91 98765 43210', headline: 'Engineer', location: 'Pune' })
    expect(ok.body).toMatchObject({ fullName: 'Asha R', phone: '+919876543210', headline: 'Engineer', location: 'Pune' })
    expect((await client.patch('/candidate/profile', { headline: 'Lead' })).body).toMatchObject({ headline: 'Lead', location: 'Pune' })
    for (const bad of [{ role: 'PLATFORM_ADMIN' }, { status: 'ACTIVE' }, { email: 'a@b.co' }]) expect((await client.patch('/candidate/profile', bad)).status).toBe(400)
  })
})

describe('AC3: duplicate registration', () => {
  it('creates no second account, sends no mail and does not reveal the first', async () => {
    const { email } = await newCandidate('dup')
    const before = await mailCount(email)
    const again = await new Client().post('/auth/candidate/register', { fullName: 'Someone Else', email, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })
    const fresh = await new Client().post('/auth/candidate/register', { fullName: 'Someone Else', email: uniqueEmail('fresh'), password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })
    expect([again.status, again.body]).toEqual([fresh.status, fresh.body])
    await new Promise((r) => setTimeout(r, 500))
    expect(await mailCount(email)).toBe(before)
    expect((await admin.query('select full_name from public.users where email = $1', [email])).rows).toEqual([{ full_name: 'Asha Rao' }])
    expect((await new Client().post('/auth/candidate/login', { email, password: NEW_PASSWORD })).status).toBe(401)
  })
  it('five simultaneous registrations create one account that works', async () => {
    const email = uniqueEmail('race')
    const body = { fullName: 'Racer', email, password: PASSWORD, confirmPassword: PASSWORD }
    const replies = await Promise.all(Array.from({ length: 5 }, () => new Client().post('/auth/candidate/register', body)))
    expect(replies.some((r) => r.status === 202)).toBe(true)
    expect((await admin.query('select 1 from public.users where email = $1', [email])).rowCount).toBe(1)
    const c = new Client()
    const { tokenHash } = await linkFromMail(email, 'Confirm your email')
    expect((await c.post('/auth/candidate/verify-email', { tokenHash })).status).toBe(200)
    expect((await c.post('/auth/candidate/login', { email, password: PASSWORD })).status).toBe(200)
  })
})

describe('AC4-6: no self-assigned roles, no public staff registration', () => {
  it.each(['role', 'status', 'organizationId', 'app_metadata'])('rejects "%s" in a registration', async (field) => {
    const email = uniqueEmail('esc')
    const r = await new Client().post('/auth/candidate/register', { fullName: 'Eve', email, password: PASSWORD, confirmPassword: PASSWORD, [field]: 'PLATFORM_ADMIN' })
    expect([r.status, r.body.error.fields[field]]).toEqual([400, 'This field is not allowed.'])
    expect((await admin.query('select 1 from public.users where email = $1', [email])).rowCount).toBe(0)
  })
  it.each(['/auth/admin/register', '/auth/recruiter/register', '/auth/admin/signup', '/auth/register'])('%s does not exist', async (path) => {
    expect((await new Client().post(path, {})).status).toBe(404)
  })
  it.each(['/platform/admins', '/platform/recruiters'])('%s needs a platform admin', async (path) => {
    const body = { email: uniqueEmail('x'), fullName: 'Eve Eve', ...(path.endsWith('recruiters') ? { organizationId: orgA } : {}) }
    const { client } = await newCandidate()
    expect((await new Client().post(path, body)).status).toBe(401)
    expect((await client.post(path, body)).status).toBe(403)
    expect((await recA.client.post(path, body)).status).toBe(403)
  })
  it('registering an invited recruiter\'s email cannot take over the invite', async () => {
    const email = uniqueEmail('victim')
    await boss.client.post('/platform/recruiters', { email, fullName: 'Victim', organizationId: orgA })
    expect((await new Client().post('/auth/candidate/register', { fullName: 'Eve', email, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })).status).toBe(202)
    expect((await new Client().post('/auth/admin/login', { email, password: NEW_PASSWORD })).status).toBe(401)
    await acceptInvite(email)
    expect((await new Client().post('/auth/admin/login', { email, password: NEW_PASSWORD })).status).toBe(401)
  })
  it('a second bootstrap is refused and leaves nothing behind', async () => {
    const email = uniqueEmail('boot')
    await expect(bootstrap(email)).rejects.toMatchObject({ stderr: expect.stringContaining('already exists') })
    expect((await admin.query('select 1 from auth.users where email = $1', [email])).rowCount).toBe(0)
  })
})

describe('AC7-8: provisioning', () => {
  it('a platform admin adds another admin, who can then sign in', async () => {
    const email = uniqueEmail('admin2')
    const r = await boss.client.post('/platform/admins', { email, fullName: 'Second Admin' })
    expect([r.status, r.body.role, r.body.status]).toEqual([201, 'PLATFORM_ADMIN', 'INVITED'])
    const second = await acceptInvite(email)
    expect((await second.client.get('/admin/profile')).body.role).toBe('PLATFORM_ADMIN')
  })
  it('a recruiter gets exactly the assigned organization', async () => {
    expect((await recA.client.get('/admin/profile')).body).toMatchObject({ role: 'RECRUITER', organizations: [{ id: orgA, name: 'Acme' }] })
  })
  it('rejects used emails and unknown organizations without leaving accounts behind', async () => {
    expect((await boss.client.post('/platform/admins', { email: recA.email, fullName: 'Dup' })).status).toBe(409)
    const email = uniqueEmail('noorg')
    expect((await boss.client.post('/platform/recruiters', { email, fullName: 'No Org', organizationId: crypto.randomUUID() })).status).toBe(404)
    expect((await admin.query('select 1 from auth.users where email = $1', [email])).rowCount).toBe(0)
  })
  it('an expired invite can be replaced through "forgot password"', async () => {
    const email = uniqueEmail('late')
    await boss.client.post('/platform/recruiters', { email, fullName: 'Late', organizationId: orgA })
    const c = new Client()
    await c.post('/auth/admin/forgot-password', { email })
    const { tokenHash } = await linkFromMail(email, 'Reset your password')
    expect((await c.post('/auth/admin/reset-password', { tokenHash, password: PASSWORD, confirmPassword: PASSWORD })).status).toBe(204)
    expect((await c.post('/auth/admin/login', { email, password: PASSWORD })).status).toBe(200)
  })
})

describe('AC9: admin APIs are closed to others', () => {
  const routes = [['GET', '/admin/profile'], ['GET', '/platform/users'], ['GET', '/platform/organizations'], ['GET', '/platform/interviews'], ['POST', `/platform/interviews/${crypto.randomUUID()}/result/open`], ['POST', '/platform/organizations'], ['PATCH', `/platform/users/${crypto.randomUUID()}/status`]] as const
  it.each(routes)('%s %s', async (method, path) => {
    const { client } = await newCandidate()
    expect((await new Client().send(method, path, method === 'GET' ? undefined : {})).status).toBe(401)
    expect((await client.send(method, path, method === 'GET' ? undefined : {})).status).toBe(403)
    if (path !== '/admin/profile') expect((await recA.client.send(method, path, method === 'GET' ? undefined : {})).status).toBe(403)
  })
  it('each login page only accepts its own roles', async () => {
    const { email } = await newCandidate()
    const c = new Client()
    expect((await c.post('/auth/admin/login', { email, password: PASSWORD })).body.error.code).toBe('INVALID_CREDENTIALS')
    expect((await c.post('/auth/candidate/login', { email: recA.email, password: PASSWORD })).body.error.code).toBe('INVALID_CREDENTIALS')
    expect(c.cookies.size).toBe(0)
  })
})

describe('AC10: organization isolation over HTTP', () => {
  it('recruiters reach only their own organization', async () => {
    expect((await recA.client.get(`/organizations/${orgA}`)).body.name).toBe('Acme')
    expect((await recB.client.get(`/organizations/${orgB}`)).body.name).toBe('Globex')
    for (const suffix of ['', '/members']) {
      const other = await recA.client.get(`/organizations/${orgB}${suffix}`)
      const missing = await recA.client.get(`/organizations/${crypto.randomUUID()}${suffix}`)
      expect(other.status).toBe(404)
      expect(other.body).toEqual(missing.body)
    }
    expect((await recA.client.get('/organizations/not-a-uuid')).status).toBe(404)
    const { client } = await newCandidate()
    expect((await client.get(`/organizations/${orgA}`)).status).toBe(403)
  })
})

describe('AC11: disabled accounts', () => {
  it('lose access at once, cannot sign in or refresh, and old sessions stay dead after re-enabling', async () => {
    const { client, email, id } = await newCandidate('off')
    expect((await boss.client.patch(`/platform/users/${id}/status`, { status: 'DISABLED' })).body).toEqual({ id, status: 'DISABLED' })
    expect((await client.get('/candidate/profile')).body.error.code).toBe('ACCOUNT_DISABLED')
    const stolen = new Map(client.cookies)
    expect((await client.post('/auth/refresh')).body.error.code).toBe('ACCOUNT_DISABLED')
    expect((await new Client().post('/auth/candidate/login', { email, password: PASSWORD })).body.error.code).toBe('ACCOUNT_DISABLED')
    expect((await new Client().post('/auth/candidate/login', { email, password: 'Wrong-horse-42' })).body.error.code).toBe('INVALID_CREDENTIALS')

    await boss.client.patch(`/platform/users/${id}/status`, { status: 'ACTIVE' })
    for (const [k, v] of stolen) client.cookies.set(k, v)
    expect((await client.get('/candidate/profile')).status).toBe(401)
    expect((await new Client().post('/auth/candidate/login', { email, password: PASSWORD })).status).toBe(200)
  })
  it('admins cannot disable themselves or activate someone who has not accepted', async () => {
    expect((await boss.client.patch(`/platform/users/${boss.id}/status`, { status: 'DISABLED' })).body.error.code).toBe('CANNOT_CHANGE_OWN_STATUS')
    const r = await boss.client.post('/platform/admins', { email: uniqueEmail('pend'), fullName: 'Pending' })
    expect((await boss.client.patch(`/platform/users/${r.body.id}/status`, { status: 'ACTIVE' })).body.error.code).toBe('INVITE_NOT_ACCEPTED')
  })
})

describe('AC13: logout, refresh and expiry', () => {
  it('logout ends the session on the server, not only in the browser', async () => {
    const { client } = await newCandidate()
    const stolen = new Map(client.cookies)
    expect((await client.post('/auth/candidate/logout')).status).toBe(204)
    expect(client.cookies.size).toBe(0)
    for (const [k, v] of stolen) client.cookies.set(k, v)
    expect((await client.get('/candidate/profile')).status).toBe(401)
    expect((await client.post('/auth/refresh')).status).toBe(401)
  })
  it('logout with only a refresh cookie still ends the session', async () => {
    const { client } = await newCandidate()
    client.cookies.delete('access')
    const refresh = client.cookies.get('refresh')!
    expect((await client.post('/auth/candidate/logout')).status).toBe(204)
    client.cookies.set('refresh', refresh)
    expect((await client.post('/auth/refresh')).status).toBe(401)
  })
  it('refresh restores access after the access cookie is gone', async () => {
    const { client } = await newCandidate()
    client.cookies.delete('access')
    expect((await client.get('/candidate/profile')).status).toBe(401)
    expect((await client.post('/auth/refresh')).body.user.role).toBe('CANDIDATE')
    expect((await client.get('/candidate/profile')).status).toBe(200)
  })
  it('rejects expired and forged tokens for a session that is still live', async () => {
    const { client } = await newCandidate()
    const good = client.cookies.get('access')!
    const claims = JSON.parse(Buffer.from(good.split('.')[1]!, 'base64url').toString())
    const jwk = JSON.parse(env.TEST_JWT_PRIVATE_JWK!)
    const { key_ops: _ops, use: _use, ...signingJwk } = jwk
    const key = await importJWK(signingJwk, 'ES256')
    const sign = (exp: number) => new SignJWT({ ...claims, exp }).setProtectedHeader({ alg: 'ES256', kid: jwk.kid }).sign(key)
    const now = Math.floor(Date.now() / 1000)
    const status = async (token: string) => { client.cookies.set('access', token); return (await client.get('/candidate/profile')).status }
    expect(await status(await sign(now + 60))).toBe(200)
    expect(await status(await sign(now - 1))).toBe(401)
    const [h, , s] = good.split('.')
    expect(await status(`${h}.${Buffer.from(JSON.stringify({ ...claims, sub: boss.id })).toString('base64url')}.${s}`)).toBe(401)
    expect(await status(await new SignJWT(claims).setProtectedHeader({ alg: 'HS256', kid: jwk.kid }).sign(new TextEncoder().encode(JSON.stringify(jwk.x))))).toBe(401)
    expect(await status('garbage')).toBe(401)
  })
})

describe('Password reset', () => {
  it('sets a new password, ends every session, and the link works once', async () => {
    const { client, email } = await newCandidate('reset')
    expect((await new Client().post('/auth/candidate/forgot-password', { email })).status).toBe(202)
    const { tokenHash } = await linkFromMail(email, 'Reset your password')
    const c = new Client()
    const body = { tokenHash, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }
    expect((await c.post('/auth/candidate/reset-password', { ...body, confirmPassword: 'x' })).status).toBe(400)
    expect((await c.post('/auth/candidate/reset-password', body)).status).toBe(204)
    expect((await c.post('/auth/candidate/reset-password', body)).body.error.code).toBe('INVALID_OR_EXPIRED_LINK')
    expect((await client.get('/candidate/profile')).status).toBe(401)
    expect((await c.post('/auth/candidate/login', { email, password: PASSWORD })).status).toBe(401)
    expect((await c.post('/auth/candidate/login', { email, password: NEW_PASSWORD })).status).toBe(200)
  })
  it('answers the same for unknown emails and for the wrong portal, and sends nothing', async () => {
    const unknown = uniqueEmail('nobody')
    const replies = [
      await new Client().post('/auth/candidate/forgot-password', { email: unknown }),
      await new Client().post('/auth/candidate/forgot-password', { email: recB.email }),
    ]
    const before = await mailCount(recB.email)
    expect(replies.map((r) => r.status)).toEqual([202, 202])
    expect(replies[0]!.body).toEqual(replies[1]!.body)
    await new Promise((r) => setTimeout(r, 500))
    expect(await mailCount(unknown)).toBe(0)
    expect(await mailCount(recB.email)).toBe(before)
  })
})

describe('Hardening', () => {
  it('blocks repeated logins for one account from many addresses', async () => {
    const { email } = await newCandidate('brute')
    const codes: number[] = []
    for (let i = 0; i < 11; i++) codes.push((await new Client().post('/auth/candidate/login', { email, password: 'Wrong-horse-42' })).status)
    expect(codes).toEqual([...Array(10).fill(401), 429])
    const blocked = await new Client().post('/auth/candidate/login', { email, password: PASSWORD })
    expect([blocked.status, Number(blocked.headers.get('retry-after')) > 0]).toEqual([429, true])
  })
  it('blocks one address trying many accounts', async () => {
    const c = new Client()
    const codes: number[] = []
    for (let i = 0; i < 21; i++) codes.push((await c.post('/auth/admin/login', { email: uniqueEmail('spray'), password: PASSWORD })).status)
    expect(codes.slice(0, 20).every((s) => s === 401)).toBe(true)
    expect(codes[20]).toBe(429)
  })
  it('refuses cross-site requests even with valid cookies', async () => {
    const { client } = await newCandidate()
    for (const origin of ['https://evil.test', 'null', '']) expect((await client.send('PATCH', '/candidate/profile', { fullName: 'Hacked' }, { origin })).status).toBe(403)
  })
  it('returns clean errors for malformed and oversized bodies', async () => {
    const raw = (body: string) => fetch('http://127.0.0.1:4100/api/v1/auth/candidate/login', { method: 'POST', body, headers: { origin: env.WEB_ORIGIN!, 'content-type': 'application/json' } })
    expect((await raw('{bad')).status).toBe(400)
    expect((await raw(JSON.stringify({ email: 'a'.repeat(40_000) }))).status).toBe(413)
    expect(await (await raw('[]')).json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } })
  })
  it('records security events and leaks no secrets to the audit table or the log', async () => {
    const { rows } = await admin.query('select action, metadata::text as m from public.audit_logs')
    const actions = new Set(rows.map((r) => r.action))
    for (const a of ['auth.register', 'auth.email_verified', 'auth.login', 'auth.login_failed', 'auth.logout', 'auth.password_changed', 'auth.password_reset_requested', 'auth.access_denied', 'platform.admin_created', 'platform.recruiter_created', 'platform.user_status_changed', 'platform.organization_created']) expect(actions).toContain(a)
    const everything = rows.map((r) => r.m).join('\n') + readFileSync(resolve(root, '.stack/api.log'), 'utf8')
    for (const secret of [PASSWORD, NEW_PASSWORD, 'Wrong-horse', env.SUPABASE_SECRET_KEY!, 'eyJ', '@example.com']) expect(everything).not.toContain(secret)
  })
})
