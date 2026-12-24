import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { acceptInvite, admin, env, uniqueEmail } from './helpers.js'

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

/** The jobs module will create interviews. Until then only tests do. */
export async function newInterview(candidateUserId: string, organizationId: string): Promise<string> {
  const { rows } = await admin.query('insert into public.interviews (candidate_id, organization_id) select id, $2 from public.candidates where user_id = $1 returning id', [candidateUserId, organizationId])
  return rows[0].id
}
