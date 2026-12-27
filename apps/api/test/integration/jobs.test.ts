import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { type Assessment, type Applicant, CURRENT_CONSENT } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { GcsResumeStorage } from '../../src/applications/infrastructure/gcs-resume.storage.js'
import { assessment, unfinished } from '../support/assessment.js'
import { admin, Client, env, mailsTo, newCandidate, refuseMail } from '../support/helpers.js'
import { addApplicants, applyWith, JOB, newOrganization, newRecruiter, otherApi, pdf, scoreInterview, setUpStaff, stored, through } from '../support/interviews.js'
import { deliver, pay, refundAtRazorpay } from '../support/open-interviews.js'

type Signed = Awaited<ReturnType<typeof newCandidate>>
let asha: Signed, bela: Signed, recA: Signed, recA2: Signed, recB: Signed, boss: Signed
let orgA: string, orgB: string

const newJob = async (change = {}, by = recA, organizationId = orgA): Promise<string> => {
  const r = await by.client.post('/jobs', { organizationId, ...JOB, ...change })
  expect([r.status, r.body.status]).toEqual([201, 'OPEN'])
  return r.body.id
}
const applyFor = async (jobId: string, who = asha): Promise<{ id: string; interviewId: string }> => {
  const r = await applyWith(who.client, jobId, pdf())
  expect(r.status).toBe(201)
  return r.body
}
const apply = async (jobId: string, who = asha) => (await applyFor(jobId, who)).id
const rowsOf = async (job: string) => (await admin.query('select a.id, i.id as interview from public.applications a left join public.interviews i on i.application_id = a.id where a.job_id = $1', [job])).rows
const own = async (who: Signed, id: string) => (await who.client.get('/candidate/applications')).body.find((a: { id: string }) => a.id === id)
const code = (r: { status: number; body: { error: { code: string } } }) => [r.status, r.body.error.code]
const audit = async (action: string, key: string, id: string) => (await admin.query('select actor_user_id, metadata from public.audit_logs where action = $1 and metadata ->> $2 = $3', [action, key, id])).rows
const publicJob = (id: string) => new Client().get(`/public/jobs/${id}`)

beforeAll(async () => {
  boss = await setUpStaff()
  orgA = await newOrganization(boss, 'Acme')
  orgB = await newOrganization(boss, 'Globex')
  ;[recA, recA2, recB, asha, bela] = await Promise.all([newRecruiter(boss, orgA), newRecruiter(boss, orgA), newRecruiter(boss, orgB), newCandidate(), newCandidate()])
})
afterAll(() => admin.end())

