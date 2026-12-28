import { expect, type Page, test } from '@playwright/test'
import { admin, newCandidate } from '../../api/test/support/helpers.js'
import { answerCount, startEngine } from '../../api/test/support/engine.js'
import { newOrganization, newRecruiter, pdf, setUpStaff } from '../../api/test/support/interviews.js'
import { deliver, ordered, payAtRazorpay } from '../../api/test/support/open-interviews.js'
import { accessible, checkoutWith, introduce, pageFor, shot, speak, startCall, steadyCamera, type Window3 } from './support.js'

type Signed = Awaited<ReturnType<typeof newRecruiter>>
let boss: Signed, recruiter: Signed
let engine: Awaited<ReturnType<typeof startEngine>>

test.beforeAll(async () => {
  boss = await setUpStaff()
  const organization = await newOrganization(boss, 'Acme')
  ;[recruiter, engine] = await Promise.all([newRecruiter(boss, organization), startEngine()])
})
test.afterAll(() => engine.stop())

const resume = (text: string) => ({ name: 'Asha Rao.pdf', mimeType: 'application/pdf', buffer: pdf(text) })
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const idOf = (page: Page) => page.url().split('/')[5]!

test('the whole path: resume, consent, payment, interview, score, overview of the admin', async ({ browser }) => {
  test.setTimeout(330_000)
  const who = await newCandidate()
  const page = await pageFor(browser, who.client, '/candidate/dashboard', steadyCamera)
  await expect(page.getByRole('heading', { name: 'Test interview without a job' })).toBeVisible()
  await expect(page.getByText('It costs 299 rupees.')).toBeVisible()
  await accessible(page)
  await shot(page, 'open-start')
  await page.getByLabel('Your resume').setInputFiles(resume('I like long walks and good food'))
  await page.getByRole('button', { name: 'Start with this resume' }).click()

  await expect(page.getByRole('heading', { name: 'Before your test interview' })).toBeVisible()
  await expect(page.getByText(/The administrators of this platform can see.*Recruiters do not see this interview/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete this interview' })).toBeVisible()
  await accessible(page)
  await shot(page, 'open-consent')
  const id = idOf(page)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'I agree, continue' }).click()

  // The payment page says what is sold. Closing the window or a wrong answer opens nothing.
  await expect(page).toHaveURL(/\/payment$/)
  await expect(page.getByRole('heading', { name: 'Pay for your test interview' })).toBeVisible()
  for (const text of ['299 rupees, once', 'nobody promises you one', 'Recruiters do not see it', 'You get your money back if']) await expect(page.getByText(text)).toBeVisible()
  expect((await admin.query('select 1 from engine.sessions where id = $1', [id])).rowCount).toBe(0)
  await accessible(page)
  await shot(page, 'open-payment')
  let act: 'close' | 'forge' | 'pay' = 'close'
  await checkoutWith(page, async (orderId) => act === 'close' ? null : act === 'forge' ? { paymentId: 'pay_forged', signature: 'a'.repeat(64) } : payAtRazorpay(orderId))
  const pay = page.getByRole('button', { name: 'Pay 299 rupees' })
  await pay.click()
  await expect(pay).toBeEnabled()
  const opened = await page.evaluate(() => (window as never as Window3).opened)
  expect(opened).toEqual([{ key: 'rzp_test_local', order_id: expect.stringMatching(/^order_/), amount: 29900, currency: 'INR', name: expect.any(String), description: 'Test interview', prefill: { name: 'Asha Rao', email: who.email, contact: '' } }])
  act = 'forge'
  await pay.click()
  await expect(page.getByText('We could not confirm the payment yet.')).toBeVisible()
  await accessible(page)
  act = 'pay'
  await pay.click()

  // Paid. This resume has no skills, so another one is needed, without paying again.
  await expect(page).toHaveURL(new RegExp(`/candidate/interviews/${id}$`))
  await expect(page.getByRole('heading', { name: 'We need another resume' })).toBeVisible({ timeout: 30_000 })
  await accessible(page)
  await shot(page, 'open-resume-refused')
  await page.getByLabel('Your resume').setInputFiles(resume('Asha Rao, engineer. Skills: SQL, Python'))
  await page.getByRole('button', { name: 'Use this resume' }).click()
  await expect(page.getByText('Your questions are about these skills from your resume: SQL, Python.')).toBeVisible({ timeout: 30_000 })
  await accessible(page)
  await shot(page, 'open-ready')

  await startCall(page)
  await expect(page.getByText('Your interviewer is here.')).toBeVisible({ timeout: 90_000 })
  await introduce(page)
  // Two skills with three questions each. The interviewer speaks first.
  for (let n = 1; n <= 6; n++) {
    await page.waitForTimeout(4000)
    await speak(page)
    if (n < 6) await expect.poll(() => answerCount(id), { timeout: 20_000 }).toBe(n)
  }
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible({ timeout: 40_000 })
  await expect(async () => {
    await page.reload()
    await expect(page.getByText('Your interview is finished and scored.')).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 40_000 })
  await accessible(page)
  await shot(page, 'open-finished')

  // Platform admins see it with its video. Recruiters see nothing of it.
  const chief = await pageFor(browser, boss.client, '/admin/plans')
  await chief.getByRole('link', { name: 'See these interviews' }).click()
  await expect(chief.getByRole('row', { name: new RegExp(`${who.email}.*Paid, without a job.*Completed`) })).toBeVisible()
  await chief.getByRole('button', { name: 'Video of Asha Rao' }).click()
  await chief.getByRole('button', { name: 'Open recording' }).click()
  await expect(chief.locator('video')).toBeVisible()
  await accessible(chief)
  const staff = await pageFor(browser, recruiter.client, '/admin/candidates')
  await expect(staff.getByText('Nobody here yet')).toBeVisible()
  await expect(staff.getByRole('link', { name: 'Talent' })).toHaveCount(0)

  // The candidate sees does not see the score, and leaves.
  await page.getByRole('link', { name: 'Your dashboard' }).click()
  await expect(page.getByText('Your interview is finished.')).toBeVisible()
  expect(await page.locator('main').innerText()).not.toMatch(/shortlisted|rejected|level reached|expert|of 100/i)
  await page.getByRole('link', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Withdraw consent' }).click()
  await expect(page.getByText('You do not get your money back.')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Delete and close' }).click()
  await expect(page.getByText('Your resume, recording, answers and scores are deleted')).toBeVisible()
  await chief.reload()
  await expect(chief.getByRole('row', { name: /Asha Rao.*Withdrawn/ })).toBeVisible()
})

test('a payment whose answer got lost is found, by the webhook or by asking Razorpay', async ({ browser }) => {
  const [one, two] = await Promise.all([newCandidate(), newCandidate()])
  const first = await ordered(one.client)
  await deliver((await payAtRazorpay(first.orderId)).event, 'http://127.0.0.1:4000/api/v1')
  const page = await pageFor(browser, one.client, `/candidate/interviews/${first.id}/payment`)
  await expect(page).toHaveURL(new RegExp(`${first.id}$`))
  await expect(page.getByText(/Your questions are about these skills/)).toBeVisible({ timeout: 30_000 })

  const second = await ordered(two.client)
  await payAtRazorpay(second.orderId)
  const other = await pageFor(browser, two.client, `/candidate/interviews/${second.id}`)
  await other.getByRole('link', { name: 'Go to the payment' }).click()
  // Without a payment window: the script is not even loaded.
  let loaded = 0
  await other.route('https://checkout.razorpay.com/**', (route) => { loaded++; return route.abort() })
  await other.getByRole('button', { name: 'Pay 299 rupees' }).click()
  await expect(other).toHaveURL(new RegExp(`${second.id}$`))
  expect(loaded).toBe(0)
})

test('only the payment page may load scripts of the payment service', async ({ browser }) => {
  const who = await newCandidate()
  const { id } = await ordered(who.client)
  const page = await pageFor(browser, who.client, `/candidate/interviews/${id}`)
  await page.route('https://checkout.razorpay.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.loaded = true' }))
  const load = () => page.evaluate(() => new Promise((done) => document.head.append(Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: () => done(true), onerror: () => done(false) }))))
  await expect(page.getByRole('link', { name: 'Go to the payment' })).toBeVisible()
  expect(await load()).toBe(false)
  await page.getByRole('link', { name: 'Go to the payment' }).click()
  await expect(page.getByRole('button', { name: 'Pay 299 rupees' })).toBeVisible()
  expect(await load()).toBe(true)
  await page.getByRole('link', { name: 'Not now' }).click()
  await expect(page.getByRole('link', { name: 'Go to the payment' })).toBeVisible()
  expect(await load()).toBe(false)
})

test('a blocked payment window is explained, and all pages fit a small screen', async ({ browser }) => {
  const who = await newCandidate()
  const { id } = await ordered(who.client)
  const page = await pageFor(browser, who.client, `/candidate/interviews/${id}/payment`)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.route('https://checkout.razorpay.com/**', (route) => route.abort())
  await page.getByRole('button', { name: 'Pay 299 rupees' }).click()
  await expect(page.getByText('The payment window could not be loaded.')).toBeVisible()
  expect(await fits(page)).toBe(true)
  await shot(page, 'mobile-open-payment')
  await page.goto('/candidate/dashboard')
  await expect(page.getByText('Not paid yet.')).toBeVisible()
  await expect(page.getByLabel('Your resume')).toHaveCount(0)
  expect(await fits(page)).toBe(true)
})
