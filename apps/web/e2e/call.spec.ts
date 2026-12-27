import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CallTicket, RecordingSegment } from '@app/contracts'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { RoomServiceClient } from 'livekit-server-sdk'
import { addAnswers, answerCount, change, engine as engineDb, startEngine } from '../../api/test/support/engine.js'
import { admin, env, newCandidate } from '../../api/test/support/helpers.js'
import { appliedInterview, newOrganization, newRecruiter, pdf, setUpStaff, takeAway } from '../../api/test/support/interviews.js'
import { CURRENT_CONSENT } from '@app/contracts'
import { accessible, finish, introduce, pageFor, passCheck, shot, speak, startCall, steadyCamera } from './support.js'

// Real calls on LiveKit with the engine's real worker. Only the language model, speech to text and voice are stand-ins.
let candidate: Awaited<ReturnType<typeof newCandidate>>
let recruiter: typeof candidate
let organization: string
let engine: Awaited<ReturnType<typeof startEngine>>
const rooms = new RoomServiceClient(env.LIVEKIT_URL!.replace('ws', 'http'), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET)

test.beforeAll(async () => {
  const boss = await setUpStaff()
  organization = await newOrganization(boss, 'Acme')
  ;[candidate, recruiter, engine] = await Promise.all([newCandidate(), newRecruiter(boss, organization), startEngine()])
})
test.afterAll(() => engine.stop())

async function agreed(resume?: Buffer<ArrayBuffer>) {
  const interview = await appliedInterview(recruiter, candidate, organization, resume)
  await candidate.client.post(`/interviews/${interview.id}/consent`, { version: CURRENT_CONSENT.version })
  return interview
}
const open = (browser: Browser, id: string) => pageFor(browser, candidate.client, `/candidate/interviews/${id}`, steadyCamera)
// The interviewer is a program that starts only now. On a slow computer that has taken 40 seconds.
const here = (page: Page) => expect(page.getByText('Your interviewer is here.')).toBeVisible({ timeout: 90_000 })
async function talk(page: Page, button?: string) {
  await startCall(page, button)
  await here(page)
}
async function answer(page: Page, id: string, count: number) {
  // The interviewer speaks first.
  await page.waitForTimeout(4000)
  await speak(page)
  await expect.poll(() => answerCount(id), { timeout: 20_000 }).toBe(count)
}

/** The loudest moment of each voice in a recording: the interviewer is a tone of 440 Hz, the microphone hums at 800 Hz. */
const voices = (page: Page, url: string) => page.evaluate(async (address) => {
  const sound = await new AudioContext().decodeAudioData(await (await fetch(address)).arrayBuffer())
  const all = sound.getChannelData(0)
  const size = Math.floor(sound.sampleRate / 4)
  const loudest = (hz: number) => {
    let top = 0
    for (let from = 0; from + size <= all.length; from += size) {
      let re = 0, im = 0
      for (let i = 0; i < size; i++) { const a = (2 * Math.PI * hz * i) / sound.sampleRate; re += all[from + i]! * Math.cos(a); im += all[from + i]! * Math.sin(a) }
      top = Math.max(top, Math.hypot(re, im) / size)
    }
    return top
  }
  return { interviewer: loudest(440), microphone: loudest(800) }
}, url)

test('every segment has both voices, also after a reload and with another camera', async ({ browser }) => {
  test.setTimeout(240_000)
  const { id } = await agreed()
  const page = await open(browser, id)
  await talk(page)
  await accessible(page)
  await shot(page, 'call')
  // A reload loses at most the part of 5 seconds that is not finished yet, so the greeting must be in an earlier one.
  await page.waitForTimeout(16_000)
  await page.reload()
  await passCheck(page, 'Continue the interview')
  await here(page)
  await page.waitForTimeout(8000)
  await page.evaluate(() => {
    const [track] = (window as never as { camera: MediaStream }).camera.getVideoTracks()
    track!.stop()
    track!.dispatchEvent(new Event('ended'))
  })
  await expect.poll(async () => (await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount).toBe(3)
  // The interviewer hears the new microphone, and the next question is in the new segment.
  await introduce(page)
  await answer(page, id, 1)
  // What the candidate said can be read, and the next question replaces both.
  await expect(page.getByText(/question 1, intermediate\?/)).toBeVisible()
  await accessible(page)
  await shot(page, 'call-captions')
  await page.setViewportSize({ width: 375, height: 700 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await shot(page, 'mobile-call')
  await page.waitForTimeout(4000)
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible()

  const segments: RecordingSegment[] = (await recruiter.client.post(`/interviews/${id}/recording/open`)).body
  expect(segments.map((s) => s.state)).toEqual(['READY', 'READY', 'READY'])
  const viewer = await pageFor(browser, recruiter.client, '/admin/dashboard')
  for (const { segment, url } of segments) {
    const heard = await voices(viewer, url!)
    expect(heard.interviewer, `interviewer in segment ${segment}`).toBeGreaterThan(0.02)
    expect(heard.microphone, `candidate in segment ${segment}`).toBeGreaterThan(0.005)
  }
})

test('getting ready: waits for an earlier request, and a failure can be tried again', async ({ browser }) => {
  const { id, folder } = await agreed()
  const putBack = await takeAway(folder)
  // Another request is still at work.
  await engineDb.query('insert into engine.sessions (id) values ($1)', [id])
  const page = await open(browser, id)
  await expect(page.getByText('We are reading your resume')).toBeVisible()
  await accessible(page)
  await shot(page, 'getting-ready')
  await page.reload()
  await expect(page.getByText('We are reading your resume')).toBeVisible()
  await change(id, { status: 'error' })
  await expect(page.getByRole('heading', { name: 'Your interview is not ready' })).toBeVisible()
  await accessible(page)
  await putBack()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('link', { name: 'Open the interview room' })).toBeVisible({ timeout: 40_000 })
})

test('the call server takes the microphone only, and a refused call can be tried later', async ({ browser }) => {
  test.setTimeout(150_000)
  const { id } = await agreed()
  const page = await open(browser, id)
  await page.route('**/call', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json(), token: 'not-valid' } })
  })
  await startCall(page)
  await expect(page.getByText('We cannot start a call right now. Please come back later.')).toBeVisible()
  await accessible(page)
  await page.unroute('**/call')

  const ticket: CallTicket = (await candidate.client.post(`/interviews/${id}/call`)).body
  await page.evaluate(readFileSync(resolve(import.meta.dirname, '../../../node_modules/livekit-client/dist/livekit-client.umd.js'), 'utf8'))
  const answers = await page.evaluate(async ({ url, token }) => {
    const { Room, Track } = (window as any).LivekitClient // eslint-disable-line @typescript-eslint/no-explicit-any
    const room = new Room()
    await room.connect(url, token)
    const { camera } = window as never as { camera: MediaStream }
    const send = (track: MediaStreamTrack, source: string) => room.localParticipant.publishTrack(track, { source }).then(() => 'sent', (e: Error) => e.name)
    const result = [
      await send(camera.getVideoTracks()[0]!.clone(), Track.Source.Camera), await send(camera.getAudioTracks()[0]!.clone(), Track.Source.Microphone),
      room.localParticipant.permissions.canPublishData,
    ]
    await room.disconnect()
    return result
  }, ticket)
  expect(answers).toEqual(['PublishTrackError', 'sent', false])

  await page.getByRole('button', { name: 'Connect again' }).click()
  await here(page)
})