describe('Jobs', () => {
  it('are created for the recruiter\'s own organization only', async () => {
    const id = await newJob()
    expect((await recA2.client.get(`/jobs/${id}`)).body).toMatchObject({ ...JOB, organizationId: orgA, status: 'OPEN', locked: false, applicants: 0, toReview: 0 })
    expect(code(await recA.client.post('/jobs', { organizationId: orgB, ...JOB }))).toEqual([404, 'ORGANIZATION_NOT_FOUND'])
    const bad = await recA.client.post('/jobs', { organizationId: orgA, ...JOB, skills: ['SQL', 'sql'] })
    expect([bad.status, bad.body.error.fields]).toEqual([400, { skills: 'A skill is listed twice.' }])
  })
  it('of another organization look as if they do not exist', async () => {
    const id = await newJob()
    const missing = await recB.client.get(`/jobs/${randomUUID()}`)
    expect(missing.status).toBe(404)
    for (const r of [
      await recB.client.get(`/jobs/${id}`), await recB.client.patch(`/jobs/${id}`, JOB), await recB.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' }),
      await recB.client.post(`/jobs/${id}/deletion`), await recB.client.get(`/jobs/${id}/applicants`), await recA.client.get('/jobs/nonsense'),
    ]) expect([r.status, r.body]).toEqual([404, missing.body])
    expect((await recB.client.get('/jobs')).body.map((j: { id: string }) => j.id)).not.toContain(id)
    for (const c of [asha.client, boss.client]) for (const path of ['/jobs', `/jobs/${id}`, `/jobs/${id}/applicants`]) expect((await c.get(path)).status).toBe(403)
    expect((await new Client().get('/jobs')).status).toBe(401)
  })
  it('show the public only title, text and organization, and only while open', async () => {
    const id = await newJob()
    const seen = await publicJob(id)
    expect(seen.body).toEqual({ id, title: JOB.title, description: JOB.description, organizationName: expect.stringContaining('Acme') })
    await recA.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' })
    const closed = await publicJob(id)
    expect(code(closed)).toEqual([404, 'JOB_NOT_OPEN'])
    for (const other of [randomUUID(), 'nonsense']) expect((await publicJob(other)).body).toEqual(closed.body)
    expect((await new Client().get('/public/jobs')).status).toBe(404)
    await recA.client.patch(`/jobs/${id}/status`, { status: 'OPEN' })
    expect((await publicJob(id)).status).toBe(200)
  })
  it('of a suspended organization are closed to everyone', async () => {
    const org = await newOrganization(boss, 'Paused')
    const rec = await newRecruiter(boss, org)
    const id = await newJob({}, rec, org)
    await admin.query(`update public.organizations set status = 'SUSPENDED' where id = $1`, [org])
    expect((await rec.client.get('/jobs')).body).toEqual([])
    expect((await rec.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' })).status).toBe(404)
    expect((await publicJob(id)).status).toBe(404)
    expect(code(await applyWith(asha.client, id, pdf()))).toEqual([409, 'JOB_NOT_OPEN'])
  })
  it('keep the test the same after the first application', async () => {
    const id = await newJob()
    const skills = ['Go', 'SQL']
    expect((await recA.client.patch(`/jobs/${id}`, { ...JOB, skills })).body.skills).toEqual(skills)
    await apply(id)
    for (const change of [{ skills: ['Go', 'Rust'] }, { skills, questionsPerSkill: 3 }, { skills, description: 'Other work.' }]) {
      expect(code(await recA.client.patch(`/jobs/${id}`, { ...JOB, ...change }))).toEqual([409, 'JOB_LOCKED'])
    }
    expect((await recA.client.patch(`/jobs/${id}`, { ...JOB, skills, title: 'Senior engineer' })).body).toMatchObject({ title: 'Senior engineer', skills, locked: true })
  })
  it('closing stops applications, not interviews', async () => {
    const id = await newJob()
    const application = await apply(id)
    await recA.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' })
    expect(code(await applyWith(bela.client, id, pdf()))).toEqual([409, 'JOB_NOT_OPEN'])
    expect(await stored(`resumes/${id}/`)).toEqual([`resumes/${id}/${application}`])
    const { interview } = await own(asha, application)
    expect((await asha.client.get(`/interviews/${interview.id}`)).body.status).toBe('PENDING')
  })
  it('deleting one removes its data and files', async () => {
    const id = await newJob()
    const application = await apply(id)
    const { interview } = await own(asha, application)
    await new GcsResumeStorage({ bucket: env.STORAGE_BUCKET!, endpoint: env.STORAGE_ENDPOINT! }).uploadLink(`recordings/${interview.id}/1/0001`, 'video/webm')
      .then(({ url, headers }) => fetch(url, { method: 'PUT', headers, body: 'x' }))
    expect(code(await recA.client.post(`/jobs/${id}/deletion`))).toEqual([409, 'JOB_OPEN'])
    expect(await stored(`resumes/${id}/`)).toHaveLength(1)
    await recA.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' })
    expect((await recA.client.post(`/jobs/${id}/deletion`)).status).toBe(204)
    expect([await stored(`resumes/${id}/`), await stored(`recordings/${interview.id}/`)]).toEqual([[], []])
    expect((await admin.query('select 1 from public.applications where job_id = $1', [id])).rowCount).toBe(0)
    expect(await own(asha, application)).toBeUndefined()
    expect((await asha.client.get(`/interviews/${interview.id}`)).status).toBe(404)
    expect(await audit('job.deleted', 'jobId', id)).toMatchObject([{ actor_user_id: recA.id }])
  })
  it('deletion hides the job at once when storage is down, and ends with the next list', async () => {
    const id = await newJob()
    const application = await apply(id)
    await recA.client.patch(`/jobs/${id}/status`, { status: 'CLOSED' })
    await otherApi(4103, { STORAGE_ENDPOINT: 'http://127.0.0.1:9' }, async (base) => {
      expect((await through(recA.client, base).post(`/jobs/${id}/deletion`)).status).toBe(204)
    })
    expect(await stored(`resumes/${id}/`)).toHaveLength(1)
    expect((await recA.client.get(`/jobs/${id}`)).status).toBe(404)
    expect((await recA.client.get(`/applications/${application}`)).status).toBe(404)
    expect(await own(asha, application)).toBeUndefined()
    // Another organization does not finish it, the own one does.
    await recB.client.get('/jobs')
    expect(await stored(`resumes/${id}/`)).toHaveLength(1)
    await recA2.client.get('/jobs')
    expect(await stored(`resumes/${id}/`)).toEqual([])
    expect((await admin.query('select 1 from public.jobs where id = $1', [id])).rowCount).toBe(0)
  })
})

describe('Applying', () => {
  // The smallest archive that lists a Word document.
  const docx = Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(70_000, 1), Buffer.from('word/document.xml')])

  it.each([['a PDF', pdf(), 'My "CV".pdf', 'application/pdf', 'My CV.pdf'], ['a Word file', docx, 'Asha\u0b85.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Asha\u0b85.docx']])('works with %s', async (_, file, name, type, saved) => {
    const job = await newJob()
    const r = await applyWith(asha.client, job, file, name)
    expect(r.status).toBe(201)
    expect(await own(asha, r.body.id)).toMatchObject({ jobId: job, jobTitle: JOB.title, status: 'NEW', withdrawn: false, interview: { id: r.body.interviewId, status: 'PENDING', payment: { paid: false, refunded: false } } })
    const details = (await recA.client.get(`/applications/${r.body.id}`)).body
    expect(details).toMatchObject({ job: { id: job }, resumeName: saved, status: 'NEW', statusChange: null, progress: 'NOT_PAID', interviewId: r.body.interviewId, result: null, candidate: { fullName: 'Asha Rao', email: asha.email, phone: null } })
    const { url } = (await recA.client.post(`/applications/${r.body.id}/resume/open`)).body
    const got = await fetch(url)
    expect(got.headers.get('content-type')).toBe(type)
    expect(got.headers.get('content-disposition')).toContain('attachment')
    expect(Buffer.from(await got.arrayBuffer()).equals(file)).toBe(true)
    expect(new URL(url).searchParams.get('X-Goog-Expires')).toBe('300')
    expect(await audit('application.resume_opened', 'applicationId', r.body.id)).toMatchObject([{ actor_user_id: recA.id }])
    expect(await stored(`resume-uploads/${asha.id}/`)).toEqual([])
  })
  it.each([['a renamed file', Buffer.from('MZ not a resume')], ['a spreadsheet', Buffer.from('PK\x03\x04 xl/workbook.xml')], ['an empty file', Buffer.alloc(0)], ['a file over 5 MB', Buffer.concat([pdf(), Buffer.alloc(5 * 1024 * 1024)])]])('refuses %s', async (_, file) => {
    const job = await newJob()
    expect(code(await applyWith(asha.client, job, file))).toEqual([400, 'RESUME_NOT_ACCEPTED'])
    expect([await stored(`resumes/${job}/`), await stored(`resume-uploads/${asha.id}/`)]).toEqual([[], []])
    expect((await recA.client.get(`/jobs/${job}/applicants`)).body.total).toBe(0)
    expect(await rowsOf(job)).toEqual([])
  })
  it('works once per job and leaves the first resume alone', async () => {
    const job = await newJob()
    const { id, interviewId } = await applyFor(job)
    expect(code(await applyWith(asha.client, job, pdf('Second')))).toEqual([409, 'ALREADY_APPLIED'])
    expect(await stored(`resumes/${job}/`)).toEqual([`resumes/${job}/${id}`])
    expect(await rowsOf(job)).toEqual([{ id, interview: interviewId }])
  })
  it('a used upload link cannot change the resume, and an upload belongs to one candidate', async () => {
    const job = await newJob()
    const { uploadId, upload } = (await asha.client.post('/candidate/resume-uploads', { kind: 'pdf' })).body
    const put = (text: string) => fetch(upload.url, { method: 'PUT', headers: upload.headers, body: new Uint8Array(pdf(text)) })
    const body = { uploadId, fileName: 'cv.pdf' }
    expect(code(await asha.client.post(`/jobs/${job}/applications`, body))).toEqual([409, 'RESUME_MISSING'])
    await put('First')
    expect(code(await bela.client.post(`/jobs/${job}/applications`, body))).toEqual([409, 'RESUME_MISSING'])
    const { id } = (await asha.client.post(`/jobs/${job}/applications`, body)).body
    await put('Later')
    const { url } = (await recA.client.post(`/applications/${id}/resume/open`)).body
    expect(await (await fetch(url)).text()).toContain('First')
  })
  it('signs upload links with the size limit, and refuses other kinds and users', async () => {
    const r = await asha.client.post('/candidate/resume-uploads', { kind: 'pdf' })
    expect(r.body.upload.headers).toEqual({ 'content-type': 'application/pdf', 'x-goog-content-length-range': '0,5242880' })
    expect((await asha.client.post('/candidate/resume-uploads', { kind: 'exe' })).status).toBe(400)
    expect((await recA.client.post('/candidate/resume-uploads', { kind: 'pdf' })).status).toBe(403)
  })
})

