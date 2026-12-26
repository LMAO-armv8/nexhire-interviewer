import { randomUUID } from 'node:crypto'
import type { PlatformInterview, PlatformInterviewPage } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assessment, unfinished } from '../support/assessment.js'
import { acceptInvite, admin, Client, newCandidate, uniqueEmail } from '../support/helpers.js'
import { addApplicants, JOB, newOrganization, newRecruiter, scoreInterview, setUpStaff } from '../support/interviews.js'

type Signed = Awaited<ReturnType<typeof acceptInvite>>
let boss: Signed
let recruiterA: Signed
let chiefA: Signed
let paying: Signed
const orgs: Record<string, string> = {}
let open: string
const records = async () => (await Promise.all(['users', 'organizations', 'candidates', 'jobs', 'applications', 'interviews', 'interview_results', 'interview_consents', 'open_interviews', 'interview_payments'].map(async (t) =>
  (await admin.query(`select count(*)::integer as n, md5(string_agg(x::text, '|' order by x::text)) as content from public.${t} x`)).rows[0])))

const page = async (query: Record<string, string> = {}): Promise<PlatformInterviewPage> => {
  const { status, body } = await boss.client.get(`/platform/interviews?${new URLSearchParams(query)}`)
  expect([status, body.error]).toEqual([200, undefined])
  return body
}
const names = (p: { entries: PlatformInterview[] }) => p.entries.map((e) => e.candidate.fullName).sort()
const find = async (name: string, view = 'ALL') => (await page({ search: name, view })).entries[0]!

beforeAll(async () => {
  boss = await setUpStaff()
  for (const name of ['A', 'B', 'C']) orgs[name] = await newOrganization(boss, `Org ${name}`)
  recruiterA = await newRecruiter(boss, orgs.A!)
  const email = uniqueEmail('chief')
  await boss.client.post('/platform/recruiters', { email, fullName: 'Chief of A', organizationId: orgs.A, organizationRole: 'ORG_ADMIN' })
  chiefA = await acceptInvite(email)
  const job = async (org: string, title: string) => (await admin.query('insert into public.jobs (organization_id, title, description, skills, questions_per_skill) values ($1, $2, $3, $4, $5) returning id', [orgs[org], title, JOB.description, JOB.skills, JOB.questionsPerSkill])).rows[0].id as string
  await addApplicants(await job('A', 'Backend engineer'), orgs.A!, [
    { name: 'A Scored', interview: 'COMPLETED', result: assessment }, { name: 'A Pending', interview: 'PENDING' }, { name: 'A Applied' }, { name: 'A Withdrawn', interview: 'WITHDRAWN' }, { name: 'A Gone' },
  ])
  await addApplicants(await job('B', 'Data analyst'), orgs.B!, [{ name: 'B Running', interview: 'IN_PROGRESS' }, { name: 'B Partial', interview: 'COMPLETED', result: unfinished }])
  await addApplicants(await job('C', 'Tester'), orgs.C!, [{ name: 'C Unscored', interview: 'COMPLETED' }])
  await admin.query(`update public.applications a set withdrawn_at = now() from public.candidates c join public.users u on u.id = c.user_id where c.id = a.candidate_id and u.full_name = 'A Gone'`)
  await admin.query(`update public.interviews i set created_at = '2026-01-10T20:00:00Z' from public.candidates c join public.users u on u.id = c.user_id where c.id = i.candidate_id and u.full_name = 'B Running'`)
  paying = await newCandidate()
  await admin.query(`update public.users set full_name = 'Open Paid' where id = $1`, [paying.id])
  open = randomUUID()
  await admin.query(`select app_private.start_open_interview($1, $2, gen_random_uuid(), 'cv.pdf')`, [paying.id, open])
  await admin.query(`select app_private.give_interview_consent($1, $2, 'open-1')`, [paying.id, open])
})
afterAll(() => admin.end())

