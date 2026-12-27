import { randomUUID } from 'node:crypto'
import type { CandidatePage, PlatformAnalytics, PlatformJobPage, PlatformOrganization, PlatformOverview, PlatformPeoplePage, RecruiterOverview } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assessment, unfinished } from '../support/assessment.js'
import { acceptInvite, admin, Client, newCandidate, uniqueEmail } from '../support/helpers.js'
import { addApplicants, JOB, newOrganization, newRecruiter, setUpStaff } from '../support/interviews.js'

type Signed = Awaited<ReturnType<typeof acceptInvite>>
let boss: Signed, recA: Signed, recB: Signed, chiefA: Signed, visitor: Signed
let orgA: string, orgB: string, sqlJob: string, closedJob: string
const scored = (score: number) => ({ ...assessment, score })
const get = async <T>(who: Signed, path: string, query: Record<string, string> = {}): Promise<T> => {
  const { status, body } = await who.client.get(`${path}?${new URLSearchParams(query)}`)
  expect([status, body.error]).toEqual([200, undefined])
  return body
}
const candidates = (query: Record<string, string> = {}, who = recA) => get<CandidatePage>(who, '/recruiter/candidates', query)
const names = (p: { entries: { fullName: string }[] }) => p.entries.map((e) => e.fullName)
const setStatus = (name: string, status: string) => admin.query(
  `update public.applications a set status = $2, status_changed_at = now() + interval '1 hour' from public.candidates c join public.users u on u.id = c.user_id where c.id = a.candidate_id and u.full_name = $1`, [name, status])

beforeAll(async () => {
  boss = await setUpStaff()
  orgA = await newOrganization(boss, 'Acme')
  orgB = await newOrganization(boss, 'Globex')
  ;[recA, recB, visitor] = await Promise.all([newRecruiter(boss, orgA), newRecruiter(boss, orgB), newCandidate()])
  const email = uniqueEmail('chief')
  await boss.client.post('/platform/recruiters', { email, fullName: 'Chief of A', organizationId: orgA, organizationRole: 'ORG_ADMIN' })
  chiefA = await acceptInvite(email)
  const job = async (who: Signed, organizationId: string, title: string) => (await who.client.post('/jobs', { organizationId, ...JOB, title })).body.id as string
  sqlJob = await job(recA, orgA, 'SQL developer')
  closedJob = await job(recA, orgA, 'Old job')
  await recA.client.patch(`/jobs/${closedJob}/status`, { status: 'CLOSED' })
  await addApplicants(sqlJob, orgA, [
    { name: 'Asha New', interview: 'PENDING' }, { name: 'Bala Running', interview: 'IN_PROGRESS' }, { name: 'Chitra Done', interview: 'COMPLETED', result: scored(80) },
    { name: 'Deepa Cut', interview: 'COMPLETED', result: { ...unfinished, score: 95 } }, { name: 'Esha Unscored', interview: 'COMPLETED' }, { name: 'Farid Left', interview: 'WITHDRAWN' }, { name: 'Gita Gone', interview: 'PENDING' },
  ])
  await addApplicants(closedJob, orgA, [{ name: 'Hari Liked', interview: 'COMPLETED', result: scored(40) }, { name: 'Indu Hired', interview: 'COMPLETED', result: scored(100) }, { name: 'Jaya Refused', interview: 'PENDING' }])
  await addApplicants(await job(recB, orgB, 'Secret job'), orgB, [{ name: 'Other Person', interview: 'COMPLETED', result: scored(60) }])
  await setStatus('Hari Liked', 'SHORTLISTED')
  await setStatus('Indu Hired', 'HIRED')
  await setStatus('Jaya Refused', 'REJECTED')
  await admin.query(`update public.applications a set withdrawn_at = now() from public.candidates c join public.users u on u.id = c.user_id where c.id = a.candidate_id and u.full_name = 'Gita Gone'`)
})
afterAll(() => admin.end())