describe('Applicants', () => {
  it('are closed to everyone outside the organization', async () => {
    const id = await apply(await newJob())
    const missing = await recB.client.get(`/applications/${randomUUID()}`)
    for (const r of [
      await recB.client.get(`/applications/${id}`), await recB.client.post(`/applications/${id}/resume/open`),
      await recB.client.patch(`/applications/${id}/status`, { status: 'HIRED' }), await bela.client.post(`/applications/${id}/withdrawal`), await recA.client.get('/applications/nonsense'),
    ]) expect([r.status, r.body]).toEqual([404, missing.body])
    for (const c of [asha.client, boss.client]) {
      expect((await c.get(`/applications/${id}`)).status).toBe(403)
      expect((await c.post(`/applications/${id}/resume/open`)).status).toBe(403)
    }
    expect(await audit('application.resume_opened', 'applicationId', id)).toEqual([])
    const off = await newRecruiter(boss, orgA)
    expect((await off.client.get(`/applications/${id}`)).status).toBe(200)
    await boss.client.patch(`/platform/users/${off.id}/status`, { status: 'DISABLED' })
    expect((await off.client.get(`/applications/${id}`)).status).toBe(403)
  })
  it('get no resume link when the opening cannot be logged', async () => {
    const id = await apply(await newJob())
    await admin.query(`alter table public.audit_logs add constraint block_test check (action <> 'application.resume_opened') not valid`)
    try { expect((await recA.client.post(`/applications/${id}/resume/open`)).status).toBe(500) } finally { await admin.query('alter table public.audit_logs drop constraint block_test') }
  })
  it('can agree and pay at once, without any step of a recruiter', async () => {
    const who = await newCandidate()
    const before = (await mailsTo(who.email, '')).length
    const job = await newJob()
    const { id, interviewId } = await applyFor(job, who)
    const interview = (await who.client.get(`/interviews/${interviewId}`)).body
    expect(interview).toMatchObject({ status: 'PENDING', payment: { paid: false }, consentText: { version: expect.any(String) } })
    expect((await who.client.post(`/interviews/${interviewId}/consent`, { version: interview.consentText.version })).body).toMatchObject({ status: 'PENDING', consentText: null })
    expect(await mailsTo(who.email, '')).toHaveLength(before)
    // Recruiters see the applicant without doing anything, and there is nothing left to approve.
    expect((await recA.client.get(`/jobs/${job}/applicants`)).body.applicants).toMatchObject([{ id, status: 'NEW', progress: 'NOT_PAID', rank: null }])
    await pay(who.client, interviewId)
    expect((await recA.client.get(`/jobs/${job}/applicants`)).body.applicants).toMatchObject([{ id, status: 'NEW', progress: 'NOT_STARTED', rank: null }])
    expect((await recA.client.post(`/applications/${id}/approval`)).status).toBe(404)
    expect((await recA.client.post(`/applications/${id}/status-email`, { status: 'INTERVIEW' })).status).toBe(400)
    expect((await recA.client.get(`/jobs/${job}`)).body).toMatchObject({ applicants: 1, toReview: 0, locked: true })
    await scoreInterview(interviewId, assessment)
    expect((await recA.client.get(`/jobs/${job}`)).body).toMatchObject({ toReview: 1 })
    await recA.client.patch(`/applications/${id}/status`, { status: 'SHORTLISTED' })
    expect((await recA.client.get(`/jobs/${job}`)).body).toMatchObject({ toReview: 0 })
  })
  it('start nothing without paying, and pay only before a rejection', async () => {
    const who = await newCandidate()
    const { id, interviewId } = await applyFor(await newJob(), who)
    const post = async (path: string, body?: unknown) => code(await who.client.post(path, body))
    const checkout = `/open-interviews/${interviewId}/checkout`
    expect(await post(checkout)).toEqual([409, 'CONSENT_REQUIRED'])
    await who.client.post(`/interviews/${interviewId}/consent`, { version: CURRENT_CONSENT.version })
    expect(await post(`/interviews/${interviewId}/recording/segments`, { contentType: 'video/webm' })).toEqual([409, 'PAYMENT_REQUIRED'])
    expect(await post(`/interviews/${interviewId}/prepare`)).toEqual([409, 'PAYMENT_REQUIRED'])
    expect(code(await bela.client.post(checkout))).toEqual([404, 'INTERVIEW_NOT_FOUND'])
    const status = (to: string) => recA.client.patch(`/applications/${id}/status`, { status: to })
    await status('REJECTED')
    expect(await post(checkout)).toEqual([409, 'INTERVIEW_CLOSED'])
    await status('NEW')
    expect((await who.client.post(checkout)).body).toMatchObject({ paid: false, amount: 29900, prefill: { email: who.email } })
    await pay(who.client, interviewId)
    // Who has paid keeps the interview.
    await status('REJECTED')
    expect((await who.client.post(checkout)).body).toEqual({ paid: true })
    expect((await who.client.post(`/interviews/${interviewId}/recording/segments`, { contentType: 'video/webm' })).status).toBe(201)
    expect((await own(who, id)).interview).toEqual({ id: interviewId, status: 'IN_PROGRESS', payment: { paid: true, refunded: false } })
  })
  it('keep the application after a refund', async () => {
    const who = await newCandidate()
    const { id, interviewId } = await applyFor(await newJob(), who)
    await who.client.post(`/interviews/${interviewId}/consent`, { version: CURRENT_CONSENT.version })
    expect(await deliver(await refundAtRazorpay(await pay(who.client, interviewId)))).toBe(200)
    expect(await own(who, id)).toMatchObject({ withdrawn: false, interview: { status: 'WITHDRAWN', payment: { paid: true, refunded: true } } })
    expect((await recA.client.post(`/applications/${id}/resume/open`)).status).toBe(200)
  })
  it('keep their interview to themselves', async () => {
    const { interviewId } = await applyFor(await newJob())
    const missing = await bela.client.get(`/interviews/${randomUUID()}`)
    expect(missing.status).toBe(404)
    for (const c of [bela, recB]) expect((await c.client.get(`/interviews/${interviewId}`)).body).toEqual(missing.body)
    expect((await bela.client.post(`/interviews/${interviewId}/consent`, { version: 'x' })).status).not.toBe(200)
    expect((await new Client().get(`/interviews/${interviewId}`)).status).toBe(401)
  })
  it('get one application with one interview when the request arrives several times at once', async () => {
    const job = await newJob()
    const all = await Promise.all([1, 2, 3, 4].map(() => applyWith(asha.client, job, pdf())))
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409])
    const { id, interviewId } = all.find((r) => r.status === 201)!.body
    expect(await rowsOf(job)).toEqual([{ id, interview: interviewId }])
    expect(await stored(`resumes/${job}/`)).toEqual([`resumes/${job}/${id}`])
  })
  it('are not stored when the interview cannot be stored', async () => {
    const job = await newJob()
    await admin.query(`alter table public.interviews add constraint block_test check (status <> 'PENDING') not valid`)
    try { expect((await applyWith(asha.client, job, pdf())).status).toBe(500) } finally { await admin.query('alter table public.interviews drop constraint block_test') }
    expect([await rowsOf(job), await stored(`resumes/${job}/`)]).toEqual([[], []])
    await apply(job)
  })
  it('a change of skills and an application at the same moment cannot both win', async () => {
    for (let n = 0; n < 5; n++) {
      const job = await newJob()
      const [change, applied] = await Promise.all([recA.client.patch(`/jobs/${job}`, { ...JOB, skills: ['Go', 'Rust'] }), applyWith(asha.client, job, pdf())])
      expect(applied.status).toBe(201)
      expect([200, 409]).toContain(change.status)
      expect((await recA.client.get(`/jobs/${job}`)).body).toMatchObject({ locked: true, skills: change.status === 200 ? ['Go', 'Rust'] : JOB.skills })
    }
  })
  it('who waited for an approval get an interview from the migration, and nothing else changes', async () => {
    const job = await newJob()
    const waiting = ['Waiting', 'Rejected', 'Left']
    await addApplicants(job, orgA, [...waiting.map((name) => ({ name })), { name: 'Done', interview: 'COMPLETED', result: assessment }])
    const all = async () => new Map((await admin.query('select u.full_name as name, a.id, a.status, i.id as interview, i.status as state from public.applications a join public.candidates c on c.id = a.candidate_id join public.users u on u.id = c.user_id left join public.interviews i on i.application_id = a.id where a.job_id = $1', [job])).rows.map((r) => [r.name, r]))
    const before = await all()
    await admin.query(`update public.applications set status = 'REJECTED' where id = $1`, [before.get('Rejected').id])
    await admin.query('update public.applications set withdrawn_at = now() where id = $1', [before.get('Left').id])
    const file = readFileSync(resolve(import.meta.dirname, '../../../../supabase/migrations/20270103000001_interview_without_approval.sql'), 'utf8')
    const [statement] = file.match(/^insert into public\.interviews[\s\S]*?;/m)!
    // Twice, to show that repeating it adds nothing.
    for (let n = 0; n < 2; n++) await admin.query(statement)
    const after = await all()
    expect(['Waiting', 'Rejected', 'Left', 'Done'].map((name) => after.get(name)).map((r) => [r.status, r.state])).toEqual([['NEW', 'PENDING'], ['REJECTED', 'PENDING'], ['NEW', null], ['NEW', 'COMPLETED']])
    expect(after.get('Done').interview).toBe(before.get('Done').interview)
  })
  it('keep their status until a recruiter changes it, and the log holds both values', async () => {
    const { id, interviewId } = await applyFor(await newJob())
    await scoreInterview(interviewId, { ...assessment, score: 0 })
    expect((await recA.client.get(`/applications/${id}`)).body).toMatchObject({ status: 'NEW', statusChange: null, progress: 'SCORED' })
    const r = await recA.client.patch(`/applications/${id}/status`, { status: 'REJECTED' })
    expect(r.body).toMatchObject({ status: 'REJECTED', statusChange: { by: 'Ravi Recruiter', at: expect.any(String) }, result: { score: 0 } })
    expect((await recA2.client.patch(`/applications/${id}/status`, { status: 'SHORTLISTED' })).body.status).toBe('SHORTLISTED')
    expect((await own(asha, id)).status).toBe('SHORTLISTED')
    expect((await audit('application.status_changed', 'applicationId', id)).map((e) => [e.actor_user_id, e.metadata.from, e.metadata.to])).toEqual([[recA.id, 'NEW', 'REJECTED'], [recA2.id, 'REJECTED', 'SHORTLISTED']])
    expect((await recA.client.patch(`/applications/${id}/status`, { status: 'SCORED' })).status).toBe(400)
  })
})

