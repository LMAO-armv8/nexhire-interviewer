import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { RecordingSegment } from '@app/contracts'
import { type Browser, chromium, expect, type Page, test } from '@playwright/test'
import ts from 'typescript'
import { admin, newCandidate } from '../../api/test/support/helpers.js'
import { startEngine } from '../../api/test/support/engine.js'
import { applicationOf, approvedInterview, newOrganization, newRecruiter, setUpStaff } from '../../api/test/support/interviews.js'
import { accessible, finish, pageFor, passCheck, shot, startCall, steadyCamera, WEB } from './support.js'
import { PartUploader, UploadRefused } from '../src/lib/recording/uploader.js'

const wait = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1000))

// Chrome's own test camera and microphone. The page code is the real one.
const devices = ['--use-fake-device-for-media-stream']
test.use({ launchOptions: { args: [...devices, '--use-fake-ui-for-media-stream', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])] } })

let candidate: Awaited<ReturnType<typeof newCandidate>>
let recruiter: typeof candidate
let boss: typeof candidate
let organization: string
let engine: Awaited<ReturnType<typeof startEngine>>

test.beforeAll(async () => {
  boss = await setUpStaff()
  organization = await newOrganization(boss, 'Acme')
  ;[candidate, recruiter, engine] = await Promise.all([newCandidate(), newRecruiter(boss, organization), startEngine()])
})
test.afterAll(() => engine.stop())

const captures = (page: Page) => page.evaluate(() => (window as never as { captures: number }).captures)
const interview = async () => (await approvedInterview(recruiter, candidate, organization)).id
const candidatePage = (browser: Browser, id: string, setup?: () => void) => pageFor(browser, candidate.client, `/candidate/interviews/${id}`, setup)
const recruiterPage = async (browser: Browser, id: string) => pageFor(browser, recruiter.client, `/admin/applications/${await applicationOf(id)}`)

async function agree(page: Page) {
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'I agree, continue' }).click()
}
async function record(page: Page) {
  await agree(page)
  await startCall(page)
  await expect(page.getByText('Recording is on')).toBeVisible()
}
async function openRecording(page: Page): Promise<RecordingSegment[]> {
  const reply = page.waitForResponse((r) => r.url().endsWith('/recording/open'))
  await page.getByRole('button', { name: /Open recording|Try again/ }).click()
  return (await reply).json()
}
/** Plays the video that is on the page, jumps to its end and returns what it holds. */
const inspect = (page: Page) => page.locator('video').evaluate(async (v: HTMLVideoElement) => {
  const until = (ok: () => boolean) => new Promise<void>((done, fail) => {
    const end = Date.now() + 10_000
    const check = () => { if (ok()) done(); else if (v.error || Date.now() > end) fail(new Error(v.error?.message ?? 'video timeout')); else setTimeout(check, 50) }
    check()
  })
  v.muted = true
  await v.play()
  await until(() => v.currentTime > 0.5)
  v.currentTime = 1e7
  await until(() => Number.isFinite(v.duration))
  return { width: v.videoWidth, height: v.videoHeight, seconds: v.duration }
})

