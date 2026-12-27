import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import type { Assessment } from '@app/contracts'
import { acceptInvite, admin, Client, env, type Reply, uniqueEmail } from './helpers.js'

type Signed = Awaited<ReturnType<typeof acceptInvite>>

/** Starts from an empty database and returns the first platform admin. */
export async function setUpStaff(): Promise<Signed> {
  await admin.query('delete from public.users; delete from public.organizations;')
  const email = uniqueEmail('boss')
  await promisify(execFile)('node', [resolve(import.meta.dirname, '../../dist/cli/bootstrap-admin.js'), '--email', email, '--name', 'Root Admin'], { env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env } })
  return acceptInvite(email)
}

export async function newOrganization(boss: Signed, name: string): Promise<string> {
  return (await boss.client.post('/platform/organizations', { name: `${name} ${randomUUID().slice(0, 8)}` })).body.id
}

export async function newRecruiter(boss: Signed, organizationId: string): Promise<Signed> {
  const email = uniqueEmail('recruiter')
  await boss.client.post('/platform/recruiters', { email, fullName: 'Ravi Recruiter', organizationId })
  return acceptInvite(email)
}

export const JOB = { title: 'Backend engineer', description: 'Build and run our services.', skills: ['SQL', 'Python', 'System design'], questionsPerSkill: 2 }

/** An interview for a new job, written straight to the database. */
export async function newInterview(candidateUserId: string, organizationId: string): Promise<string> {
  const { rows } = await admin.query(
    `with job as (insert into public.jobs (organization_id, title, description, skills, questions_per_skill) values ($2, $3, $4, $5, $6) returning id),
     application as (
       insert into public.applications (id, job_id, organization_id, candidate_id, resume_name)
       select gen_random_uuid(), job.id, $2, c.id, 'resume.pdf' from job, public.candidates c where c.user_id = $1 returning id, candidate_id)
     insert into public.interviews (application_id, candidate_id, organization_id) select id, candidate_id, $2 from application returning id`,
    [candidateUserId, organizationId, JOB.title, JOB.description, JOB.skills, JOB.questionsPerSkill])
  return rows[0].id
}
export const applicationOf = async (interviewId: string): Promise<string> =>
  (await admin.query('select application_id from public.interviews where id = $1', [interviewId])).rows[0].application_id

/** An application with a real resume in storage, through the API, and its interview, which costs nothing like those from before the price. */
export async function appliedInterview(recruiter: Signed, candidate: Signed, organizationId: string, resume = pdf()): Promise<{ id: string; application: string; folder: string }> {
  const job = (await recruiter.client.post('/jobs', { organizationId, ...JOB })).body.id
  const { id: application, interviewId: id } = (await applyWith(candidate.client, job, resume)).body
  await admin.query('update public.interviews set payment_required = false where id = $1', [id])
  return { id, application, folder: `resumes/${job}/` }
}

/** Takes the only file in a folder away, and returns how to put it back. */
export async function takeAway(folder: string): Promise<() => Promise<void>> {
  const [path] = await stored(folder)
  const { STORAGE_ENDPOINT, STORAGE_BUCKET } = env
  const file = `${STORAGE_ENDPOINT}/storage/v1/b/${STORAGE_BUCKET}/o/${encodeURIComponent(path!)}`
  const body = await (await fetch(`${file}?alt=media`)).arrayBuffer()
  await fetch(file, { method: 'DELETE' })
  return async () => { await fetch(`${STORAGE_ENDPOINT}/upload/storage/v1/b/${STORAGE_BUCKET}/o?uploadType=media&name=${encodeURIComponent(path!)}`, { method: 'POST', body }) }
}

/** Ends an interview and stores a result, as the trigger on the engine's data does. */
export async function scoreInterview(interviewId: string, assessment: Assessment): Promise<void> {
  await admin.query(`update public.interviews set status = 'COMPLETED', completed_at = now() where id = $1`, [interviewId])
  const { rows } = await admin.query('select app_private.save_interview_result($1, $2) as saved', [interviewId, JSON.stringify(assessment)])
  if (!rows[0].saved) throw new Error('The result was not stored')
}