describe('the overview', () => {
  it('has the interviews of all organizations in every status, and those without a job', async () => {
    const all = await page()
    expect(names(all)).toEqual(['A Pending', 'A Scored', 'A Withdrawn', 'B Partial', 'B Running', 'C Unscored', 'Open Paid'])
    expect(all.counts).toEqual({ ALL: 7, COMPLETED: 3, IN_PROGRESS: 1, PENDING: 2, SCORED: 2, UNSCORED: 4, NO_INTERVIEW: 2 })
    expect(new Set(all.entries.map((e) => e.organization?.id ?? null))).toEqual(new Set([orgs.A, orgs.B, orgs.C, null]))
  })
  it.each([
    ['COMPLETED', ['A Scored', 'B Partial', 'C Unscored']], ['IN_PROGRESS', ['B Running']], ['PENDING', ['A Pending', 'Open Paid']], ['SCORED', ['A Scored', 'B Partial']],
    ['UNSCORED', ['A Pending', 'B Running', 'C Unscored', 'Open Paid']], ['NO_INTERVIEW', ['A Applied', 'A Gone']],
  ])('view %s', async (view, expected) => {
    expect(names(await page({ view }))).toEqual(expected)
  })
  it('shows every field, and no phone, resume, recording or answer', async () => {
    expect(await find('A Scored')).toEqual({
      id: expect.any(String), interviewId: expect.any(String), candidate: { fullName: 'A Scored', email: expect.stringContaining('@rank.test') }, organization: { id: orgs.A, name: expect.stringContaining('Org A') },
      jobTitle: 'Backend engineer', type: 'JOB', status: 'COMPLETED', score: assessment.score, finished: true, createdAt: expect.any(String), completedAt: null,
    })
    expect(await find('Open Paid')).toMatchObject({ id: open, interviewId: open, organization: null, jobTitle: null, type: 'OPEN', status: 'PENDING', score: null })
    expect(await find('A Applied', 'NO_INTERVIEW')).toMatchObject({ interviewId: null, organization: { id: orgs.A }, type: 'JOB', status: null })
    // The withdrawn application is not named, the account still exists.
    expect(await find('A Gone', 'NO_INTERVIEW')).toMatchObject({ interviewId: null, organization: null, jobTitle: null, type: null, status: null })
  })
  it('counts for each organization', async () => {
    const { organizations } = await page({ search: 'nobody' })
    const of = (id: string | null) => organizations.find((o) => o.id === id)
    expect(of(orgs.A!)).toMatchObject({ interviews: 3, completed: 1, inProgress: 0, pending: 1, scored: 1 })
    expect(of(orgs.B!)).toMatchObject({ interviews: 2, completed: 1, inProgress: 1, pending: 0, scored: 1 })
    expect(of(orgs.C!)).toMatchObject({ interviews: 1, completed: 1, scored: 0 })
    expect(of(null)).toEqual({ id: null, name: null, interviews: 1, completed: 0, inProgress: 0, pending: 1, scored: 0 })
  })
})

describe('filters and search', () => {
  it.each([
    [{ status: 'COMPLETED' }, ['A Scored', 'B Partial', 'C Unscored']], [{ status: 'WITHDRAWN' }, ['A Withdrawn']], [{ type: 'OPEN' }, ['Open Paid']], [{ job: 'data' }, ['B Partial', 'B Running']],
    [{ search: 'b PART' }, ['B Partial']], [{ search: '%' }, []], [{ search: `' or 1=1 --` }, []], [{ status: 'COMPLETED', job: 'test' }, ['C Unscored']], [{ page: '2' }, []],
    // 20:00 in London is the next day in India.
    [{ from: '2026-01-11', to: '2026-01-11' }, ['B Running']], [{ from: '2026-01-10', to: '2026-01-10' }, []],
  ])('%j', async (query, expected) => {
    expect(names(await page(query))).toEqual(expected)
  })
  it('by organization, with the counts of that organization, by email and by interview id', async () => {
    const b = await page({ organizationId: orgs.B! })
    expect([names(b), b.counts.ALL, b.counts.PENDING]).toEqual([['B Partial', 'B Running'], 2, 0])
    expect(names(await page({ search: paying.email.toUpperCase() }))).toEqual(['Open Paid'])
    expect(names(await page({ search: open.slice(0, 13) }))).toEqual(['Open Paid'])
  })
  it('refuses values that do not exist', async () => {
    for (const q of ['view=EVERYTHING', 'status=DONE', 'organizationId=1', 'from=yesterday', 'page=0', 'secret=1']) expect((await boss.client.get(`/platform/interviews?${q}`)).status).toBe(400)
  })
})