describe('recruiter: candidates', () => {
  it('has all jobs of the organization, each application in one stage', async () => {
    const all = await candidates({ sort: 'name' })
    expect(names(all)).toEqual(['Asha New', 'Bala Running', 'Chitra Done', 'Deepa Cut', 'Esha Unscored', 'Farid Left', 'Hari Liked', 'Indu Hired', 'Jaya Refused'])
    expect(all.stages).toEqual({ APPLIED: 2, INTERVIEW: 1, REVIEW: 3, SHORTLISTED: 1, HIRED: 1, REJECTED: 1 })
    expect(all.interviews).toEqual({ PENDING: 2, IN_PROGRESS: 1, COMPLETED: 5, WITHDRAWN: 1 })
    expect(all.total).toBe(9)
    expect(all.entries[2]).toEqual({
      id: expect.any(String), fullName: 'Chitra Done', email: expect.stringContaining('@rank.test'), job: { id: sqlJob, title: 'SQL developer' }, resumeName: 'cv.pdf',
      stage: 'REVIEW', status: 'NEW', progress: 'SCORED', score: 80, levelReached: assessment.level_reached, appliedAt: expect.any(String), completedAt: null,
    })
    expect(all.entries.map((e) => e.progress)).toEqual(['NOT_STARTED', 'IN_PROGRESS', 'SCORED', 'NOT_FINISHED', 'WAITING_FOR_SCORE', 'CONSENT_WITHDRAWN', 'SCORED', 'SCORED', 'NOT_STARTED'])
  })
  it.each([
    [{ stage: 'REVIEW' }, ['Chitra Done', 'Deepa Cut', 'Esha Unscored']], [{ stage: 'SHORTLISTED' }, ['Hari Liked']], [{ interview: 'PENDING' }, ['Asha New', 'Jaya Refused']],
    [{ search: 'a RUN' }, ['Bala Running']], [{ search: '%' }, []], [{ search: `' or 1=1 --` }, []], [{ page: '2' }, []], [{ stage: 'REVIEW', scored: 'true' }, ['Chitra Done', 'Deepa Cut']],
  ])('%j', async (query, expected) => {
    expect(names(await candidates({ sort: 'name', ...query }))).toEqual(expected)
  })
  it('counts the stages without the chosen stage, and follows the other filters', async () => {
    const p = await candidates({ stage: 'REVIEW', jobId: sqlJob })
    expect([p.total, p.stages.APPLIED, p.stages.SHORTLISTED, p.interviews.COMPLETED, p.interviews.PENDING]).toEqual([3, 2, 0, 3, 0])
  })
  it('sorts by score with partial scores after finished ones', async () => {
    expect(names(await candidates({ scored: 'true', sort: 'score' }))).toEqual(['Indu Hired', 'Chitra Done', 'Hari Liked', 'Deepa Cut'])
  })
  it('refuses values that do not exist', async () => {
    for (const q of ['stage=X', 'sort=email', 'jobId=1', 'page=0', 'scored=maybe', 'secret=1']) expect((await recA.client.get(`/recruiter/candidates?${q}`)).status, q).toBe(400)
  })
  it('of another organization are never listed or counted', async () => {
    const b = await candidates({}, recB)
    expect([names(b), b.total, b.stages.REVIEW]).toEqual([['Other Person'], 1, 1])
    expect((await candidates({ search: 'Other' })).total).toBe(0)
    expect((await candidates({ jobId: sqlJob }, recB)).total).toBe(0)
  })
})

describe('recruiter: overview', () => {
  it('has the numbers of stored records', async () => {
    const o = await get<RecruiterOverview>(recA, '/recruiter/overview')
    expect(o).toMatchObject({ jobs: { open: 1, total: 2 }, candidates: 9, completed: 5, stages: { APPLIED: 2, INTERVIEW: 1, REVIEW: 3, SHORTLISTED: 1, HIRED: 1, REJECTED: 1 } })
    // The partial score of 95 is left out.
    expect(o.scores).toEqual({ count: 3, average: expect.closeTo(220 / 3), ranges: [0, 0, 1, 0, 2] })
    expect(o.notStarted.map((n) => n.fullName)).toEqual(['Asha New'])
    expect(o.activity).toHaveLength(8)
    expect(new Set(o.activity.slice(0, 3).map((a) => `${a.kind} ${a.fullName} ${a.status}`))).toEqual(new Set(['STATUS Hari Liked SHORTLISTED', 'STATUS Indu Hired HIRED', 'STATUS Jaya Refused REJECTED']))
    expect(JSON.stringify(o)).not.toMatch(/Other Person|Secret job|Gita/)
  })
  it('is empty for a new organization', async () => {
    const fresh = await newRecruiter(boss, await newOrganization(boss, 'Fresh'))
    expect(await get(fresh, '/recruiter/overview')).toMatchObject({ jobs: { open: 0, total: 0 }, candidates: 0, scores: { count: 0, average: null, ranges: [0, 0, 0, 0, 0] }, notStarted: [], activity: [] })
  })
})