/** Login accounts without a sign-up. Only the owner of the login tables may add them. */
export async function newAuthUsers(count: number): Promise<string[]> {
  const owner = new pg.Client({ connectionString: env.TEST_ADMIN_DATABASE_URL!.replace('postgres@', 'supabase_admin@') })
  await owner.connect()
  try {
    const { rows } = await owner.query(`insert into auth.users (id, email, aud, role) select id, id || '@test.example', 'authenticated', 'authenticated' from (select gen_random_uuid() as id from generate_series(1, $1)) n returning id`, [count])
    return rows.map((r) => r.id)
  } finally { await owner.end() }
}

/** Applicants written straight to the database, with an interview in the given state. Results come before a withdrawal. */
export async function addApplicants(job: string, organizationId: string, list: { name: string; interview?: string; result?: Assessment }[]) {
  const authUsers = await newAuthUsers(list.length)
  for (const [n, { name, interview, result }] of list.entries()) {
    const { rows: [user] } = await admin.query(`insert into public.users (auth_user_id, email, full_name, role) values ($1, $2, $3, 'CANDIDATE') returning id`, [authUsers[n], `${randomUUID()}@rank.test`, name])
    const { rows: [a] } = await admin.query(
      `with c as (insert into public.candidates (user_id) values ($1) returning id)
       insert into public.applications (id, job_id, organization_id, candidate_id, resume_name, created_at)
       select gen_random_uuid(), $2, $3, c.id, 'cv.pdf', now() + $4 * interval '1 second' from c returning id, candidate_id`, [user.id, job, organizationId, n])
    if (!interview) continue
    const { rows: [i] } = await admin.query(
      `insert into public.interviews (application_id, candidate_id, organization_id, status, withdrawn_at) values ($1, $2, $3, 'COMPLETED', null) returning id`, [a.id, a.candidate_id, organizationId])
    if (result) await admin.query('select app_private.save_interview_result($1, $2)', [i.id, JSON.stringify(result)])
    await admin.query(`update public.interviews set status = $2::text, withdrawn_at = case when $2::text = 'WITHDRAWN' then now() end where id = $1`, [i.id, interview])
  }
}

/** A PDF with one line of text. */
export const pdf = (text = 'Asha Rao, backend engineer') => Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${text.length + 30}>>stream
BT /F1 12 Tf 10 50 Td (${text}) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
`)

/** Uploads a file and applies with it, as the browser does. */
export async function applyWith(client: Client, jobId: string, file: Buffer, fileName = 'Asha Rao.pdf'): Promise<Reply> {
  const kind = fileName.endsWith('.docx') ? 'docx' : 'pdf'
  const { uploadId, upload } = (await client.post('/candidate/resume-uploads', { kind })).body
  const put = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: new Uint8Array(file) })
  if (!put.ok) throw new Error(`upload: ${put.status}`)
  return client.post(`/jobs/${jobId}/applications`, { uploadId, fileName })
}

export const stored = async (folder: string): Promise<string[]> => ((await (await fetch(`${env.STORAGE_ENDPOINT}/storage/v1/b/${env.STORAGE_BUCKET}/o?prefix=${folder}`)).json()).items ?? []).map((o: { name: string }) => o.name)

/** A second API process on the same database, with other settings. */
export async function otherApi<T>(port: number, settings: Record<string, string>, work: (base: string) => Promise<T>): Promise<T> {
  const api: ChildProcess = spawn('node', [resolve(import.meta.dirname, '../../dist/main.js')], {
    env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env, PORT: String(port), ...settings }, stdio: 'ignore',
  })
  try {
    const base = `http://127.0.0.1:${port}/api/v1`
    for (let i = 0; !(await fetch(`${base}/auth/none`).then(() => true, () => false)); i++) {
      if (i > 100) throw new Error('The second API did not start')
      await new Promise((r) => setTimeout(r, 100))
    }
    return await work(base)
  } finally { api.kill() }
}
/** The same session on another API process. */
export function through(client: Client, base: string): Client {
  const c = new Client(base)
  for (const [k, v] of client.cookies) c.cookies.set(k, v)
  return c
}