test('a lost connection, a second tab and an interviewer that fails can all be continued', async ({ browser }) => {
  test.setTimeout(330_000)
  const { id } = await agreed()
  const page = await open(browser, id)
  await talk(page)
  await introduce(page)
  await page.waitForTimeout(4000)
  await speak(page)
  // The question stays while the candidate's own words appear.
  await expect(page.getByText(/First I look at the query plan\.$/)).toBeVisible()
  await expect.poll(() => answerCount(id), { timeout: 20_000 }).toBe(1)
  const room = (await rooms.listRooms()).find((r) => r.name.startsWith(`interview-${id}-`))
  await rooms.removeParticipant(room!.name, 'candidate')
  await expect(page.getByText('The connection was lost.')).toBeVisible()
  await accessible(page)
  await shot(page, 'connection-lost')
  await page.getByRole('button', { name: 'Connect again' }).click()
  await here(page)

  const second = await open(browser, id)
  await talk(second, 'Continue the interview')
  await expect(page.getByText('You opened this interview in another tab')).toBeVisible()
  await page.close()

  // The first call is older than the time an interviewer has to join, so its room is replaced.
  await second.waitForTimeout(4000)
  await engine.breakModel(true)
  await speak(second)
  // Another interviewer comes without a click.
  await expect(second.getByText('Your interviewer had a technical problem and is coming back.')).toBeVisible({ timeout: 60_000 })
  await accessible(second)
  await shot(second, 'call-returning')
  await engine.breakModel(false)
  await here(second)
  await expect(second.getByText(/^Welcome back/)).toBeVisible({ timeout: 30_000 })
  expect(await answerCount(id)).toBe(1)
  await answer(second, id, 2)
})

test('an interviewer that does not come can be called again', async ({ browser }) => {
  test.setTimeout(200_000)
  const { id } = await agreed()
  const page = await open(browser, id)
  await page.getByRole('link', { name: 'Open the interview room' }).click({ timeout: 40_000 })
  await expect(page.getByRole('button', { name: 'Check camera and microphone' })).toBeVisible({ timeout: 40_000 })
  await engine.stop()
  await passCheck(page)
  await expect(page.getByText('Your interviewer is coming.')).toBeVisible()
  await accessible(page)
  await expect(page.getByText('Your interviewer did not come.')).toBeVisible({ timeout: 25_000 })
  engine = await startEngine()
  await page.getByRole('button', { name: 'Connect again' }).click()
  await here(page)
})

test('recruiters can repeat a failed scoring, and see why there is no score', async ({ browser }) => {
  const ended = async (answers: number, resume?: Buffer<ArrayBuffer>) => {
    const interview = await agreed(resume)
    await candidate.client.post(`/interviews/${interview.id}/prepare`)
    await candidate.client.post(`/interviews/${interview.id}/recording/segments`, { contentType: 'video/webm' })
    await addAnswers(interview.id, answers)
    await candidate.client.post(`/interviews/${interview.id}/recording/finish`, { segment: 1, parts: 0 })
    await change(interview.id, { status: answers ? 'error' : 'no_answers' })
    return pageFor(browser, recruiter.client, `/admin/applications/${interview.application}`)
  }
  const page = await ended(1, pdf(''))
  await expect(page.getByText('The resume could not be read.')).toBeVisible()
  await accessible(page)
  await shot(page, 'score-now')
  await engine.breakModel(true)
  await page.getByRole('button', { name: 'Score now' }).click()
  await expect(page.getByText('Scoring did not work. The answers are saved.')).toBeVisible()
  await engine.breakModel(false)
  await page.getByRole('button', { name: 'Score now' }).click()
  await expect(page.getByRole('heading', { name: 'Partial score' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Score now' })).toHaveCount(0)

  const empty = await ended(0)
  await expect(empty.getByText('The candidate has not answered any question')).toBeVisible()
  await expect(empty.getByText('Interview: completed. Evaluation: no answers.')).toBeVisible()
  await expect(empty.getByText('of 100')).toHaveCount(0)
  await accessible(empty)
})
