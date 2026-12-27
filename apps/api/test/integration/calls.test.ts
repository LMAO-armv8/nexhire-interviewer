import { CURRENT_CONSENT } from '@app/contracts'
import { EngineClient } from '@app/engine-client'
import { decodeJwt } from 'jose'
import { RoomAgentDispatch, RoomServiceClient } from 'livekit-server-sdk'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addAnswers, change, engine as engineDb, prepared, startEngine } from '../support/engine.js'
import { admin, type Client, env, newCandidate } from '../support/helpers.js'
import { paidOpen, uploaded } from '../support/open-interviews.js'
import { applicationOf, appliedInterview, JOB, newInterview, newOrganization, newRecruiter, otherApi, pdf, setUpStaff, takeAway, through } from '../support/interviews.js'

type Signed = Awaited<ReturnType<typeof newCandidate>>
let asha: Signed, other: Signed, recA: Signed, recB: Signed, boss: Signed, org: string
let engine: Awaited<ReturnType<typeof startEngine>>
const rooms = new RoomServiceClient(env.LIVEKIT_URL!.replace('ws', 'http'), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET)

const consent = (id: string) => asha.client.post(`/interviews/${id}/consent`, { version: CURRENT_CONSENT.version })
const applied = (resume?: Buffer<ArrayBuffer>) => appliedInterview(recA, asha, org, resume)
const agreed = async (resume?: Buffer<ArrayBuffer>) => { const a = await applied(resume); await consent(a.id); return a }
const prepare = (id: string, client: Client = asha.client) => client.post(`/interviews/${id}/prepare`)
const call = (id: string, client: Client = asha.client) => client.post(`/interviews/${id}/call`)
const record = (id: string) => asha.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })
const finish = (id: string, client: Client = asha.client) => client.post(`/interviews/${id}/recording/finish`, { segment: 1, parts: 0 })
const session = async (id: string) => (await admin.query('select * from engine.sessions where id = $1', [id])).rows[0]
const result = (r: { status: number; body: { error?: { code: string } } }) => [r.status, r.body.error?.code]
const roomOf = async (id: string) => (await rooms.listRooms()).filter((r) => r.name.startsWith(`interview-${id}-`)).length
const roomIn = (ticket: { body: { token: string } }) => (decodeJwt(ticket.body.token) as { video: { room: string } }).video.room

beforeAll(async () => {
  boss = await setUpStaff()
  org = await newOrganization(boss, 'Acme')
  ;[recA, recB, asha, other, engine] = await Promise.all([
    newRecruiter(boss, org), newOrganization(boss, 'Globex').then((o) => newRecruiter(boss, o)), newCandidate(), newCandidate(), startEngine(),
  ])
})
afterAll(() => Promise.all([engine.stop(), admin.end(), engineDb.end()]))

