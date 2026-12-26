import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { assessment } from '../../api/test/support/assessment.js'
import { admin, env, NEW_PASSWORD, PASSWORD, uniqueEmail } from '../../api/test/support/helpers.js'
import { addApplicants, JOB, newOrganization, newRecruiter, setUpStaff } from '../../api/test/support/interviews.js'
import { accessible, mailLink, pageFor, register, shot, signIn, verified } from './support.js'

const root = resolve(import.meta.dirname, '../../..')
async function setPassword(page: Page, path: string, password = PASSWORD) {
  await page.goto(path)
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('Your password is set')).toBeVisible()
}

test('candidate: register, verify, sign in, edit profile, refresh, sign out', async ({ page, context }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('status of 40')) problems.push(m.text()) })

  await page.goto('/candidate/register')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Enter your full name.')).toBeVisible()
  await accessible(page)
  await shot(page, 'register-errors')

  const email = await verified(page)
  await accessible(page)
  await signIn(page, 'candidate', email)
  await expect(page).toHaveURL(/\/candidate\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Welcome, Asha Rao' })).toBeVisible()

  await page.getByLabel('Phone').fill('12345')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Use the international format')).toBeVisible()
  await page.getByLabel('Phone').fill('+91 98765 43210')
  await page.getByLabel('Headline').fill('Backend engineer')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Profile saved.')).toBeVisible()
  await accessible(page)
  await shot(page, 'candidate-dashboard')

  // Tokens are out of reach of page scripts, and nothing is in web storage.
  expect(await page.evaluate(() => [document.cookie, localStorage.length, sessionStorage.length])).toEqual(['', 0, 0])
  const cookies = await context.cookies(['http://localhost:3000/api/v1/auth/refresh'])
  expect(cookies.map((c) => [c.name, c.httpOnly, c.sameSite]).sort()).toEqual([['access', true, 'Lax'], ['refresh', true, 'Lax']])

  // When the access token expires the session renews without a new sign-in.
  await context.clearCookies({ name: 'access' })
  await page.reload()
  await expect(page.getByLabel('Phone')).toHaveValue('+919876543210')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/candidate\/login$/)
  await page.goto('/candidate/dashboard')
  await expect(page).toHaveURL(/login\?reason=expired/)
  expect(problems).toEqual([])
})

test('candidate: unverified sign-in offers a new link; password reset works', async ({ page }) => {
  const pending = uniqueEmail('pending')
  await register(page, pending)
  await signIn(page, 'candidate', pending)
  await expect(page.getByText('Confirm your email address before signing in.')).toBeVisible()
  await page.waitForTimeout(1100) // Supabase allows one email per second here.
  await page.getByRole('button', { name: 'Send a new confirmation link' }).click()
  await expect(page.getByText('We sent a new confirmation link')).toBeVisible()

  const email = await verified(page)
  await page.goto('/candidate/forgot-password')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText('a reset link is on its way')).toBeVisible()
  const link = await mailLink(email, 'Reset your password')
  await setPassword(page, link, NEW_PASSWORD)
  await signIn(page, 'candidate', email, PASSWORD)
  await expect(page.getByText('Incorrect email or password.')).toBeVisible()
  await signIn(page, 'candidate', email, NEW_PASSWORD)
  await expect(page).toHaveURL(/dashboard/)
  // Using the link a second time fails with a way forward.
  await page.goto(link)
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByRole('link', { name: 'Request a new link' })).toBeVisible()
})