// The only long test with Chrome's own camera, see steadyCamera. A device change in these
// seconds splits the recording, so it may run a second time.
test.describe('with the camera of Chrome', () => {
test.describe.configure({ retries: 1 })
test('consent first, then recording, and the recruiter can play it', async ({ browser }) => {
  const id = await interview()
  // The page of the call leads back as long as there is no consent.
  const page = await pageFor(browser, candidate.client, `/candidate/interviews/${id}/call`)
  await expect(page.getByRole('heading', { name: /^Interview with Acme/ })).toBeVisible()
  await expect(page.getByText(/LiveKit|Groq|Soniox|Google Cloud|Supabase/)).toHaveCount(0)
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'I agree, continue' })).toBeDisabled()
  await accessible(page)
  await shot(page, 'consent')

  await page.getByRole('button', { name: 'I do not agree' }).click()
  await expect(page.getByText('Please contact the hiring team')).toBeVisible()
  await accessible(page)
  await page.reload()
  await agree(page)
  await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
  await expect(page.getByRole('button', { name: 'Check camera and microphone' })).toBeVisible({ timeout: 40_000 })
  expect(await captures(page)).toBe(0)
  await accessible(page)

  await passCheck(page)
  await expect(page.getByText('Recording is on')).toBeVisible()
  // The recording goes on with the camera of the check.
  expect(await captures(page)).toBe(1)
  // The candidate sees a moving picture that is not black.
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => {
    const c = document.createElement('canvas').getContext('2d')!
    c.drawImage(v, 0, 0, 10, 10)
    return v.currentTime > 0.5 && c.getImageData(0, 0, 10, 10).data.some((n, i) => i % 4 !== 3 && n > 50)
  })).toBe(true)
  await accessible(page)
  await shot(page, 'recording')
  await wait(12)
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible()

  const viewer = await recruiterPage(browser, id)
  expect(await openRecording(viewer)).toMatchObject([{ segment: 1, state: 'READY', complete: true }])
  const video = await inspect(viewer)
  expect([video.width, video.height]).toEqual([640, 360])
  expect(video.seconds).toBeGreaterThan(11)
  await expect(viewer.getByText('This part is incomplete')).toHaveCount(0)
  await accessible(viewer)
  await shot(viewer, 'player')

  // A link that stopped working is replaced, and the video goes on where it was.
  await viewer.locator('video').evaluate(async (v: HTMLVideoElement) => { v.currentTime = 6; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); v.pause() })
  await viewer.evaluate(() => { const now = Date.now.bind(Date); Date.now = () => now() + 6 * 60_000 })
  const again = viewer.waitForResponse((r) => r.url().endsWith('/recording/open'))
  await viewer.locator('video').dispatchEvent('error')
  expect((await again).status()).toBe(200)
  await expect.poll(() => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual(6)

  // The consent text names platform admins, so they can play it too.
  const chief = await pageFor(browser, boss.client, '/admin/interviews')
  await chief.getByRole('button', { name: /^Video of/ }).first().click()
  await openRecording(chief)
  expect((await inspect(chief)).seconds).toBeGreaterThan(5)
  await accessible(chief)
  await shot(chief, 'platform-video')
})
})

test('a short loss of connection leaves no gap', async ({ browser }) => {
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  await record(page)
  await wait(8)
  await page.context().setOffline(true)
  await wait(5)
  await page.context().setOffline(false)
  await wait(3)
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible({ timeout: 20_000 })
  const viewer = await recruiterPage(browser, id)
  expect(await openRecording(viewer)).toMatchObject([{ state: 'READY', complete: true }])
  expect((await inspect(viewer)).seconds).toBeGreaterThan(15)
})

