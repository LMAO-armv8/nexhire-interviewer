import { expect, type Page, test } from '@playwright/test'
import { assessment, unfinished } from '../../api/test/support/assessment.js'
import { admin } from '../../api/test/support/helpers.js'
import { addApplicants, JOB, newOrganization, newRecruiter, setUpStaff } from '../../api/test/support/interviews.js'
import { accessible, pageFor, shot } from './support.js'

let boss: Awaited<ReturnType<typeof setUpStaff>>
let recruiter: Awaited<ReturnType<typeof newRecruiter>>
let beginner: typeof recruiter
let acmeName: string

const RECRUITER_PAGES = { dashboard: 'Welcome, Ravi Recruiter', jobs: 'Jobs', candidates: 'Candidates', 'ai-interviews': 'AI interviews', results: 'Interview results', shortlisted: 'Shortlisted', talent: 'Talent', settings: 'Settings' }
const PLATFORM_PAGES = { dashboard: 'Platform overview', organizations: 'Organizations', recruiters: 'Recruiters', people: 'Candidates', 'all-jobs': 'Jobs', interviews: 'Interviews of all organizations', analytics: 'Interview analytics', plans: 'Plans', audit: 'Audit log', settings: 'Settings' }

test.beforeAll(async () => {
  boss = await setUpStaff()
  const [acme, globex] = await Promise.all([newOrganization(boss, 'Acme'), newOrganization(boss, 'Globex')])
  ;[recruiter, beginner] = await Promise.all([newRecruiter(boss, acme), newRecruiter(boss, globex)])
  acmeName = (await admin.query('select name from public.organizations where id = $1', [acme])).rows[0].name
  const job = async (title: string): Promise<string> => (await recruiter.client.post('/jobs', { organizationId: acme, ...JOB, title })).body.id
  const [backend, data] = [await job('Backend engineer'), await job('Data engineer')]
  await addApplicants(backend, acme, [
    { name: 'Asha Scored', interview: 'COMPLETED', result: assessment }, { name: 'Bala Short', interview: 'COMPLETED', result: { ...assessment, score: 91 } },
    { name: 'Chitra Running', interview: 'IN_PROGRESS' }, { name: 'Deepa Cut', interview: 'COMPLETED', result: unfinished }, { name: 'Esha Waiting', interview: 'PENDING' },
  ])
  await addApplicants(data, acme, Array.from({ length: 27 }, (_, n) => ({ name: `Person ${n + 1}` })))
  const { rows } = await admin.query(`select a.id from public.applications a join public.candidates c on c.id = a.candidate_id join public.users u on u.id = c.user_id where u.full_name = 'Bala Short' and a.organization_id = $1`, [acme])
  expect((await recruiter.client.patch(`/applications/${rows[0].id}/status`, { status: 'SHORTLISTED', email: false })).status).toBe(200)
})