test('admin: first admin, organization, recruiter, disable and enable', async ({ page, browser }) => {
  const boss = uniqueEmail('boss')
  execFileSync('node', [resolve(root, 'apps/api/dist/cli/bootstrap-admin.js'), '--email', boss, '--name', 'Priya Admin'], { env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env } })
  await setPassword(page, await mailLink(boss, 'Set up your account'))
  await accessible(page)
  await shot(page, 'admin-login')
  await signIn(page, 'admin', boss)
  await expect(page.getByRole('heading', { name: 'People and organizations' })).toBeVisible()

  await page.getByRole('button', { name: 'Add organization' }).click()
  await page.getByLabel('Organization name').fill('Acme Hiring')
  await page.getByRole('dialog').getByRole('button', { name: 'Add organization' }).click()
  await expect(page.getByText('Acme Hiring was added.')).toBeVisible()

  const recruiter = uniqueEmail('recruiter')
  await page.getByRole('button', { name: 'Invite recruiter' }).click()
  await page.getByLabel('Full name').fill('Ravi Recruiter')
  await page.getByLabel('Work email').fill(boss)
  await page.getByLabel('Organization', { exact: true }).selectOption({ label: 'Acme Hiring' })
  await page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(page.getByText('An account with this email already exists.')).toBeVisible()
  await accessible(page)
  await shot(page, 'invite-dialog')
  await page.getByLabel('Work email').fill(recruiter)
  await page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(page.getByText(`Invitation sent to ${recruiter}.`)).toBeVisible()

  const other = await (await browser.newContext({ baseURL: 'http://localhost:3000' })).newPage()
  await setPassword(other, await mailLink(recruiter, 'Set up your account'))
  await signIn(other, 'candidate', recruiter)
  await expect(other.getByText('Incorrect email or password.')).toBeVisible()
  await signIn(other, 'admin', recruiter)
  await expect(other.getByText('Acme Hiring')).toBeVisible()
  await expect(other.getByRole('button', { name: 'Invite recruiter' })).toHaveCount(0)
  await accessible(other)

  await page.reload()
  await page.getByRole('button', { name: 'Disable Ravi Recruiter' }).click()
  await page.getByRole('button', { name: 'Disable account' }).click()
  await expect(page.getByText('Ravi Recruiter is now disabled.')).toBeVisible()
  await accessible(page)
  await shot(page, 'admin-dashboard')
  await other.reload()
  await expect(other.getByText('This account has been disabled')).toBeVisible()
  // Check the reply itself: the same notice is already on the page.
  const refused = other.waitForResponse((r) => r.url().endsWith('/auth/admin/login'))
  await signIn(other, 'admin', recruiter)
  expect((await refused).status()).toBe(403)
  await expect(other.getByText('This account has been disabled')).toBeVisible()

  await page.getByRole('button', { name: 'Enable Ravi Recruiter' }).click()
  await page.getByRole('button', { name: 'Enable account' }).click()
  await expect(page.getByText('Ravi Recruiter is now active.')).toBeVisible()
  await signIn(other, 'admin', recruiter)
  await expect(other).toHaveURL(/\/admin\/dashboard$/)
})