describe('Preparing', () => {
  it('sends nothing to the engine before consent', async () => {
    const { id } = await applied()
    expect(result(await prepare(id))).toEqual([409, 'CONSENT_REQUIRED'])
    expect(await session(id)).toBeUndefined()
  })
  it('uses the resume, the job and the account name, and happens once', async () => {
    const { id } = await agreed()
    const both = await Promise.all([prepare(id), prepare(id)])
    expect(both.map((r) => r.body.status).sort()).toEqual(['PREPARING', 'READY'])
    const { context, created_at } = await session(id)
    expect(context.candidate.name).toBe('Asha Rao')
    expect(context.job).toMatchObject({ title: JOB.title })
    expect(context.plan.questions).toHaveLength(JOB.skills.length * JOB.questionsPerSkill)
    expect((await prepare(id)).body).toEqual({ status: 'READY' })
    expect(await session(id)).toMatchObject({ context, created_at })
  })
  it('is only for the candidate of the interview', async () => {
    const { id } = await agreed()
    expect([(await prepare(id, other.client)).status, (await prepare(id, recA.client)).status, (await prepare(id, boss.client)).status]).toEqual([404, 403, 403])
    expect(await session(id)).toBeUndefined()
  })
  it('can be tried again when the resume or the engine was not reachable', async () => {
    const { id, folder } = await agreed()
    const putBack = await takeAway(folder)
    expect((await prepare(id)).body).toEqual({ status: 'FAILED' })
    await otherApi(4110, { ENGINE_URL: 'http://127.0.0.1:9' }, async (base) => {
      expect((await prepare(id, through(asha.client, base))).body).toEqual({ status: 'FAILED' })
    })
    await putBack()
    expect((await prepare(id)).body).toEqual({ status: 'READY' })
    expect((await asha.client.get(`/interviews/${id}`)).body.status).toBe('PENDING')
  })
  it('works from the job alone when the resume has no text, and tells the recruiter', async () => {
    const { id, application } = await agreed(pdf(''))
    expect((await prepare(id)).body).toEqual({ status: 'READY' })
    expect((await recA.client.get(`/applications/${application}`)).body.notes).toContainEqual(expect.stringContaining('The resume could not be read.'))
  })
  it('explains when the engine is not set up', async () => {
    const { id } = await agreed()
    await otherApi(4110, { ENGINE_URL: '', LIVEKIT_URL: '' }, async (base) => {
      const client = through(asha.client, base)
      expect(result(await prepare(id, client))).toEqual([503, 'ENGINE_NOT_CONFIGURED'])
      await prepared(id)
      await record(id)
      expect(result(await call(id, client))).toEqual([503, 'CALLS_NOT_CONFIGURED'])
      expect((await finish(id, client)).status).toBe(204)
    })
  })
  it('fails when our secret is not the engine\'s', async () => {
    await expect(new EngineClient({ url: env.ENGINE_URL!, secret: 'wrong' }).score(crypto.randomUUID())).rejects.toMatchObject({ code: 'FAILED', message: '/api/score answered 401' })
  })
})

const ready = async () => {
  const id = await newInterview(asha.id, org)
  await consent(id)
  await prepared(id)
  return id
}
const recording = async () => { const id = await ready(); await record(id); return id }

describe('Joining', () => {
  it('needs a running recording, prepared questions and an open interview', async () => {
    const id = await ready()
    expect(result(await call(id))).toEqual([409, 'RECORDING_REQUIRED'])
    await record(id)
    await change(id, { context: null })
    expect(result(await call(id))).toEqual([409, 'NOT_PREPARED'])
    await change(id, { context: '{}' })
    expect((await call(id)).status).toBe(200)
    await finish(id)
    expect(result(await call(id))).toEqual([409, 'INTERVIEW_CLOSED'])
  })
  it('is only for the candidate of the interview', async () => {
    const id = await recording()
    expect([(await call(id, other.client)).status, (await call(id, recA.client)).status, (await call(id, boss.client)).status]).toEqual([404, 403, 403])
  })
  it('gives a permission for one call, ten minutes and the microphone', async () => {
    const id = await recording()
    const { url, token, waitSeconds } = (await call(id)).body
    expect([url, waitSeconds]).toEqual([env.LIVEKIT_URL, 3])
    const { sub, video, roomConfig, exp, nbf } = decodeJwt(token) as Record<string, unknown> & { exp: number; nbf: number }
    expect(exp - nbf).toBe(600)
    expect(sub).toBe('candidate')
    expect(video).toEqual({ room: expect.stringMatching(new RegExp(`^interview-${id}-[0-9a-f]{8}$`)), roomJoin: true, canPublish: true, canPublishSources: ['microphone'], canPublishData: false, canSubscribe: true })
    expect(roomConfig).toMatchObject({ departureTimeout: 300, agents: [{ agentName: 'deepinterview-interviewer', metadata: JSON.stringify({ session_id: id }) }] })
  })
  it('replaces a room whose interviewer did not come, but not while one may still come', async () => {
    const id = await recording()
    await rooms.createRoom({ name: `interview-${id}-1` })
    expect(roomIn(await call(id))).toBe(`interview-${id}-1`)
    expect(await roomOf(id)).toBe(1)
    await new Promise((r) => setTimeout(r, 3000))
    // LiveKit Cloud may send nobody into a room with a name that was just used.
    expect(roomIn(await call(id))).not.toBe(`interview-${id}-1`)
    expect(await roomOf(id)).toBe(0)
  })
  it('replaces a room at once when its interviewer has failed, but not when none was free yet', async () => {
    const [failed, waiting] = [await recording(), await recording()]
    const open = (id: string, agentName: string) => rooms.createRoom({ name: `interview-${id}-1`, departureTimeout: 300, agents: [new RoomAgentDispatch({ agentName, metadata: JSON.stringify({ session_id: id }) })] })
    await Promise.all([open(failed, 'deepinterview-interviewer'), open(waiting, 'nobody')])
    // The real interviewer cannot read the questions of this interview. It tries for a minute, then it leaves.
    const people = async () => (await rooms.listParticipants(`interview-${failed}-1`)).length
    await expect.poll(people, { timeout: 90_000, interval: 250 }).toBe(1)
    await expect.poll(people, { timeout: 90_000, interval: 250 }).toBe(0)
    expect(await roomOf(failed)).toBe(1)
    await otherApi(4110, { INTERVIEWER_WAIT_SECONDS: '600' }, async (base) => {
      const client = through(asha.client, base)
      await Promise.all([call(failed, client), call(waiting, client)])
    })
    expect([await roomOf(failed), await roomOf(waiting)]).toEqual([0, 1])
  }, 240_000)
})