describe('results', () => {
  it('have the points without the reasons', async () => {
    const { status, body } = await boss.client.post(`/platform/interviews/${(await find('A Scored')).id}/result/open`)
    expect(status).toBe(200)
    expect(body).toEqual({
      score: assessment.score, points: assessment.points, maxPoints: assessment.max_points, levelReached: assessment.level_reached, finished: true,
      questions: assessment.questions.map(({ question_id, evidence: _evidence, ...q }) => ({ id: question_id, ...q })),
    })
  })
  it('are not found without a score', async () => {
    for (const id of [open, (await find('C Unscored')).id, (await find('A Withdrawn')).id, randomUUID(), 'x']) expect((await boss.client.post(`/platform/interviews/${id}/result/open`)).status).toBe(404)
  })
  it('opening one and looking at the list are in the audit log, without the searched text', async () => {
    await admin.query('delete from public.audit_logs')
    const { id } = await find('A Scored')
    await boss.client.post(`/platform/interviews/${id}/result/open`)
    const { rows } = await admin.query('select action, actor_user_id, target_user_id is not null as candidate, ip is not null as ip, metadata from public.audit_logs order by id')
    expect(rows).toEqual([
      { action: 'platform.interviews_listed', actor_user_id: boss.id, candidate: false, ip: true, metadata: { view: 'ALL', page: '1', filters: 'search', organizationId: null } },
      { action: 'platform.result_opened', actor_user_id: boss.id, candidate: true, ip: true, metadata: { interviewId: id, organizationId: orgs.A } },
    ])
  })
})

describe('everyone else', () => {
  it('is refused by the overview: recruiters, organization admins, candidates and visitors', async () => {
    const { id } = await find('B Partial')
    for (const [client, status] of [[recruiterA.client, 403], [chiefA.client, 403], [paying.client, 403], [new Client(), 401]] as const) {
      expect((await client.get('/platform/interviews')).status).toBe(status)
      expect((await client.post(`/platform/interviews/${id}/result/open`)).status).toBe(status)
    }
  })
  it('recruiters and organization admins of A still reach nothing of B, and their own jobs as before', async () => {
    const { id } = await find('B Partial')
    const { rows: [b] } = await admin.query('select application_id, (select job_id from public.applications a where a.id = i.application_id) as job from public.interviews i where i.id = $1', [id])
    for (const { client } of [recruiterA, chiefA]) {
      for (const path of [`/interviews/${id}`, `/applications/${b.application_id}`, `/jobs/${b.job}`, `/jobs/${b.job}/applicants`, `/talent/${open}`]) expect((await client.get(path)).status, path).toBe(404)
      const jobs = (await client.get('/jobs')).body as { id: string; organizationId: string }[]
      expect(jobs.map((j) => j.organizationId)).toEqual([orgs.A])
      expect((await client.get(`/jobs/${jobs[0]!.id}/applicants`)).body.total).toBe(4)
    }
  })
  it('platform admins get nothing through the addresses of recruiters', async () => {
    const { id } = await find('A Scored')
    for (const path of [`/interviews/${id}`, '/jobs', '/talent']) expect((await boss.client.get(path)).status).toBe(403)
    expect((await boss.client.post(`/interviews/${id}/recording/open`)).status).toBe(403)
  })
  it('a disabled platform admin loses access at once', async () => {
    const email = uniqueEmail('admin')
    await boss.client.post('/platform/admins', { email, fullName: 'Second Admin' })
    const second = await acceptInvite(email)
    expect((await second.client.get('/platform/interviews')).status).toBe(200)
    await boss.client.patch(`/platform/users/${second.id}/status`, { status: 'DISABLED' })
    expect((await second.client.get('/platform/interviews')).status).toBe(403)
  })
})

it('changes no stored record', async () => {
  const before = await records()
  for (const view of ['ALL', 'NO_INTERVIEW']) await page({ view, search: 'a' })
  await boss.client.post(`/platform/interviews/${(await find('A Scored')).id}/result/open`)
  expect(await records()).toEqual(before)
  // Last, because it adds a result.
  await scoreInterview(open, assessment)
  expect(await find('Open Paid')).toMatchObject({ status: 'COMPLETED', score: assessment.score, completedAt: expect.any(String) })
})