describe('Status emails', () => {
  const set = (id: string, status: string, email: boolean, by = recA) => by.client.patch(`/applications/${id}/status`, { status, email })
  const sendAgain = (id: string, status: string, by = recA) => by.client.post(`/applications/${id}/status-email`, { status })
  const applicant = async (title: string) => { const who = await newCandidate(); return { who, id: await apply(await newJob({ title }), who) } }

  it('go out for every status that a recruiter sets, once for each change, and only when asked', async () => {
    const { who, id } = await applicant('R&D "ops"')
    const all = () => mailsTo(who.email, '')
    const before = (await all()).length
    expect((await set(id, 'REJECTED', false)).body).toMatchObject({ status: 'REJECTED', emails: [] })
    expect((await recA.client.patch(`/applications/${id}/status`, { status: 'NEW' })).body.emails).toEqual([])
    expect(await all()).toHaveLength(before)
    for (const [status, subject] of [['REJECTED', 'Your application: R&D'], ['NEW', 'Your application is under review again: R&D']] as const) {
      expect((await set(id, status, true)).body.emails).toEqual([{ status, sentAt: expect.any(String) }])
      expect(await mailsTo(who.email, subject)).toHaveLength(1)
    }

    const r = await set(id, 'SHORTLISTED', true)
    expect(r.body.emails).toEqual([{ status: 'SHORTLISTED', sentAt: expect.stringMatching(/^20.*Z$/) }])
    const [mail, ...more] = await mailsTo(who.email, 'You are shortlisted: R&D "ops" at Acme')
    expect(more).toEqual([])
    expect(mail).toMatchObject({ ReplyTo: recA.email, From: env.MAIL_FROM })
    expect(mail!.Text).toContain('Hello Asha Rao,')
    expect(mail!.HTML).toContain('R&amp;D &quot;ops&quot;')

    await set(id, 'NEW', false)
    // It says nothing about the email of the earlier change, and the candidate hears of the new one.
    expect((await set(id, 'SHORTLISTED', false, recA2)).body.emails).toEqual([])
    for (let n = 0; n < 2; n++) expect((await sendAgain(id, 'SHORTLISTED', recA2)).status).toBe(200)
    expect(await all()).toHaveLength(before + 4)
  })
  it('keep the status when the mail service refuses, and can be sent again once', async () => {
    const { who, id } = await applicant('Refused job')
    await refuseMail(true)
    try {
      expect((await set(id, 'HIRED', true)).body).toMatchObject({ status: 'HIRED', emails: [{ status: 'HIRED', sentAt: null }] })
      expect(code(await sendAgain(id, 'HIRED'))).toEqual([503, 'EMAIL_NOT_SENT'])
    } finally { await refuseMail(false) }
    expect(await mailsTo(who.email, 'Good news')).toEqual([])
    const both = await Promise.all([1, 2, 3].map(() => sendAgain(id, 'HIRED', recA2)))
    expect(both.map((r) => r.status)).toEqual([200, 200, 200])
    // Answers go to the recruiter who sent it in the end.
    expect((await mailsTo(who.email, 'Good news')).map((m) => m.ReplyTo)).toEqual([recA2.email])
    expect((await recA.client.get(`/applications/${id}`)).body.emails).toEqual([{ status: 'HIRED', sentAt: expect.any(String) }])
  })
  it('are refused for others, for another status and after a withdrawal', async () => {
    const { who, id } = await applicant('Closed job')
    await set(id, 'REJECTED', false)
    expect(code(await sendAgain(id, 'REJECTED', recB))).toEqual([404, 'APPLICATION_NOT_FOUND'])
    for (const c of [who, boss]) expect((await sendAgain(id, 'REJECTED', c)).status).toBe(403)
    expect(code(await sendAgain(id, 'HIRED'))).toEqual([409, 'STATUS_CHANGED'])
    expect(code(await sendAgain(id, 'NEW'))).toEqual([409, 'STATUS_CHANGED'])
    await who.client.post(`/applications/${id}/withdrawal`)
    expect(code(await sendAgain(id, 'REJECTED'))).toEqual([404, 'APPLICATION_NOT_FOUND'])
    expect(await mailsTo(who.email, 'Your application')).toEqual([])
  })
  it('stop after 60 in an hour, and the status is still saved', async () => {
    const by = await newRecruiter(boss, orgA)
    const job = await newJob({ title: 'Many' })
    await addApplicants(job, orgA, Array.from({ length: 61 }, (_, n) => ({ name: `Many ${n}` })))
    const ids = (await admin.query('select id from public.applications where job_id = $1', [job])).rows.map((r) => r.id as string)
    await admin.query(`insert into public.status_emails (application_id, status, requested_by, sent_at) select id, 'REJECTED', $2, now() from unnest($1::uuid[]) id`, [ids.slice(0, 60), by.id])
    expect((await set(ids[60]!, 'HIRED', true, by)).body).toMatchObject({ status: 'HIRED', emails: [] })
    expect(code(await sendAgain(ids[60]!, 'HIRED', by))).toEqual([429, 'EMAIL_LIMIT'])
    await admin.query(`update public.status_emails set requested_at = now() - interval '2 hours' where requested_by = $1`, [by.id])
    expect((await sendAgain(ids[60]!, 'HIRED', by)).status).toBe(200)
  })
  it('need their settings: without a valid key the API works and says that nothing was sent', async () => {
    const { id } = await applicant('No key')
    await otherApi(4103, { RESEND_API_KEY: '' }, async (base) => {
      const r = await through(recA.client, base).patch(`/applications/${id}/status`, { status: 'REJECTED', email: true })
      expect(r.body).toMatchObject({ status: 'REJECTED', emails: [{ status: 'REJECTED', sentAt: null }] })
    })
  })
})