describe('Ending', () => {
  it.each([
    ['finishing', async (id: string) => finish(id)],
    ['withdrawing consent', async (id: string) => asha.client.post(`/interviews/${id}/withdrawal`)],
    ['withdrawing the application', async (id: string) => asha.client.post(`/applications/${await applicationOf(id)}/withdrawal`)],
  ])('%s closes the call', async (_, end) => {
    const id = await recording()
    await rooms.createRoom({ name: `interview-${id}-1` })
    expect((await end(id)).status).toBeLessThan(300)
    expect(await roomOf(id)).toBe(0)
  })
  it('works without LiveKit, and only joining has to wait', async () => {
    const [first, second] = [await recording(), await recording()]
    await otherApi(4110, { LIVEKIT_URL: 'ws://127.0.0.1:9' }, async (base) => {
      const client = through(asha.client, base)
      expect(result(await call(first, client))).toEqual([503, 'CALL_UNAVAILABLE'])
      expect((await finish(first, client)).status).toBe(204)
      expect((await client.post(`/interviews/${second}/withdrawal`)).body.status).toBe('WITHDRAWN')
      expect(await session(second)).toBeUndefined()
    })
  })
})

describe('Score now', () => {
  const score = (application: string, client: Client = recA.client) => client.post(`/applications/${application}/score`)
  /** Prepared by the engine, recorded and ended, with this many answers. */
  async function answered(answers: number) {
    const a = await agreed()
    await prepare(a.id)
    await record(a.id)
    await addAnswers(a.id, answers)
    return a
  }

  it('repeats a scoring that failed', async () => {
    const { id, application } = await answered(1)
    expect(result(await score(application))).toEqual([409, 'CANNOT_SCORE'])
    await finish(id)
    await change(id, { status: 'error' })
    expect((await recA.client.get(`/applications/${application}`)).body).toMatchObject({ progress: 'WAITING_FOR_SCORE', canScore: true })
    expect([(await score(application, recB.client)).status, (await score(application, asha.client)).status, (await score(application, boss.client)).status]).toEqual([404, 403, 403])

    await otherApi(4110, { ENGINE_URL: 'http://127.0.0.1:9' }, async (base) => {
      expect(result(await score(application, through(recA.client, base)))).toEqual([503, 'SCORING_FAILED'])
    })
    await engine.breakModel(true)
    try { expect(result(await score(application))).toEqual([503, 'SCORING_FAILED']) } finally { await engine.breakModel(false) }

    const scored = await score(application)
    expect(scored.status).toBe(200)
    expect(scored.body).toMatchObject({ progress: 'NOT_FINISHED', canScore: false, result: { finished: false } })
    expect(scored.body.result.questions.filter((q: { answered: boolean }) => q.answered)).toHaveLength(1)
    expect(result(await score(application))).toEqual([409, 'CANNOT_SCORE'])
  })
  it('says when there are no answers, without a score', async () => {
    const { id, application } = await answered(0)
    await finish(id)
    await change(id, { status: 'error' })
    expect((await score(application)).body).toMatchObject({ progress: 'NO_ANSWERS', canScore: false, result: null })
  })
})

