import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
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
    const tone = new OscillatorNode(audio, { frequency: 800 })
    const sound = audio.createMediaStreamDestination()
    // A quiet hum that never stops. Questions of the interviewer are a tone of 440 Hz.
    tone.connect(new GainNode(audio, { gain: 0.05 })).connect(sound)
    tone.start()
    const stream = new MediaStream([...canvas.captureStream(15).getTracks(), ...sound.stream.getTracks()])
    Object.assign(window, { camera: stream, audio, sound })
    return stream
  }
}

const speech = readFileSync(resolve(import.meta.dirname, '../../../engine/apps/agent/tests/speech.wav')).toString('base64')
/** Says a sentence of about 4 seconds into the microphone of `steadyCamera`. */
export const speak = (page: Page) => page.evaluate(async (data) => {
  const { audio, sound } = window as never as { audio: AudioContext; sound: AudioNode }
  const buffer = await audio.decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer)
  const source = new AudioBufferSourceNode(audio, { buffer })
  source.connect(sound)
  source.start()
  await new Promise((r) => source.addEventListener('ended', r))
}, speech)

/** Opens the page of the call from the page of the interview, and starts. */
export async function startCall(page: Page, button?: string) {
  await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
  await passCheck(page, button)
}
/** Tries camera, microphone and sound, and starts. */
export async function passCheck(page: Page, button = 'Start the interview') {
  await page.getByRole('button', { name: 'Check camera and microphone' }).click({ timeout: 40_000 })
  await expect(page.getByText('We can hear you.')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Play the test sound' }).click()
  await page.getByRole('checkbox', { name: 'I can hear the sound clearly' }).check()
  await page.getByRole('button', { name: button }).click()
}
/** Both sides introduce themselves. After that the first question can be read. */
export async function introduce(page: Page) {
  await expect(page.getByText(/please introduce yourself in a few sentences\.$/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Listening to you')).toBeVisible()
  await speak(page)
  await expect(page.getByText(/question 1, basic\?/)).toBeVisible({ timeout: 20_000 })
}
export async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish the interview' }).click()
  await page.getByRole('button', { name: 'Finish now' }).click()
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

export type Window3 = Window & { payNow: (order: string) => Promise<object>; opened: object[] }
/** Replaces the script of Razorpay. `payment` says what the person does in its window; null closes it. */
export async function checkoutWith(page: Page, payment: (orderId: string) => Promise<{ paymentId: string; signature: string } | null>) {
  await page.exposeFunction('payNow', async (orderId: string) => {
    const paid = await payment(orderId)
    return paid && { razorpay_payment_id: paid.paymentId, razorpay_order_id: orderId, razorpay_signature: paid.signature }
  })
  await page.route('https://checkout.razorpay.com/v1/checkout.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.opened = []; window.Razorpay = class { constructor(o) { this.o = o; const { handler, modal, ...rest } = o; window.opened.push(rest) }
      open() { window.payNow(this.o.order_id).then((a) => a ? this.o.handler(a) : this.o.modal.ondismiss()) } }`,
  }))
}
