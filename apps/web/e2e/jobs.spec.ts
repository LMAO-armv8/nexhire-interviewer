import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { assessment, unfinished } from '../../api/test/support/assessment.js'
import { admin, mailsTo, newCandidate, PASSWORD, refuseMail, uniqueEmail } from '../../api/test/support/helpers.js'
import { answerCount, startEngine } from '../../api/test/support/engine.js'
import { addApplicants, applyWith, JOB, newOrganization, newRecruiter, pdf, setUpStaff } from '../../api/test/support/interviews.js'
import { payAtRazorpay } from '../../api/test/support/open-interviews.js'
import { accessible, checkoutWith, introduce, mailLink, pageFor, passCheck, register, shot, signIn, speak, startCall, steadyCamera, WEB } from './support.js'

let recruiter: Awaited<ReturnType<typeof newRecruiter>>
let organization: string
let engine: Awaited<ReturnType<typeof startEngine>>

test.beforeAll(async () => {
  const boss = await setUpStaff()
  organization = await newOrganization(boss, 'Acme')
  ;[recruiter, engine] = await Promise.all([newRecruiter(boss, organization), startEngine()])
})
test.afterAll(() => engine.stop())

const newJob = async (title = JOB.title): Promise<string> => (await recruiter.client.post('/jobs', { organizationId: organization, ...JOB, title })).body.id
const resume = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/pdf', buffer })
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('the whole path: job, application, interview, score, ranking', async ({ browser }) => {
  test.setTimeout(330_000)
  // The recruiter creates a job.
  const staff = await pageFor(browser, recruiter.client, '/admin/dashboard')
  await expect(staff.getByText('No jobs yet.')).toBeVisible()
  await staff.getByRole('button', { name: 'Create job' }).click()
  const form = staff.getByRole('dialog')
  await form.getByLabel('Title').fill('Data engineer')
  await form.getByLabel('Description').fill('Build our pipelines.\n\nWork in Hyderabad.')
  await form.getByLabel('Skills to test').fill('SQL\n sql ')
  await form.getByRole('button', { name: 'Create job' }).click()
  await expect(form.getByText('A skill is listed twice.')).toBeVisible()
  await accessible(staff)
  await form.getByLabel('Skills to test').fill('SQL\nPython')
  await shot(staff, 'job-form')
  await form.getByRole('button', { name: 'Create job' }).click()
  await expect(staff.getByRole('heading', { name: 'Data engineer' })).toBeVisible()
  await expect(staff.getByText('Nobody has applied yet.')).toBeVisible()
  const link = await staff.getByText(/^http.*\/jobs\//).innerText()

  // A visitor opens the link, registers in one tab, and comes back to the job after signing in.
  const context = await browser.newContext({ baseURL: WEB })
  await context.addInitScript(steadyCamera)
  const page = await context.newPage()
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Data engineer' })).toBeVisible()
  await expect(page.getByText('Work in Hyderabad.')).toBeVisible()
  await expect(page.getByText('Python')).toHaveCount(0)
  await accessible(page)
  await shot(page, 'job-visitor')
  await page.getByRole('link', { name: 'Create an account' }).click()
  const email = uniqueEmail('apply')
  await page.getByLabel('Full name').fill('Asha Rao')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  const mail = await context.newPage()
  await mail.goto(await mailLink(email, 'Confirm your email'))
  await mail.getByRole('button', { name: 'Confirm email' }).click()
  await signIn(mail, 'candidate', email)
  await expect(mail).toHaveURL(link)
  await page.close()

  // The notice comes before the file. Wrong files are refused with a reason.
  await expect(mail.getByText(/^Recruiters of Acme/)).toBeVisible()
  await expect(mail.getByText(/Google Cloud stores the file\. Supabase/)).toBeVisible()
  await accessible(mail)
  await shot(mail, 'job-apply')
  const send = mail.getByRole('button', { name: 'Send application' })
  await send.click()
  await expect(mail.getByText('Choose your resume.')).toBeVisible()
  await mail.getByLabel('Your resume').setInputFiles(resume('notes.txt', Buffer.from('x')))
  await send.click()
  await expect(mail.getByText('This file type is not accepted.')).toBeVisible()
  await mail.getByLabel('Your resume').setInputFiles(resume('fake.pdf', Buffer.from('not a pdf')))
  await send.click()
  await expect(mail.getByText('We could not accept this file.')).toBeVisible()
  await accessible(mail)
  await mail.getByLabel('Your resume').setInputFiles(resume('Asha Rao.pdf', pdf()))
  await send.click()
  // The interview opens by itself. Whoever leaves finds it again on the job page and the dashboard.
  await expect(mail).toHaveURL(/\/candidate\/interviews\/[\w-]+$/)
  await expect(mail.getByRole('link', { name: 'Wait for a manual interview' })).toBeVisible()
  await expect(mail.getByText('299 rupees')).toBeVisible()
  await expect(mail.getByRole('button', { name: 'I agree, continue' })).toHaveCount(0)
  await accessible(mail)
  await shot(mail, 'job-choice')
  await mail.goto(link)
  await expect(mail.getByText('You applied for this job.')).toBeVisible()
  await expect(mail.getByRole('link', { name: 'Take the AI interview now' })).toBeVisible()
  await accessible(mail)
  await shot(mail, 'job-applied')
  await mail.getByRole('link', { name: 'Follow it on your dashboard' }).click()
  await expect(mail.getByText(/The hiring team will contact you if they invite you to a manual interview/)).toBeVisible()
  await accessible(mail)

  // The recruiter sees the applicant and the resume, and has nothing to approve.
  await staff.reload()
  await staff.getByRole('link', { name: 'Asha Rao' }).click()
  await expect(staff.getByText(email)).toBeVisible()
  const download = staff.waitForEvent('download')
  await staff.getByRole('button', { name: 'Download resume' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Asha Rao.pdf')
  expect(readFileSync(await file.path()).equals(pdf())).toBe(true)
  await expect(staff.getByRole('button', { name: 'Open recording' })).toHaveCount(0)
  await accessible(staff)
  await shot(staff, 'application-new')
  await expect(staff.getByText('Interview: waits for manual interview. Evaluation: none.')).toBeVisible()
  await expect(staff.getByRole('button', { name: 'Approve interview' })).toHaveCount(0)
  expect(await mailsTo(email, 'Your interview')).toEqual([])

  // The candidate takes the interview.
  await mail.getByRole('link', { name: 'Take the AI interview now' }).click()
  await mail.getByRole('button', { name: 'Take the AI interview' }).click()
  await mail.getByRole('checkbox').check()
  await mail.getByRole('button', { name: 'I agree, continue' }).click()
  await expect(mail.getByRole('heading', { name: 'Pay for your AI interview' })).toBeVisible()
  await expect(mail.getByText('You do not have to pay.')).toBeVisible()
  await accessible(mail)
  await shot(mail, 'job-payment')
  await checkoutWith(mail, (orderId) => payAtRazorpay(orderId))
  await mail.getByRole('button', { name: 'Pay 299 rupees' }).click()
  await expect(mail).toHaveURL(/\/candidate\/interviews\/[\w-]+$/)
  await staff.reload()
  await expect(staff.getByText('Interview: not started. Evaluation: pending.')).toBeVisible()
  await startCall(mail)
  await expect(mail.getByText('Your interviewer is here.')).toBeVisible({ timeout: 90_000 })
  const { rows: [{ id }] } = await admin.query('select i.id from public.interviews i join public.candidates c on c.id = i.candidate_id join public.users u on u.id = c.user_id where u.email = $1', [email])
  const answer = async (n: number) => {
    // The interviewer speaks first.
    await mail.waitForTimeout(4000)
    await speak(mail)
    await expect.poll(() => answerCount(id), { timeout: 20_000 }).toBe(n)
  }
  await introduce(mail)
  await answer(1)
  await answer(2)
  await mail.reload()
  await passCheck(mail, 'Continue the interview')
  await expect(mail.getByText('Your interviewer is here.')).toBeVisible({ timeout: 90_000 })
  await answer(3)
  await staff.reload()
  await expect(staff.getByRole('button', { name: 'Score now' })).toHaveCount(0)
  await mail.waitForTimeout(4000)
  // First the connection fails, so the end can be seen. The page tries again by itself.
  await mail.route('**/recording/finish', (route) => route.abort())
  await speak(mail)

  // After the last answer the interviewer says goodbye, and the page ends the interview by itself.
  // The words follow the voice, and the call ends with the last one.
  await expect(mail.getByText(/^That was the last question\./)).toBeVisible({ timeout: 30_000 })
  await expect(mail.getByRole('heading', { name: 'Your interview is over' })).toBeVisible({ timeout: 15_000 })
  await expect(mail.getByText('Saving your recording')).toBeVisible()
  // After a refusal it waits for the candidate.
  await mail.unroute('**/recording/finish')
  await mail.route('**/recording/finish', (route) => route.fulfill({ status: 409, json: {} }))
  await expect(mail.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 30_000 })
  await accessible(mail)
  await shot(mail, 'call-over')
  await mail.unroute('**/recording/finish')
  await mail.getByRole('button', { name: 'Try again' }).click()
  await expect(mail.getByRole('heading', { name: 'Thank you' })).toBeVisible({ timeout: 30_000 })

  // The score arrives by itself. The recruiter sees the reasons above the recording.
  await expect(async () => {
    await staff.reload()
    await expect(staff.getByText('Interview: completed. Evaluation: completed.')).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 30_000 })
  await staff.getByRole('link', { name: 'Data engineer' }).click()
  const row = staff.getByRole('row', { name: /Asha Rao/ })
  await expect(row.getByRole('cell').first()).toHaveText('1')
  const score = await row.getByRole('cell').nth(2).innerText()
  expect(Number(score)).toBeGreaterThan(0)
  await row.getByRole('link').click()
  await expect(staff.getByText('Level reached: Expert.')).toBeVisible()
  await expect(staff.getByRole('region', { name: 'Reasons table' }).getByRole('row')).toHaveCount(5)
  expect(await staff.getByRole('heading', { level: 2 }).allInnerTexts()).toEqual(['Candidate', 'Your decision', 'Score', 'Recording'])
  await staff.getByRole('button', { name: 'Open recording' }).click()
  await expect(staff.locator('video')).toBeVisible()
  await staff.getByRole('button', { name: 'Shortlisted' }).click()
  await staff.getByRole('button', { name: 'Change without email' }).click()
  await expect(staff.getByText('Set by Ravi Recruiter on')).toBeVisible()
  await expect(staff.getByRole('button', { name: 'Shortlisted' })).toHaveAttribute('aria-pressed', 'true')
  await accessible(staff)
  await shot(staff, 'application-scored')

  // The candidate sees the status but no score, and can withdraw.
  await mail.getByRole('link', { name: 'Your dashboard' }).click()
  await expect(mail).toHaveURL(/\/candidate\/dashboard$/)
  await expect(mail.getByRole('heading', { name: 'Your applications' })).toBeVisible()
  await expect(mail.getByText('You are shortlisted. The hiring team will contact you about the next steps.')).toBeVisible()
  const seen = await mail.locator('main').innerText()
  // As a number of its own: the random names of the test can contain the same digits.
  expect(seen).not.toMatch(new RegExp(`\\b${score}\\b`))
  for (const secret of ['Expert', 'of 100']) expect(seen).not.toContain(secret)
  await shot(mail, 'candidate-applications')
  await mail.getByRole('button', { name: 'Withdraw application for Data engineer' }).click()
  await accessible(mail)
  await mail.getByRole('button', { name: 'Withdraw and delete' }).click()
  await expect(mail.getByText('You withdrew this application. Your files are deleted.')).toBeVisible()
  await staff.reload()
  await expect(staff.getByText('Application not found.')).toBeVisible()
})

test('ranking: ranked first, others with the reason, over several pages', async ({ browser }) => {
  const id = await newJob('Ranked job')
  const scored = (score: number) => ({ ...assessment, score })
  await addApplicants(id, organization, [
    { name: 'Open One', interview: 'PENDING' }, { name: 'Low One', interview: 'COMPLETED', result: scored(40) }, { name: 'Cut Off', interview: 'COMPLETED', result: unfinished },
    { name: 'Top One', interview: 'COMPLETED', result: scored(80) }, { name: 'No Score', interview: 'COMPLETED' },
    ...Array.from({ length: 50 }, (_, n) => ({ name: `Later ${n}` })),
  ])
  const page = await pageFor(browser, recruiter.client, `/admin/jobs/${id}`)
  const rows = page.getByRole('region', { name: 'Applicants table' }).getByRole('row')
  await expect(rows).toHaveCount(51)
  const cells = async (n: number) => (await rows.nth(n).getByRole('cell').allInnerTexts()).slice(0, 7)
  expect([await cells(1), await cells(2), await cells(3), await cells(4), await cells(5)]).toEqual([
    ['1', 'Top One', '80', 'Advanced', 'Completed', 'Completed', 'New'], ['2', 'Low One', '40', 'Advanced', 'Completed', 'Completed', 'New'],
    ['None', 'Open One', '', '', 'Not started', 'Pending', 'New'], ['None', 'Cut Off', `${unfinished.score} (partial)`, 'Basic', 'Partially completed', 'Completed', 'New'],
    ['None', 'No Score', '', '', 'Completed', 'Pending', 'New'],
  ])
  await expect(page.getByText('Nobody is rejected automatically.')).toBeVisible()
  await accessible(page)
  await shot(page, 'ranking')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await expect(rows).toHaveCount(6)
  await page.setViewportSize({ width: 360, height: 740 })
  expect(await fits(page)).toBe(true)
})

test('job: the test locks after an application, closing stops the link, deleting asks first', async ({ browser, page: visitor }) => {
  const id = await newJob('Short job')
  const candidate = await newCandidate()
  const page = await pageFor(browser, recruiter.client, `/admin/jobs/${id}`)
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Questions per skill').fill('3')
  await page.getByRole('button', { name: 'Save job' }).click()
  await expect(page.getByText('9 in total, 3 per skill')).toBeVisible()

  await applyWith(candidate.client, id, pdf())
  await page.reload()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByText('Somebody already applied')).toBeVisible()
  await expect(page.getByLabel('Skills to test')).not.toBeEditable()
  await accessible(page)
  await page.getByLabel('Title').fill('Longer job')
  await page.getByRole('button', { name: 'Save job' }).click()
  await expect(page.getByRole('heading', { name: 'Longer job' })).toBeVisible()

  await expect(page.getByRole('button', { name: 'Delete job' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close job' }).click()
  await expect(page.getByText('The link does not work while the job is closed.')).toBeVisible()
  await visitor.goto(`/jobs/${id}`)
  await expect(visitor.getByText('This job is not open.')).toBeVisible()
  await accessible(visitor)
  await page.getByRole('button', { name: 'Delete job' }).click()
  await expect(page.getByText('This deletes the job with its 1 applicant')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page).toHaveURL(/\/admin\/jobs$/)
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible()
  await expect(page.getByText('The job was deleted.')).toBeVisible()
  await expect(page.getByText('Longer job')).toHaveCount(0)
})

test('the candidate sees each status as soon as it is set, without an email', async ({ browser }) => {
  const candidate = await newCandidate()
  const id = (await applyWith(candidate.client, await newJob('Status job'), pdf())).body.id
  const staff = await pageFor(browser, recruiter.client, `/admin/applications/${id}`)
  const page = await pageFor(browser, candidate.client, '/candidate/dashboard')
  const interview = page.getByRole('link', { name: 'Take the AI interview now' })
  const waiting = 'The hiring team will contact you if they invite you to a manual interview. If you do not want to wait, take the AI interview now.'
  await expect(page.getByText(waiting, { exact: true })).toBeVisible()
  await expect(staff.getByText('The candidate sees a change at once.')).toBeVisible()
  for (const [status, text, open] of [
    ['Rejected', 'The hiring team has decided not to go on with your application.', false],
    ['Shortlisted', `You are shortlisted. ${waiting}`, true],
    ['Hired', 'Good news. The hiring team would like to hire you and will contact you.', true],
    ['New', waiting, true],
  ] as const) {
    await staff.getByRole('button', { name: status, exact: true }).click()
    await expect(staff.getByRole('dialog').getByText('even if you send no email')).toBeVisible()
    await staff.getByRole('button', { name: 'Change without email' }).click()
    await expect(staff.getByRole('button', { name: status, exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(page.getByText(text, { exact: true })).toBeVisible()
    await expect(interview).toHaveCount(open ? 1 : 0)
    if (status === 'Rejected') { await accessible(page); await shot(page, 'candidate-rejected') }
  }
  expect(await mailsTo(candidate.email, 'Your application')).toHaveLength(0)
})

test('status emails: the recruiter reads the email first, and a failed one can be sent again', async ({ browser }) => {
  const candidate = await newCandidate()
  const id = (await applyWith(candidate.client, await newJob('Mail job'), pdf())).body.id
  const page = await pageFor(browser, recruiter.client, `/admin/applications/${id}`)
  const dialog = page.getByRole('dialog')
  const status = (name: string) => page.getByRole('button', { name, exact: true })

  await status('Rejected').click()
  await expect(dialog.getByText(`This email goes to ${candidate.email}.`)).toBeVisible()
  await expect(dialog.getByText(recruiter.email)).toBeVisible()
  await expect(dialog.getByText('has decided not to go on with your application.')).toBeVisible()
  await accessible(page)
  await shot(page, 'status-email')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(status('New')).toHaveAttribute('aria-pressed', 'true')

  await status('Shortlisted').click()
  await dialog.getByRole('button', { name: 'Change and send email' }).click()
  await expect(page.getByText('The candidate was told by email on')).toBeVisible()
  expect((await mailsTo(candidate.email, 'You are shortlisted'))).toHaveLength(1)

  await refuseMail(true)
  try {
    await status('Hired').click()
    await dialog.getByRole('button', { name: 'Change and send email' }).click()
    await expect(page.getByText('The email could not be sent. The status is saved.')).toBeVisible()
    await expect(status('Hired')).toHaveAttribute('aria-pressed', 'true')
    await accessible(page)
    await shot(page, 'status-email-failed')
    await page.getByRole('button', { name: 'Send again' }).click()
    await dialog.getByRole('button', { name: 'Send email' }).click()
    await expect(dialog.getByText('The email was not sent. Please try again later.')).toBeVisible()
  } finally { await refuseMail(false) }
  await dialog.getByRole('button', { name: 'Send email' }).click()
  await expect(page.getByText('The candidate was told by email on')).toBeVisible()
  expect((await mailsTo(candidate.email, 'Good news about your application'))).toHaveLength(1)

  // Every change can be told, also back to an earlier status.
  await status('New').click()
  await dialog.getByRole('button', { name: 'Change without email' }).click()
  await expect(page.getByText('No email was sent about this status.')).toBeVisible()
  await status('Shortlisted').click()
  await dialog.getByRole('button', { name: 'Change and send email' }).click()
  await expect(page.getByText('The candidate was told by email on')).toBeVisible()
  expect((await mailsTo(candidate.email, 'You are shortlisted'))).toHaveLength(2)

  await page.setViewportSize({ width: 360, height: 740 })
  await status('Rejected').click()
  expect(await fits(page)).toBe(true)
})

test('the sign-in page goes only to a job of ours, never to an address from a link', async ({ page }) => {
  const email = uniqueEmail('foreign')
  await register(page, email)
  await page.goto(await mailLink(email, 'Confirm your email'))
  await page.getByRole('button', { name: 'Confirm email' }).click()
  await expect(page.getByText('Your email is confirmed')).toBeVisible()
  await page.goto('/candidate/login?next=https://example.com&job=//example.com&redirect=/admin/dashboard')
  await page.evaluate(() => localStorage.setItem('apply-to-job', '//example.com/aaaaaaaaaaaaaaaaaaaaaaa'))
  await signIn(page, 'candidate', email)
  await expect(page).toHaveURL(`${WEB}/candidate/dashboard`)
  await expect(page.getByText('You have not applied yet.')).toBeVisible()
})

test('job pages fit a small screen', async ({ browser, page }) => {
  const id = await newJob('A long title for a small screen, Senior platform engineer')
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(`/jobs/${id}`)
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  expect(await fits(page)).toBe(true)
  await shot(page, 'mobile-job')
  const staff = await pageFor(browser, recruiter.client, '/admin/dashboard')
  await staff.setViewportSize({ width: 360, height: 740 })
  await expect(staff.getByRole('link', { name: /A long title/ })).toBeVisible()
  expect(await fits(staff)).toBe(true)
})