describe('platform admin', () => {
  it('has totals of all organizations', async () => {
    const o = await get<PlatformOverview>(boss, '/platform/overview')
    expect(o).toMatchObject({ organizations: { active: 3, total: 3 }, recruiters: 4, candidates: 12, jobs: { open: 2, total: 3 } })
    expect(o.interviews.statuses).toEqual({ PENDING: 2, IN_PROGRESS: 1, COMPLETED: 6, WITHDRAWN: 1 })
    expect(o.interviews.scores).toEqual({ count: 4, average: 70, ranges: [0, 0, 1, 1, 2] })
    expect([o.interviews.scored, o.interviews.weeks.length, o.interviews.weeks.at(-1)!.created]).toEqual([5, 12, 10])
    expect([o.growth.length, o.growth[0]!.total, o.growth.at(-1)!.total]).toEqual([12, 0, 3])
    expect(o.events[0]).toMatchObject({ action: 'platform.recruiter_created', actor: { fullName: 'Root Admin' }, target: { fullName: 'Ravi Recruiter' }, organizationName: expect.stringContaining('Fresh') })
  })
  it('has analytics of all or of one organization', async () => {
    const all = await get<PlatformAnalytics>(boss, '/platform/analytics')
    expect(all.organizations.find((o) => o.id === orgA)).toMatchObject({ interviews: 9, pending: 2, inProgress: 1, completed: 5, scored: 4, average: expect.closeTo(220 / 3) })
    expect(all.organizations.at(-1)).toMatchObject({ id: null, interviews: 0, average: null })
    expect((await get<PlatformAnalytics>(boss, '/platform/analytics', { organizationId: orgB })).stats).toMatchObject({ scored: 1, statuses: { COMPLETED: 1, PENDING: 0 } })
  })
  it('has the numbers of each organization', async () => {
    const list = await get<PlatformOrganization[]>(boss, '/platform/organizations')
    expect(list.find((o) => o.id === orgA)).toEqual({ id: orgA, name: expect.stringContaining('Acme'), status: 'ACTIVE', createdAt: expect.any(String), recruiters: 2, jobs: 2, candidates: 9, interviews: 9 })
    expect(list.find((o) => o.name.startsWith('Fresh'))).toMatchObject({ recruiters: 1, jobs: 0, candidates: 0, interviews: 0 })
  })
  it('finds staff and candidates, without phone numbers', async () => {
    const staff = await get<PlatformPeoplePage>(boss, '/platform/people', { role: 'RECRUITER', organizationId: orgA })
    expect(new Set(names(staff))).toEqual(new Set(['Ravi Recruiter', 'Chief of A']))
    expect(staff.entries.find((e) => e.fullName === 'Chief of A')!.organizations).toEqual([{ id: orgA, name: expect.stringContaining('Acme'), organizationRole: 'ORG_ADMIN' }])
    const found = await get<PlatformPeoplePage>(boss, '/platform/people', { role: 'CANDIDATE', search: 'other PER' })
    expect(found).toEqual({ total: 1, page: 1, pageSize: 25, entries: [{ id: expect.any(String), fullName: 'Other Person', email: expect.any(String), role: 'CANDIDATE', status: 'ACTIVE', createdAt: expect.any(String), organizations: [], applications: 1, interviews: 1 }] })
    expect((await get<PlatformPeoplePage>(boss, '/platform/people', { role: 'RECRUITER', status: 'DISABLED' })).total).toBe(0)
    const { rows } = await admin.query(`select metadata, ip is not null as ip from public.audit_logs where action = 'platform.candidates_listed'`)
    expect(rows).toEqual([{ metadata: { page: '1' }, ip: true }])
  })
  it('has the jobs of all organizations, without their texts', async () => {
    const p = await get<PlatformJobPage>(boss, '/platform/jobs', { search: 'old' })
    expect(p).toEqual({ total: 1, page: 1, pageSize: 25, entries: [{ id: closedJob, title: 'Old job', organization: { id: orgA, name: expect.stringContaining('Acme') }, status: 'CLOSED', skills: JOB.skills, applicants: 3, completed: 2, createdAt: expect.any(String) }] })
    expect((await get<PlatformJobPage>(boss, '/platform/jobs', { status: 'OPEN' })).total).toBe(2)
    expect((await get<PlatformJobPage>(boss, '/platform/jobs', { organizationId: orgA, search: 'sql' })).entries[0]!.applicants).toBe(6)
  })
  it('searches the audit log in three groups', async () => {
    const totals = await Promise.all(['', 'CHANGES', 'ACCESS', 'ACCOUNT'].map(async (group) => (await get<{ total: number }>(boss, '/platform/audit', { group })).total))
    expect(totals[0]).toBe(totals[1]! + totals[2]! + totals[3]!)
    const chief = await get<{ entries: { action: string }[] }>(boss, '/platform/audit', { group: 'CHANGES', search: chiefA.email.toUpperCase() })
    expect(chief.entries).toEqual([expect.objectContaining({ action: 'platform.recruiter_created', organizationName: expect.stringContaining('Acme'), target: { fullName: 'Chief of A', email: chiefA.email } })])
  })
})

describe('everyone else', () => {
  const PLATFORM = ['/platform/overview', '/platform/analytics', '/platform/people?role=CANDIDATE', '/platform/jobs', '/platform/audit', '/platform/organizations']
  const RECRUITER = ['/recruiter/overview', '/recruiter/candidates']
  it('is refused by the API', async () => {
    for (const path of PLATFORM) for (const [client, status] of [[recA.client, 403], [chiefA.client, 403], [visitor.client, 403], [new Client(), 401]] as const) expect((await client.get(path)).status, path).toBe(status)
    for (const path of RECRUITER) for (const [client, status] of [[boss.client, 403], [visitor.client, 403], [new Client(), 401]] as const) expect((await client.get(path)).status, path).toBe(status)
  })
  it('is refused by the database', async () => {
    for (const id of [recA.id, chiefA.id, visitor.id, randomUUID()]) await expect(admin.query('select * from app_private.platform_jobs($1)', [id])).rejects.toThrow('NOT_PLATFORM_ADMIN')
    const { rows } = await admin.query(`select has_function_privilege(r, 'app_private.platform_jobs(uuid)', 'execute') as allowed from unnest(array['authenticated', 'anon', 'app_api']) r`)
    expect(rows.map((r) => r.allowed)).toEqual([false, false, true])
  })
})