describe('Withdrawing an application', () => {
  it('ends access, deletes the files and closes the interview', async () => {
    const job = await newJob()
    const { id, interviewId } = await applyFor(job)
    await scoreInterview(interviewId, assessment)
    const mine = (await asha.client.post(`/applications/${id}/withdrawal`)).body.find((a: { id: string }) => a.id === id)
    expect(mine).toMatchObject({ withdrawn: true, deletionPending: false, interview: { status: 'WITHDRAWN' } })
    expect(await stored(`resumes/${job}/`)).toEqual([])
    expect((await recA.client.get(`/jobs/${job}/applicants`)).body).toMatchObject({ total: 0, applicants: [] })
    for (const r of [await recA.client.get(`/applications/${id}`), await recA.client.post(`/applications/${id}/resume/open`), await recA.client.get(`/interviews/${interviewId}`), await recA.client.post(`/interviews/${interviewId}/recording/open`)]) expect(r.status).toBe(404)
    expect(code(await applyWith(asha.client, job, pdf()))).toEqual([409, 'ALREADY_APPLIED'])
  })
  it('blocks access at once when storage is down, and deletes with the next dashboard', async () => {
    const job = await newJob()
    const id = await apply(job)
    await otherApi(4104, { STORAGE_ENDPOINT: 'http://127.0.0.1:9' }, async (base) => {
      const r = await through(asha.client, base).post(`/applications/${id}/withdrawal`)
      expect(r.body.find((a: { id: string }) => a.id === id)).toMatchObject({ withdrawn: true, deletionPending: true })
    })
    expect(await stored(`resumes/${job}/`)).toHaveLength(1)
    expect((await recA.client.get(`/applications/${id}`)).status).toBe(404)
    expect((await own(asha, id)).deletionPending).toBe(false)
    expect(await stored(`resumes/${job}/`)).toEqual([])
  })
})