test('a reload continues as a second segment, and withdrawing deletes everything', async ({ browser }) => {
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  await record(page)
  await wait(12)
  await page.reload()
  await passCheck(page, 'Continue the interview')
  await expect(page.getByText('Recording is on')).toBeVisible()
  await wait(3)
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible()

  const viewer = await recruiterPage(browser, id)
  expect(await openRecording(viewer)).toMatchObject([{ segment: 1, state: 'READY', complete: false }, { segment: 2, state: 'READY', complete: true }])
  await expect(viewer.getByText('This part is incomplete')).toBeVisible()
  expect((await inspect(viewer)).seconds).toBeGreaterThan(9)
  // The second part starts by itself when the first one ends.
  await expect(viewer.getByRole('button', { name: 'Part 2' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  expect((await inspect(viewer)).seconds).toBeGreaterThan(2)
  await accessible(viewer)

  await page.getByRole('button', { name: 'Withdraw consent' }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Delete and close' }).click()
  await expect(page.getByText('Your recording, answers and scores are deleted and this interview is closed.')).toBeVisible()
  await viewer.reload()
  await expect(viewer.getByText('The candidate withdrew consent')).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Open recording' })).toHaveCount(0)
})

test('a camera that is lost for a moment comes back as a new segment', async ({ browser }) => {
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  await record(page)
  await wait(3)
  await page.evaluate(() => {
    const [track] = (window as never as { camera: MediaStream }).camera.getVideoTracks()
    track!.stop()
    track!.dispatchEvent(new Event('ended'))
  })
  await expect.poll(async () => (await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount).toBe(2)
  await expect(page.getByText('Recording is on')).toBeVisible()
  await wait(3)
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible()
  const viewer = await recruiterPage(browser, id)
  expect(await openRecording(viewer)).toMatchObject([{ segment: 1, state: 'READY', complete: false }, { segment: 2, state: 'READY', complete: true }])
})

test('a camera that keeps failing does not lock the candidate out', async ({ browser }) => {
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  const segments = async () => (await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount
  await record(page)
  for (const next of [2, 3, 3]) {
    await wait(1)
    await page.evaluate(() => {
      const [track] = (window as never as { camera: MediaStream }).camera.getVideoTracks()
      track!.stop()
      track!.dispatchEvent(new Event('ended'))
    })
    await expect.poll(segments).toBe(next)
  }
  await expect(page.getByText('The recording has stopped early')).toBeVisible()
  await page.reload()
  await passCheck(page, 'Continue the interview')
  await expect(page.getByText('Recording is on')).toBeVisible()
  expect(await segments()).toBe(4)
})

test('closing the tab after 60 seconds keeps at least 45 seconds', async ({ browser }) => {
  test.setTimeout(150_000)
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  await record(page)
  await wait(60)
  await page.close()
  const viewer = await recruiterPage(browser, id)
  expect(await openRecording(viewer)).toMatchObject([{ state: 'PROCESSING' }])
  await expect(viewer.getByText('This recording is not ready yet')).toBeVisible()
  await wait(26)
  expect(await openRecording(viewer)).toMatchObject([{ state: 'READY', complete: false }])
  expect((await inspect(viewer)).seconds).toBeGreaterThanOrEqual(45)

  await admin.query(`update public.interview_recordings set started_at = started_at - interval '91 days', expires_at = expires_at - interval '91 days' where interview_id = $1`, [id])
  await viewer.reload()
  expect(await openRecording(viewer)).toMatchObject([{ state: 'DELETED', url: null }])
  await expect(viewer.getByText('This recording was deleted')).toBeVisible()
})

test('a blocked camera stops the start and explains what to do', async () => {
  const blocked = await chromium.launch({ channel: process.env.CI_CHROMIUM ? undefined : 'chrome', args: [...devices, '--use-fake-ui-for-media-stream=deny'] })
  try {
    const id = await interview()
    const page = await candidatePage(blocked, id)
    await agree(page)
    await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
    await page.getByRole('button', { name: 'Check camera and microphone' }).click({ timeout: 40_000 })
    await expect(page.getByText('The browser blocked your camera or microphone.')).toBeVisible()
    await accessible(page)
    expect((await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount).toBe(0)
  } finally { await blocked.close() }
})

test('the candidate can choose another microphone', async ({ browser }) => {
  const page = await candidatePage(browser, await interview())
  await agree(page)
  await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Check camera and microphone' }).click({ timeout: 40_000 })
  const choice = page.getByLabel('Microphone', { exact: true })
  const other = await choice.locator('option').last().getAttribute('value')
  await expect(choice).not.toHaveValue(other!)
  await choice.selectOption(other)
  await expect.poll(() => captures(page)).toBe(2)
  // The page shows the microphone that is really in use.
  await expect(choice).toBeEnabled()
  await expect(choice).toHaveValue(other!)
  await expect(page.getByText('We can hear you.')).toBeVisible({ timeout: 15_000 })
})

test('the check before the start finds a microphone that sends nothing, and records nothing', async ({ browser }) => {
  const id = await interview()
  const page = await candidatePage(browser, id, steadyCamera)
  await agree(page)
  await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia
    navigator.mediaDevices.getUserMedia = async () => {
      navigator.mediaDevices.getUserMedia = open
      const stream = await open()
      await (window as never as { audio: AudioContext }).audio.suspend()
      return stream
    }
  })
  const segments = async () => (await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount
  const start = page.getByRole('button', { name: 'Start the interview' })
  await page.getByRole('button', { name: 'Check camera and microphone' }).click({ timeout: 40_000 })
  await expect(page.getByText('sends no sound')).toBeVisible({ timeout: 10_000 })
  await expect(start).toHaveCount(0)
  await accessible(page)
  // With another microphone the same page goes on. Hearing the sound is still needed.
  await page.getByRole('button', { name: 'Check camera and microphone' }).click()
  await expect(page.getByText('We can hear you.')).toBeVisible()
  await expect(start).toBeDisabled()
  await accessible(page)
  await shot(page, 'device-check')
  await page.getByRole('checkbox', { name: 'I can hear the sound clearly' }).check()
  expect(await segments()).toBe(0)
  await start.click()
  await expect(page.getByText('Recording is on')).toBeVisible()
  expect(await segments()).toBe(1)
})

test('both voices are in the recording', async () => {
  // The microphone hears 440 Hz. The interviewer is a 1000 Hz tone.
  const rate = 48_000
  const wav = Buffer.alloc(44 + rate * 2 * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40)
  for (let i = 0; i < rate * 2; i++) wav.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2)
  const file = test.info().outputPath('microphone.wav')
  writeFileSync(file, wav)
  const source = readFileSync(resolve(import.meta.dirname, '../src/lib/recording/recorder.ts'), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText

  const browser = await chromium.launch({ channel: process.env.CI_CHROMIUM ? undefined : 'chrome', args: [...devices, '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${file}`] })
  try {
    const page = await browser.newPage()
    await page.goto(`${WEB}/candidate/login`)
    await page.addScriptTag({ type: 'module', content: `${code}\nObject.assign(window, { Recorder, recordingType })` })
    await page.waitForFunction(() => 'recordingType' in window)
    const level = await page.evaluate(async () => {
      const { Recorder, recordingType } = window as any // eslint-disable-line @typescript-eslint/no-explicit-any
      // Noise suppression would remove a steady tone.
      const camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      const audio = new AudioContext()
      const tone = new OscillatorNode(audio, { frequency: 1000 })
      const voice = audio.createMediaStreamDestination()
      tone.connect(new GainNode(audio, { gain: 0.25 })).connect(voice)
      tone.start()
      const parts: Blob[] = []
      const recorder = new Recorder({ camera, mimeType: recordingType().mimeType, partSeconds: 1, onPart: (p: Blob) => parts.push(p), onInterrupted: () => undefined })
      recorder.addVoice(voice.stream)
      await new Promise((r) => setTimeout(r, 4000))
      await recorder.stop()
      const sound = await audio.decodeAudioData(await new Blob(parts).arrayBuffer())
      const from = Math.floor(sound.sampleRate * 2)
      const samples = sound.getChannelData(0).slice(from, from + sound.sampleRate)
      const power = (hz: number) => {
        let re = 0, im = 0
        samples.forEach((s, i) => { const a = (2 * Math.PI * hz * i) / sound.sampleRate; re += s * Math.cos(a); im += s * Math.sin(a) })
        return Math.hypot(re, im) / samples.length
      }
      return { parts: parts.length, microphone: power(440), interviewer: power(1000), silence: power(2500) }
    })
    expect(level.parts).toBeGreaterThanOrEqual(4)
    expect(level.microphone).toBeGreaterThan(level.silence * 20)
    expect(level.interviewer).toBeGreaterThan(level.silence * 20)
  } finally { await browser.close() }
})

test('uploads keep their order, try again, and stop at the queue limit', async () => {
  const sent: number[] = []
  let failures = 2, stopped = 0
  const flaky = new PartUploader({ maxQueueBytes: 100, onGiveUp: () => stopped++, send: async (part) => { if (failures-- > 0) throw new Error('offline'); sent.push(part) }, maxDelayMs: 10 })
  for (let i = 0; i < 3; i++) flaky.add(new Blob(['x'.repeat(20)]))
  await flaky.drain(5000)
  expect([sent, stopped]).toEqual([[1, 2, 3], 0])

  let online = false
  sent.length = 0
  const slow = new PartUploader({ maxQueueBytes: 50, onGiveUp: () => stopped++, send: async (part) => { if (!online) throw new Error('offline'); sent.push(part) }, maxDelayMs: 10 })
  for (let i = 0; i < 5; i++) slow.add(new Blob(['x'.repeat(20)]))
  expect(stopped).toBe(1)
  online = true
  await slow.drain(5000)
  // Part 3 went over the limit. It is still sent, later ones are not taken.
  expect([sent, slow.parts]).toEqual([[1, 2, 3], 3])

  const refused = new PartUploader({ maxQueueBytes: 50, onGiveUp: () => stopped++, send: async () => { throw new UploadRefused() } })
  refused.add(new Blob(['x']))
  await refused.drain(5000)
  expect(stopped).toBe(2)
})