/** Opens each page on a computer and on a phone. */
async function visit(page: Page, pages: Record<string, string>, prefix: string) {
  for (const [path, heading] of Object.entries(pages)) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/${path}`)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(page.locator('main [data-slot="skeleton"]')).toHaveCount(0)
    await expect(page.locator('main').getByRole('button', { name: 'Try again' })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveCount(1)
    await accessible(page)
    await shot(page, `${prefix}-${path}`)
    await page.setViewportSize({ width: 360, height: 740 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true)
    await shot(page, `${prefix}-${path}-mobile`)
  }
}

test('recruiter: every page of the workspace works on a computer and on a phone', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await pageFor(browser, recruiter.client, '/admin/dashboard')
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  await visit(page, RECRUITER_PAGES, 'recruiter')
  // On a phone the menu opens from the side.
  await page.getByRole('button', { name: 'Open the menu' }).click()
  await accessible(page)
  await shot(page, 'recruiter-menu-mobile')
  await page.getByRole('dialog').getByRole('link', { name: 'Shortlisted' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Shortlisted' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(problems).toEqual([])
})

test('recruiter: from the pipeline to a candidate and back, with search, filters, order and pages', async ({ browser }) => {
  const page = await pageFor(browser, recruiter.client, '/admin/dashboard')
  await page.getByRole('link', { name: /2 candidates wait for your decision/ }).click()
  await expect(page).toHaveURL(/stage=REVIEW/)
  const rows = page.getByRole('region', { name: 'Candidates table' }).getByRole('row')
  await expect(rows).toHaveCount(3)
  await page.getByRole('link', { name: 'Asha Scored', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Asha Scored' })).toBeVisible()
  await expect(page.getByText('Given by AI')).toBeVisible()
  await expect(page.getByText('Decided by people')).toBeVisible()
  await accessible(page)
  await shot(page, 'recruiter-application')
  // The list is as it was.
  await page.goBack()
  await expect(rows).toHaveCount(3)

  await page.getByRole('button', { name: 'All (32)' }).click()
  await expect(rows).toHaveCount(26)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('26 to 32 of 32')).toBeVisible()
  await expect(rows).toHaveCount(8)
  await page.getByLabel('Job', { exact: true }).selectOption({ label: 'Backend engineer' })
  await expect(rows).toHaveCount(6)
  await page.getByLabel('Order').selectOption('score')
  await expect(rows.nth(1)).toContainText('Bala Short')
  await page.getByLabel('Search by name or email').fill('nobody-like-this')
  await expect(page.getByText('Nobody matches')).toBeVisible()
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await expect(rows).toHaveCount(26)

  await page.goto('/admin/shortlisted')
  await expect(page.getByRole('link', { name: 'Bala Short', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Asha Scored', exact: true })).toHaveCount(0)
})

test('recruiter: an organization without jobs sees the first steps, not zeros', async ({ browser }) => {
  const page = await pageFor(browser, beginner.client, '/admin/dashboard')
  await expect(page.getByText('Create a job')).toBeVisible()
  await expect(page.getByText('Recruitment pipeline')).toHaveCount(0)
  await shot(page, 'recruiter-empty')
  for (const path of ['jobs', 'candidates', 'results', 'talent']) {
    await page.goto(`/admin/${path}`)
    await expect(page.getByText(/No jobs yet|Nobody/).first()).toBeVisible()
    await expect(page.getByText('Asha Scored')).toHaveCount(0)
  }
  await accessible(page)
})

test('platform admin: every page of the control center works on a computer and on a phone', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await pageFor(browser, boss.client, '/admin/dashboard')
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  await visit(page, PLATFORM_PAGES, 'platform')
  expect(problems).toEqual([])
})

test('platform admin: analytics of one organization, jobs, people and the audit log', async ({ browser }) => {
  const page = await pageFor(browser, boss.client, '/admin/analytics')
  const row = page.getByRole('region', { name: 'Numbers by organization' }).getByRole('row', { name: new RegExp(`^${acmeName}`) })
  await expect(row).toBeVisible()
  // Interviews, not started, in progress, completed, scored.
  expect((await row.getByRole('cell').allInnerTexts()).slice(1, 6)).toEqual(['5', '1', '1', '3', '3'])
  await page.getByLabel('Organization', { exact: true }).selectOption({ label: acmeName })
  await expect(page).toHaveURL(/organizationId=/)
  await expect(page.getByText('2 finished, 1 partial')).toBeVisible()

  await page.goto('/admin/all-jobs')
  await page.getByLabel('Search by job title').fill('Data eng')
  await expect(page.getByRole('region', { name: 'Jobs table' }).getByRole('row', { name: new RegExp(`Data engineer.*${acmeName}.*27`) })).toBeVisible()
  await page.goto('/admin/people')
  await page.getByLabel('Search by name or email').fill('Asha Scored')
  await page.getByRole('link', { name: 'Interviews of Asha Scored' }).first().click()
  await expect(page.getByRole('button', { name: 'All interviews (1)' })).toBeVisible()
  await page.goto('/admin/audit')
  await page.getByRole('button', { name: 'Access to personal data' }).click()
  await expect(page.getByText('Looked at the candidates').first()).toBeVisible()
  await page.goto('/admin/plans')
  await expect(page.getByText('No subscriptions yet')).toBeVisible()
})

test('a page of the other role leads to the sign-in, for both roles', async ({ browser }) => {
  const [staff, chief] = [await pageFor(browser, recruiter.client, '/admin/settings'), await pageFor(browser, boss.client, '/admin/settings')]
  for (const [page, paths] of [[staff, ['organizations', 'recruiters', 'people', 'all-jobs', 'analytics', 'plans', 'audit']], [chief, ['jobs', 'candidates', 'ai-interviews', 'results', 'shortlisted', 'talent']]] as const) {
    for (const path of paths) {
      await page.goto(`/admin/${path}`)
      await expect(page, path).toHaveURL(/\/admin\/login\?reason=portal$/)
    }
  }
})
