import { CURRENT_CONSENT } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assessment } from '../support/assessment.js'
import { change, engine, engineTests, prepared, scored } from '../support/engine.js'
import { admin, env, newCandidate } from '../support/helpers.js'
import { applicationOf, newInterview, newOrganization, newRecruiter, setUpStaff } from '../support/interviews.js'

type Signed = Awaited<ReturnType<typeof newCandidate>>
let asha: Signed, recA: Signed, org: string

const consented = async () => {
  const id = await newInterview(asha.id, org)
  await asha.client.post(`/interviews/${id}/consent`, { version: CURRENT_CONSENT.version })
  return id
}
const started = async () => {
  const id = await consented()
  await prepared(id)
  await asha.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })
  return id
}
const upload = async (id: string, part: number) => {
  const r = await asha.client.post(`/interviews/${id}/recording/segments/1/parts/${part}`)
  if (r.status === 200) await fetch(r.body.url, { method: 'PUT', headers: r.body.headers, body: `${part};` })
  return r
}
const finish = (id: string, parts: number) => asha.client.post(`/interviews/${id}/recording/finish`, { segment: 1, parts })
const statusOf = async (id: string) => (await asha.client.get(`/interviews/${id}`)).body.status
const application = async (id: string) => (await recA.client.get(`/applications/${await applicationOf(id)}`)).body
const count = async (table: string, id: string, col = 'id') => (await admin.query(`select 1 from ${table} where ${col} = $1`, [id])).rowCount

beforeAll(async () => {
  const boss = await setUpStaff()
  org = await newOrganization(boss, 'Acme')
  ;[recA, asha] = await Promise.all([newRecruiter(boss, org), newCandidate()])
})
afterAll(() => Promise.all([admin.end(), engine.end()]))

describe('The login of the engine', () => {
  it('reads and changes its sessions and nothing else', async () => {
    const id = await started()
    expect((await engine.query('select status from engine.sessions where id = $1', [id])).rows).toEqual([{ status: 'ready' }])
    const { rows } = await admin.query(`select table_schema || '.' || table_name as t from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'auth', 'app_private')`)
    expect(rows.length).toBeGreaterThan(10)
    for (const { t } of rows) await expect(engine.query(`select 1 from ${t} limit 1`)).rejects.toThrow('permission denied')
    await expect(engine.query('delete from engine.sessions')).rejects.toThrow('permission denied')
    await expect(engine.query('select app_private.save_interview_result($1, $2)', [id, '{}'])).rejects.toThrow('permission denied')
  })
  it('is the only one that reaches them', async () => {
    for (const role of ['anon', 'authenticated', 'app_api']) {
      const c = await admin.connect()
      try {
        await c.query('begin')
        const { rows } = await c.query(`select has_schema_privilege($1, 'engine', 'usage') as s, has_table_privilege($1, 'engine.sessions', 'select, insert, update, delete') as t`, [role])
        expect([role, rows[0]]).toEqual([role, { s: false, t: false }])
      } finally {
        await c.query('rollback')
        c.release()
      }
    }
  })
  it('is enough for the storage code of the engine', async () => {
    const interviews = await Promise.all([consented(), consented()])
    const output = await engineTests(['tests/test_hosted.py', '-k', 'postgres'], {
      ENGINE_TEST_DATABASE_URL: env.TEST_ENGINE_DATABASE_URL!, ENGINE_TEST_SESSION_IDS: interviews.join(','),
    })
    expect(output).toMatch(/3 passed/)
  })
  it('cannot store anything without consent or after a withdrawal', async () => {
    await expect(prepared(await newInterview(asha.id, org))).rejects.toThrow('INTERVIEW_CLOSED')
    const id = await consented()
    await asha.client.post(`/interviews/${id}/withdrawal`)
    await expect(prepared(id)).rejects.toThrow('INTERVIEW_CLOSED')
  })
})

describe('A score', () => {
  it('completes the interview, and the last parts still arrive', async () => {
    const id = await started()
    await upload(id, 1)
    await scored(id, assessment)
    expect(await statusOf(id)).toBe('COMPLETED')
    expect(await application(id)).toMatchObject({ progress: 'SCORED', result: { score: assessment.score }, canScore: false })
    // A recruiter who opens the recording now must not cut it off.
    expect((await recA.client.post(`/interviews/${id}/recording/open`)).body).toMatchObject([{ state: 'PROCESSING' }])
    expect((await upload(id, 2)).status).toBe(200)
    expect((await asha.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })).status).toBe(409)
    expect((await finish(id, 2)).status).toBe(204)
    expect((await recA.client.post(`/interviews/${id}/recording/open`)).body).toMatchObject([{ state: 'READY', complete: true }])
    expect((await upload(id, 3)).status).toBe(409)
  })
  it('takes missing video for two days', async () => {
    const id = await started()
    await scored(id, assessment)
    expect((await upload(id, 1)).status).toBe(200)
    await admin.query(`update public.interviews set completed_at = completed_at - interval '2 days' where id = $1`, [id])
    expect((await upload(id, 1)).status).toBe(409)
  })
  it('stays when the interview is scored again', async () => {
    const id = await started()
    await finish(id, 0)
    await scored(id, assessment)
    await change(id, { status: 'error' })
    await scored(id, { ...assessment, score: 1 })
    expect((await application(id)).result.score).toBe(assessment.score)
  })
  it('that failed completes the interview without a result', async () => {
    const id = await started()
    await change(id, { status: 'error' })
    expect(await statusOf(id)).toBe('COMPLETED')
    expect(await application(id)).toMatchObject({ progress: 'WAITING_FOR_SCORE', result: null, canScore: true })
  })
  it('is not waited for when nothing was answered', async () => {
    const id = await started()
    await change(id, { status: 'no_answers' })
    // The candidate can still come back.
    expect(await statusOf(id)).toBe('IN_PROGRESS')
    await finish(id, 0)
    expect(await application(id)).toMatchObject({ progress: 'NO_ANSWERS', result: null, canScore: false })
  })
  it('a failed preparation does not complete the interview', async () => {
    const id = await consented()
    await engine.query('insert into engine.sessions (id) values ($1)', [id])
    await asha.client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })
    await change(id, { status: 'error' })
    expect(await statusOf(id)).toBe('IN_PROGRESS')
  })
})

describe('Deleting', () => {
  it.each(['consent', 'application'])('withdrawing the %s removes answers and score for good', async (what) => {
    const id = await started()
    await scored(id, assessment)
    const r = await asha.client.post(what === 'consent' ? `/interviews/${id}/withdrawal` : `/applications/${await applicationOf(id)}/withdrawal`)
    expect(r.status).toBe(200)
    expect([await count('engine.sessions', id), await count('public.interview_results', id, 'interview_id')]).toEqual([0, 0])
    // What the engine still sends changes nothing.
    await scored(id, assessment)
    expect([await count('engine.sessions', id), await count('public.interview_results', id, 'interview_id')]).toEqual([0, 0])
  })
  it('a deleted job takes them with it', async () => {
    const id = await started()
    await scored(id, assessment)
    const job = (await application(id)).job.id
    await recA.client.patch(`/jobs/${job}/status`, { status: 'CLOSED' })
    expect((await recA.client.post(`/jobs/${job}/deletion`)).status).toBeLessThan(300)
    expect(await count('engine.sessions', id)).toBe(0)
  })
})
