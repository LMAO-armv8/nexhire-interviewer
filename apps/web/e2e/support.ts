import AxeBuilder from '@axe-core/playwright'
import { type Browser, expect, type Page } from '@playwright/test'
import { type Client, linkFromMail, PASSWORD, uniqueEmail } from '../../api/test/support/helpers.js'

export const WEB = 'http://localhost:3000'
const shots = process.env.SHOTS
export const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

export async function accessible(page: Page) {
  // Colors are not final while a dialog or button is still fading.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => undefined))))
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
}
export const mailLink = async (to: string, subject: string) => { const { url } = await linkFromMail(to, subject); return url.pathname + url.search }

export async function register(page: Page, email: string) {
  await page.goto('/candidate/register')
  await page.getByLabel('Full name').fill('Asha Rao')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
}
export async function signIn(page: Page, portal: string, email: string, password = PASSWORD) {
  if (!page.url().includes(`/${portal}/login`)) await page.goto(`/${portal}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}
export async function verified(page: Page) {
  const email = uniqueEmail('e2e')
  await register(page, email)
  await page.goto(await mailLink(email, 'Confirm your email'))
  await expect(page).toHaveURL(/\/candidate\/verify-email$/)
  await page.getByRole('button', { name: 'Confirm email' }).click()
  await expect(page.getByText('Your email is confirmed')).toBeVisible()
  return email
}

/**
 * Chrome ends its test camera when it hears of any device change on the computer. The longer
 * tests need an undisturbed picture and sound, so they draw their own.
 */
export const steadyCamera = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const draw = canvas.getContext('2d')!
    let n = 0
    setInterval(() => { draw.fillStyle = `hsl(${n++ * 7}, 80%, 50%)`; draw.fillRect(0, 0, 640, 360) }, 66)
    const audio = new AudioContext()
    const tone = new OscillatorNode(audio)
    const sound = audio.createMediaStreamDestination()
    tone.connect(sound)
    tone.start()
    const stream = new MediaStream([...canvas.captureStream(15).getTracks(), ...sound.stream.getTracks()])
    Object.assign(window, { camera: stream })
    return stream
  }
}

export async function pageFor(browser: Browser, client: Client, path: string, setup?: () => void): Promise<Page> {
  const context = await browser.newContext({ baseURL: WEB })
  await context.addCookies([...client.cookies].map(([name, value]) => ({ name, value, url: WEB })))
  if (setup) await context.addInitScript(setup)
  // Counts every attempt to use the camera or microphone.
  await context.addInitScript(() => {
    const media = navigator.mediaDevices
    const original = media.getUserMedia.bind(media)
    Object.assign(window, { captures: 0 })
    media.getUserMedia = (c) => { (window as never as { captures: number }).captures++; return original(c) }
  })
  const page = await context.newPage()
  await page.goto(path)
  return page
}