test('platform admins see the interviews of all organizations, recruiters do not', async ({ page, browser }) => {
  const boss = await setUpStaff()
  const orgs = await Promise.all(['Acme', 'Globex'].map((name) => newOrganization(boss, name)))
  const people = [[{ name: 'Asha Scored', interview: 'COMPLETED', result: assessment }, { name: 'Bala Pending', interview: 'PENDING' }], [{ name: 'Chitra Running', interview: 'IN_PROGRESS' }, { name: 'Deepa Applied' }]]
  for (const [n, org] of orgs.entries()) {
    const { rows } = await admin.query('insert into public.jobs (organization_id, title, description, skills, questions_per_skill) values ($1, $2, $3, $4, $5) returning id', [org, JOB.title, JOB.description, JOB.skills, JOB.questionsPerSkill])
    await addApplicants(rows[0].id, org, people[n]!)
  }
  await signIn(page, 'admin', boss.email)
  await page.getByRole('link', { name: 'See the interviews of all organizations' }).click()
  const table = page.getByRole('region', { name: 'Interviews table' })
  for (const name of ['Asha Scored', 'Bala Pending', 'Chitra Running']) await expect(table.getByText(name)).toBeVisible()
  await expect(table.getByText('Deepa Applied')).toHaveCount(0)
  await expect(page.getByRole('row', { name: /^Globex/ }).last()).toContainText('1010')
  await accessible(page)
  await shot(page, 'platform-interviews')

  await page.getByRole('button', { name: 'No interview yet (1)' }).click()
  await expect(table.getByRole('row', { name: /Deepa Applied.*Applied, not approved/ })).toBeVisible()
  await page.getByRole('button', { name: 'All interviews (3)' }).click()
  await page.getByLabel('Organization', { exact: true }).selectOption(orgs[0]!)
  await page.getByLabel('Status').selectOption('COMPLETED')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByRole('button', { name: 'All interviews (1)' })).toBeVisible()
  await expect(table.getByText('Bala Pending')).toHaveCount(0)

  await page.getByRole('button', { name: 'Points of Asha Scored' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(`${assessment.score} of 100`)).toBeVisible()
  await expect(dialog.getByText(assessment.questions[0]!.evidence)).toHaveCount(0)
  await accessible(page)
  await shot(page, 'platform-interview-points')
  await page.getByRole('button', { name: 'Close' }).click()
  // This candidate has agreed to no text that names platform admins.
  await page.getByRole('button', { name: 'Video of Asha Scored' }).click()
  await dialog.getByRole('button', { name: 'Open recording' }).click()
  await expect(dialog.getByText('You cannot open this recording.')).toBeVisible()
  await accessible(page)
  await shot(page, 'platform-interview-video')
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByRole('button', { name: 'All interviews (3)' })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await shot(page, 'platform-interviews-mobile')

  // An organization on the dashboard opens its interviews. The choice stays when searching again.
  await page.getByRole('link', { name: 'People and organizations' }).click()
  await page.getByRole('link', { name: /^Globex/ }).click()
  await expect(page.getByRole('button', { name: 'All interviews (1)' })).toBeVisible()
  await expect(table.getByText('Chitra Running')).toBeVisible()
  await expect(page.getByLabel('Organization', { exact: true })).toHaveValue(orgs[1]!)
  await page.getByLabel('Status').selectOption('PENDING')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByRole('button', { name: 'All interviews (0)' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByRole('button', { name: 'All interviews (3)' })).toBeVisible()

  const recruiter = await newRecruiter(boss, orgs[0]!)
  const other = await pageFor(browser, recruiter.client, '/admin/dashboard')
  await expect(other.getByRole('heading', { name: 'Welcome, Ravi Recruiter' })).toBeVisible()
  await expect(other.getByRole('link', { name: 'See the interviews of all organizations' })).toHaveCount(0)
  await other.goto('/admin/interviews')
  await expect(other).toHaveURL(/\/admin\/login\?reason=portal$/)
})

test('there are no staff registration pages, and security headers are set', async ({ page, request }) => {
  for (const path of ['/admin/register', '/admin/signup', '/recruiter/register', '/register']) expect((await page.goto(path))!.status()).toBe(404)
  const headers = (await request.get('/candidate/login')).headers()
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['referrer-policy']).toBe('no-referrer')
})

test('a candidate session cannot open the admin dashboard', async ({ page }) => {
  await signIn(page, 'candidate', await verified(page))
  await expect(page).toHaveURL(/candidate\/dashboard/)
  await page.goto('/admin/dashboard')
  await expect(page.getByText('That account does not have access to this area.')).toBeVisible()
})

test('behind a proxy, a faked X-Forwarded-For does not dodge the address limit', async ({ request }) => {
  // The host in front of Next.js appends the real address after anything the visitor sent.
  const statuses: number[] = []
  for (let i = 0; i < 22; i++) {
    const r = await request.post('/api/v1/auth/admin/login', { headers: { origin: 'http://localhost:3000', 'x-forwarded-for': `203.0.113.${i}, 198.51.100.7` }, data: { email: uniqueEmail('spoof'), password: PASSWORD } })
    statuses.push(r.status())
  }
  expect(statuses.at(-1)).toBe(429)
})

test('small screens do not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const path of ['/candidate/register', '/candidate/login', '/admin/login', '/candidate/forgot-password']) {
    await page.goto(path)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await accessible(page)
  }
  await page.goto('/candidate/register')
  await shot(page, 'mobile-register')
})