describe('Without a job', () => {
  const session = async (resume: string) => {
    const who = await newCandidate()
    const { id } = await paidOpen(who.client, pdf(resume))
    return { who, id, view: async () => (await who.client.get(`/interviews/${id}`)).body }
  }

  it('asks about three skills of the resume, and invents no job', async () => {
    const { who, id, view } = await session('Skills: SQL, Python, Kafka, Go')
    expect((await prepare(id, who.client)).body).toEqual({ status: 'READY' })
    const { rows: [{ context }] } = await admin.query('select context from engine.sessions where id = $1', [id])
    expect(context.job).toMatchObject({ title: '', company_name: '' })
    expect(context.plan.questions).toHaveLength(6)
    expect((await view()).open).toMatchObject({ skills: ['SQL', 'Python', 'Kafka'], scoring: 'WAITING' })
  })
  it('asks for another resume when there are no skills in it, without a second payment', async () => {
    const { who, id, view } = await session('I like long walks and good food')
    expect((await prepare(id, who.client)).body).toEqual({ status: 'RESUME_REFUSED' })
    expect((await prepare(id, who.client)).body).toEqual({ status: 'RESUME_REFUSED' })
    expect((await who.client.post(`/open-interviews/${id}/resume`, await uploaded(who.client, pdf('')))).status).toBe(200)
    expect((await prepare(id, who.client)).body).toEqual({ status: 'RESUME_REFUSED' })
    expect((await who.client.post(`/open-interviews/${id}/resume`, await uploaded(who.client, pdf('Asha Rao, engineer. Skills: SQL, Python')))).status).toBe(200)
    expect((await prepare(id, who.client)).body).toEqual({ status: 'READY' })
    expect(await view()).toMatchObject({ payment: { paid: true } })
    expect((await view()).open).toMatchObject({ skills: ['SQL', 'Python'] })
    expect(result(await who.client.post(`/open-interviews/${id}/resume`, await uploaded(who.client)))).toEqual([409, 'RESUME_IN_USE'])
  })
  it('a failure of ours is not blamed on the resume', async () => {
    const { who, id } = await session('Asha Rao, engineer. Skills: SQL, Python')
    await engine.breakModel(true)
    try { expect((await prepare(id, who.client)).body).toEqual({ status: 'FAILED' }) } finally { await engine.breakModel(false) }
    expect((await prepare(id, who.client)).body).toEqual({ status: 'READY' })
  })
  it('lets the candidate repeat a scoring that failed, and shows the result to recruiters only then', async () => {
    const { who, id, view } = await session('Asha Rao, engineer. Skills: SQL, Python')
    await prepare(id, who.client)
    await who.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })
    await addAnswers(id, 1)
    const scoring = () => who.client.post(`/open-interviews/${id}/score`)
    expect(result(await scoring())).toEqual([409, 'CANNOT_SCORE'])
    await finish(id, who.client)
    await change(id, { status: 'error' })
    expect((await view()).open.scoring).toBe('FAILED')
    expect((await recB.client.get(`/talent/${id}`)).status).toBe(404)
    await engine.breakModel(true)
    try { expect(result(await scoring())).toEqual([503, 'SCORING_FAILED']) } finally { await engine.breakModel(false) }
    const { status, body } = await scoring()
    expect([status, body.open.scoring]).toEqual([200, 'SCORED'])
    expect(JSON.stringify(body)).not.toContain('"score"')
    expect((await recB.client.get(`/talent/${id}`)).body.result.questions.filter((q: { answered: boolean }) => q.answered)).toHaveLength(1)
    expect((await recB.client.post(`/interviews/${id}/recording/open`)).status).toBe(200)
  })
})