describe('Ranking', () => {
  const scored = (score: number): Assessment => ({ ...assessment, score })
  const page = async (job: string, n = 1) => (await recA.client.get(`/jobs/${job}/applicants?page=${n}`)).body as { total: number; applicants: Applicant[] }

  it('orders by score, shares equal ranks, and lists the rest apart with the reason', async () => {
    const job = await newJob()
    await addApplicants(job, orgA, [
      { name: 'New', interview: 'PENDING' }, { name: 'Third', interview: 'COMPLETED', result: scored(65) }, { name: 'Invited', interview: 'PENDING' },
      { name: 'Cut off', interview: 'COMPLETED', result: { ...unfinished, score: 99 } }, { name: 'First', interview: 'COMPLETED', result: scored(80) },
      { name: 'Unscored', interview: 'COMPLETED' }, { name: 'Last', interview: 'COMPLETED', result: scored(40) }, { name: 'Started', interview: 'IN_PROGRESS' },
      { name: 'Withdrawn', interview: 'WITHDRAWN', result: scored(100) }, { name: 'Second', interview: 'COMPLETED', result: scored(65) },
    ])
    const { total, applicants: list } = await page(job)
    expect(total).toBe(10)
    expect(list.map((a) => [a.fullName, a.rank, a.score, a.progress])).toEqual([
      ['First', 1, 80, 'SCORED'], ['Third', 2, 65, 'SCORED'], ['Second', 2, 65, 'SCORED'], ['Last', 4, 40, 'SCORED'],
      ['New', null, null, 'NOT_STARTED'], ['Invited', null, null, 'NOT_STARTED'], ['Cut off', null, 99, 'NOT_FINISHED'],
      ['Unscored', null, null, 'WAITING_FOR_SCORE'], ['Started', null, null, 'IN_PROGRESS'], ['Withdrawn', null, null, 'CONSENT_WITHDRAWN'],
    ])
    expect(list.every((a) => a.status === 'NEW')).toBe(true)
  })
  it('counts ranks over all pages', async () => {
    const job = await newJob()
    await addApplicants(job, orgA, Array.from({ length: 120 }, (_, n) => (n < 110 ? { name: `P${n}`, interview: 'COMPLETED', result: scored((n * 37) % 110 / 2) } : { name: `P${n}` })))
    const pages = await Promise.all([1, 2, 3, 4].map((n) => page(job, n)))
    expect(pages.map((p) => [p.total, p.applicants.length])).toEqual([[120, 50], [120, 50], [120, 20], [120, 0]])
    const all = pages.flatMap((p) => p.applicants)
    expect(new Set(all.map((a) => a.id)).size).toBe(120)
    expect(all.map((a) => a.rank)).toEqual([...Array.from({ length: 110 }, (_, n) => n + 1), ...Array.from({ length: 10 }, () => null)])
  })
  it('shows recruiters the reasons, and candidates nothing', async () => {
    const { id, interviewId } = await applyFor(await newJob())
    await scoreInterview(interviewId, assessment)
    const { result } = (await recA.client.get(`/applications/${id}`)).body
    expect(result).toMatchObject({ score: assessment.score, maxPoints: 18, levelReached: assessment.level_reached, finished: true })
    expect(result.questions).toHaveLength(6)
    expect(result.questions[0]).toEqual({ id: 'q1', skill: 'SQL', level: 'basic', answered: true, score: 4.5, points: 0.9, evidence: 'why' })
    await recA.client.patch(`/applications/${id}/status`, { status: 'SHORTLISTED' })
    const seen = JSON.stringify([await own(asha, id), (await asha.client.get(`/interviews/${interviewId}`)).body])
    for (const secret of ['score', 'rank', 'evidence', 'skills']) expect(seen).not.toContain(secret)
  })
})
