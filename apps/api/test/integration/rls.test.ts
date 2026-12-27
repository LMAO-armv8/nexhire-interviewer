import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, env } from '../support/helpers.js'
import { applicationOf, newAuthUsers, newInterview, scoreInterview } from '../support/interviews.js'
import { assessment } from '../support/assessment.js'

type Person = { id: string; authId: string }
const people: Record<string, Person> = {}
const orgs: Record<string, string> = {}
const interviews: Record<string, string> = {}
const applications: Record<string, string> = {}

async function person(name: string, role: string, status = 'ACTIVE') {
  const authId = (await newAuthUsers(1))[0]!
  const { rows } = await admin.query('insert into public.users (auth_user_id, email, full_name, role, status) values ($1, $2, $3, $4, $5) returning id', [authId, `${authId}@rls.test`, name, role, status])
  if (role === 'CANDIDATE') await admin.query('insert into public.candidates (user_id, phone) values ($1, $2)', [rows[0].id, '+919876543210'])
  people[name] = { id: rows[0].id, authId }
}

/** Runs SQL exactly as PostgREST or our API would for this user. */
async function as(name: string | null, text: string, values: unknown[] = []) {
  const c = await admin.connect()
  try {
    await c.query('begin')
    await c.query(`set local role ${name === null ? 'anon' : 'authenticated'}`)
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [name === null ? '{}' : JSON.stringify({ sub: people[name]?.authId ?? randomUUID(), role: 'authenticated' })])
    return await c.query(text, values)
  } finally {
    await c.query('rollback')
    c.release()
  }
}
const ids = async (name: string, table: string, col = 'id') => (await as(name, `select ${col} as v from public.${table}`)).rows.map((r) => r.v)

beforeAll(async () => {
  // Finished interviews without a job are visible to all recruiters, so none may be left from other tests.
  await admin.query('delete from public.users; delete from public.organizations;')
  for (const [n, r, s] of [['alice', 'CANDIDATE'], ['bob', 'CANDIDATE'], ['gone', 'CANDIDATE', 'DISABLED'], ['recA', 'RECRUITER'], ['recA2', 'RECRUITER'], ['recB', 'RECRUITER'], ['recOff', 'RECRUITER', 'DISABLED'], ['recS', 'RECRUITER'], ['root', 'PLATFORM_ADMIN']] as const) await person(n, r, s)
  for (const [n, status, members] of [['A', 'ACTIVE', ['recA', 'recA2', 'recOff']], ['B', 'ACTIVE', ['recB']], ['S', 'SUSPENDED', ['recS']]] as const) {
    const { rows } = await admin.query('insert into public.organizations (name, status) values ($1, $2) returning id', [`Org ${n} ${randomUUID()}`, status])
    orgs[n] = rows[0].id
    for (const m of members) await admin.query('insert into public.organization_members (organization_id, user_id) values ($1, $2)', [orgs[n], people[m]!.id])
  }
  await admin.query(`insert into public.audit_logs (action) values ('test.entry')`)
  for (const [n, candidate, org] of [['aliceA', 'alice', 'A'], ['bobB', 'bob', 'B'], ['goneA', 'gone', 'A'], ['bobS', 'bob', 'S']] as const) {
    interviews[n] = await newInterview(people[candidate]!.id, orgs[org]!)
    applications[n] = await applicationOf(interviews[n])
    await admin.query(`insert into public.interview_consents (interview_id, user_id, text_version) values ($1, $2, 'v1')`, [interviews[n], people[candidate]!.id])
    await admin.query(`insert into public.interview_recordings (interview_id, segment, content_type) values ($1, 1, 'video/webm')`, [interviews[n]])
  }
})
afterAll(() => admin.end())

describe('RLS: candidates', () => {
  it('see only their own user and candidate rows', async () => {
    expect(await ids('alice', 'users')).toEqual([people.alice!.id])
    expect(await ids('alice', 'candidates', 'user_id')).toEqual([people.alice!.id])
  })
  it('see no memberships or audit logs, and only organizations that interview them', async () => {
    for (const t of ['organization_members', 'audit_logs']) expect(await ids('alice', t)).toEqual([])
    expect(await ids('alice', 'organizations')).toEqual([orgs.A])
  })
  it('can edit their own name and phone, and nobody else\'s', async () => {
    expect((await as('alice', `update public.users set full_name = 'New'`)).rowCount).toBe(1)
    expect((await as('alice', `update public.candidates set phone = null`)).rowCount).toBe(1)
    expect((await as('alice', `update public.users set full_name = 'X' where id = $1`, [people.bob!.id])).rowCount).toBe(0)
    expect((await as('alice', `update public.candidates set phone = null where user_id = $1`, [people.bob!.id])).rowCount).toBe(0)
  })
  it.each(['role', 'status', 'email', 'auth_user_id', 'id', 'sessions_revoked_at'])('cannot change users.%s', async (column) => {
    await expect(as('alice', `update public.users set ${column} = ${column}`)).rejects.toThrow('permission denied')
  })
  it('cannot insert or delete accounts, or take over another profile', async () => {
    await expect(as('alice', `insert into public.users (auth_user_id, email, full_name, role) values (gen_random_uuid(), 'e@e.com', 'E', 'PLATFORM_ADMIN')`)).rejects.toThrow('permission denied')
    await expect(as('alice', 'delete from public.users')).rejects.toThrow('permission denied')
    await expect(as('alice', 'update public.candidates set user_id = user_id')).rejects.toThrow('permission denied')
    await expect(as('alice', `insert into public.organizations (name) values ('Mine')`)).rejects.toThrow('row-level security')
    await expect(as('alice', `insert into public.organization_members (organization_id, user_id) values ('${orgs.A}', '${people.alice!.id}')`)).rejects.toThrow('permission denied')
  })
})

describe('RLS: organization isolation', () => {
  it('recruiter A sees only organization A and its people', async () => {
    expect(await ids('recA', 'organizations')).toEqual([orgs.A])
    expect(new Set(await ids('recA', 'organization_members', 'organization_id'))).toEqual(new Set([orgs.A]))
    // Their colleagues, and candidates who applied to them.
    expect((await ids('recA', 'users')).sort()).toEqual([people.recA!.id, people.recA2!.id, people.recOff!.id, people.alice!.id, people.gone!.id].sort())
  })
  it('recruiter B gets nothing from organization A, even by ID', async () => {
    expect((await as('recB', 'select 1 from public.organizations where id = $1', [orgs.A])).rowCount).toBe(0)
    expect((await as('recB', 'select 1 from public.organization_members where organization_id = $1', [orgs.A])).rowCount).toBe(0)
    expect((await as('recB', 'select 1 from public.users where id = $1', [people.recA!.id])).rowCount).toBe(0)
  })
  it('recruiters read profiles of their own applicants only, and no audit logs', async () => {
    expect((await ids('recA', 'candidates', 'user_id')).sort()).toEqual([people.alice!.id, people.gone!.id].sort())
    expect(await ids('recB', 'candidates', 'user_id')).toEqual([people.bob!.id])
    expect((await as('recB', 'select 1 from public.users where id = $1', [people.alice!.id])).rowCount).toBe(0)
    expect(await ids('recA', 'audit_logs')).toEqual([])
  })
  it('a suspended organization is closed to its members', async () => {
    expect(await ids('recS', 'organizations')).toEqual([])
  })
})

describe('RLS: interviews, consent and recordings', () => {
  const visible = async (name: string) => Promise.all([
    ids(name, 'interviews'), ids(name, 'interview_consents', 'interview_id'), ids(name, 'interview_recordings', 'interview_id'),
  ])
  it('a candidate sees their own interview and consent, but no recording rows', async () => {
    expect(await visible('alice')).toEqual([[interviews.aliceA], [interviews.aliceA], []])
  })
  it('another candidate sees only their own', async () => {
    const [own, consents, recordings] = await visible('bob')
    expect(new Set(own)).toEqual(new Set([interviews.bobB, interviews.bobS]))
    expect(new Set(consents)).toEqual(new Set(own))
    expect(recordings).toEqual([])
  })
  it('recruiters see everything of their own organization and nothing else', async () => {
    const a = [interviews.aliceA, interviews.goneA].sort()
    expect((await visible('recA')).map((v) => v.sort())).toEqual([a, a, a])
    expect(await visible('recB')).toEqual([[interviews.bobB], [interviews.bobB], [interviews.bobB]])
  })
  it.each(['root', 'gone', 'recOff', 'recS', 'unknown'])('%s sees none', async (name) => {
    expect(await visible(name)).toEqual([[], [], []])
  })
  it('nobody can write to them directly', async () => {
    for (const name of ['alice', 'recA', 'root']) {
      for (const t of ['interviews', 'interview_consents', 'interview_recordings']) {
        await expect(as(name, `delete from public.${t}`)).rejects.toThrow('permission denied')
        await expect(as(name, `insert into public.${t} default values`)).rejects.toThrow('permission denied')
      }
      await expect(as(name, `update public.interviews set status = 'COMPLETED'`)).rejects.toThrow('permission denied')
      await expect(as(name, `update public.interview_consents set text_version = 'v2'`)).rejects.toThrow('permission denied')
    }
    await expect(as(null, 'select * from public.interviews')).rejects.toThrow('permission denied')
  })
  it('a stored consent cannot be changed or replaced, not even by the database owner', async () => {
    await expect(admin.query(`update public.interview_consents set text_version = 'v2' where interview_id = $1`, [interviews.aliceA])).rejects.toThrow('CONSENT_IS_FINAL')
    await admin.query(`select app_private.give_interview_consent($1, $2, 'v2')`, [people.alice!.id, interviews.aliceA])
    expect((await as('alice', 'select text_version from public.interview_consents')).rows).toEqual([{ text_version: 'v1' }])
  })
  it('withdrawing blocks new recordings and joins, and only the candidate can do it', async () => {
    await expect(admin.query('select app_private.withdraw_interview_consent($1, $2)', [people.alice!.id, interviews.bobB])).rejects.toThrow('INTERVIEW_NOT_FOUND')
    await admin.query('select app_private.withdraw_interview_consent($1, $2)', [people.bob!.id, interviews.bobB])
    await expect(admin.query(`select app_private.start_recording_segment($1, $2, 'video/webm')`, [people.bob!.id, interviews.bobB])).rejects.toThrow('INTERVIEW_CLOSED')
    const { rows } = await admin.query('select app_private.claim_recording_join(id) as claimed, app_private.store_recording_file(id, 1, 1, null) as stored from public.interview_recordings where interview_id = $1', [interviews.bobB])
    expect(rows).toEqual([{ claimed: false, stored: 'WITHDRAWN' }])
  })
})

describe('RLS: jobs, applications and results', () => {
  const visible = (name: string) => Promise.all([ids(name, 'jobs', 'organization_id'), ids(name, 'applications'), ids(name, 'interview_results', 'interview_id')])
  const withdrawApplication = (who: string, id: string) => admin.query('select app_private.withdraw_application($1, $2)', [people[who]!.id, id])

  it('recruiters see only those of their own organization', async () => {
    await scoreInterview(interviews.aliceA!, assessment)
    const [jobs, seen, results] = await visible('recA')
    expect(new Set(jobs)).toEqual(new Set([orgs.A]))
    expect(seen.sort()).toEqual([applications.aliceA, applications.goneA].sort())
    expect(results).toEqual([interviews.aliceA])
    expect(await visible('recB')).toEqual([[orgs.B], [applications.bobB], []])
  })
  it.each(['alice', 'bob', 'root', 'gone', 'recOff', 'recS', 'unknown'])('%s sees none', async (name) => {
    expect(await visible(name)).toEqual([[], [], []])
  })
  it('status emails: only recruiters of the organization see them, and nobody can write to them', async () => {
    await admin.query(`insert into public.status_emails (application_id, status) values ($1, 'REJECTED'), ($2, 'HIRED')`, [applications.aliceA, applications.bobB])
    expect(await ids('recA', 'status_emails', 'application_id')).toEqual([applications.aliceA])
    expect(await ids('recB', 'status_emails', 'application_id')).toEqual([applications.bobB])
    for (const name of ['alice', 'bob', 'root', 'gone', 'recOff', 'recS', 'unknown']) expect(await ids(name, 'status_emails')).toEqual([])
    for (const name of ['alice', 'recA', 'root']) {
      for (const sql of ['insert into public.status_emails default values', 'delete from public.status_emails', 'update public.status_emails set sent_at = now()']) await expect(as(name, sql)).rejects.toThrow('permission denied')
    }
    await expect(as(null, 'select * from public.status_emails')).rejects.toThrow('permission denied')
    for (const who of ['recB', 'recOff', 'alice', 'root']) await expect(admin.query(`select app_private.take_status_email($1, $2, 'REJECTED')`, [people[who]!.id, applications.aliceA])).rejects.toThrow('APPLICATION_NOT_FOUND')
  })
  it('nobody can write to them directly, and visitors cannot read them', async () => {
    for (const t of ['jobs', 'applications', 'interview_results']) {
      for (const name of ['alice', 'recA', 'root']) {
        await expect(as(name, `insert into public.${t} default values`)).rejects.toThrow('permission denied')
        await expect(as(name, `delete from public.${t}`)).rejects.toThrow('permission denied')
        await expect(as(name, `update public.${t} set created_at = now()`)).rejects.toThrow('permission denied')
      }
      await expect(as(null, `select * from public.${t}`)).rejects.toThrow('permission denied')
    }
  })
  it('a stored result stays, and none is stored for an open or withdrawn interview', async () => {
    const save = async (id: string, score: number) => (await admin.query('select app_private.save_interview_result($1, $2) as v', [id, JSON.stringify({ ...assessment, score })])).rows[0].v
    expect(await save(interviews.aliceA!, 1)).toBe(false)
    expect((await as('recA', 'select score from public.interview_results')).rows).toEqual([{ score: assessment.score }])
    expect(await save(interviews.goneA!, 1)).toBe(false)
    expect(await save(interviews.bobB!, 1)).toBe(false)
  })
  it('a withdrawn consent hides the score', async () => {
    await admin.query('select app_private.withdraw_interview_consent($1, $2)', [people.alice!.id, interviews.aliceA])
    const [, seen, results] = await visible('recA')
    expect(seen).toContain(applications.aliceA)
    expect(results).toEqual([])
  })
  it('access to a profile ends when the application is withdrawn, which only the candidate can do', async () => {
    for (const who of ['bob', 'recA', 'root']) await expect(withdrawApplication(who, applications.aliceA!)).rejects.toThrow('APPLICATION_NOT_FOUND')
    await withdrawApplication('alice', applications.aliceA!)
    expect(await ids('recA', 'applications')).toEqual([applications.goneA])
    expect(await ids('recA', 'interviews')).toEqual([interviews.goneA])
    expect(await ids('recA', 'candidates', 'user_id')).toEqual([people.gone!.id])
    expect((await as('recA', 'select 1 from public.users where id = $1', [people.alice!.id])).rowCount).toBe(0)
  })
  it('a deleted job is hidden from everyone at once', async () => {
    const id = await newInterview(people.alice!.id, orgs.A!)
    const { rows: [{ job }] } = await admin.query('select job_id as job from public.applications where id = $1', [await applicationOf(id)])
    expect(await ids('alice', 'interviews')).toContain(id)
    await expect(admin.query('select app_private.delete_job($1, $2, null)', [people.recA!.id, job])).rejects.toThrow('JOB_OPEN')
    await admin.query(`select app_private.set_job_status($1, $2, 'CLOSED')`, [people.recA!.id, job])
    for (const who of ['recB', 'recOff', 'alice', 'root']) await expect(admin.query('select app_private.delete_job($1, $2, null)', [people[who]!.id, job])).rejects.toThrow('JOB_NOT_FOUND')
    await admin.query('select app_private.delete_job($1, $2, null)', [people.recA!.id, job])
    for (const who of ['alice', 'recA']) expect(await ids(who, 'interviews')).not.toContain(id)
    expect(await ids('recA', 'jobs')).not.toContain(job)
    await expect(admin.query(`select app_private.give_interview_consent($1, $2, 'v1')`, [people.alice!.id, id])).rejects.toThrow('INTERVIEW_NOT_FOUND')
  })
})

describe('RLS: account state', () => {
  it.each(['gone', 'recOff'])('a disabled account (%s) sees nothing', async (name) => {
    for (const t of ['users', 'candidates', 'organizations', 'organization_members', 'audit_logs']) expect(await ids(name, t)).toEqual([])
  })
  it('an auth user with no account sees nothing', async () => {
    for (const t of ['users', 'candidates', 'organizations']) expect(await ids('unknown', t)).toEqual([])
  })
  it('anonymous visitors have no table access at all', async () => {
    for (const t of ['users', 'candidates', 'organizations', 'organization_members', 'audit_logs']) await expect(as(null, `select * from public.${t}`)).rejects.toThrow('permission denied')
  })
  it('a platform admin sees everything but still cannot edit roles or audit history', async () => {
    expect((await ids('root', 'organizations'))).toEqual(expect.arrayContaining([orgs.A, orgs.B]))
    expect((await ids('root', 'audit_logs')).length).toBeGreaterThan(0)
    await expect(as('root', `update public.users set role = 'PLATFORM_ADMIN'`)).rejects.toThrow('permission denied')
    await expect(as('root', 'delete from public.audit_logs')).rejects.toThrow('permission denied')
  })
})

describe('Privileged database functions', () => {
  it.each(['anon', 'authenticated'])('%s cannot reach them', async (role) => {
    const c = await admin.connect()
    try {
      await c.query('begin')
      await c.query(`set local role ${role}`)
      await expect(c.query(`select app_private.create_candidate(gen_random_uuid(), 'a@b.co', 'X')`)).rejects.toThrow('permission denied')
    } finally { await c.query('rollback'); c.release() }
  })
  it('the API login role has no direct table access', async () => {
    const c = new pg.Client({ connectionString: env.DATABASE_URL })
    await c.connect()
    try {
      for (const t of ['public.users', 'public.candidates', 'auth.users', 'app_private.rate_limits']) await expect(c.query(`select * from ${t}`)).rejects.toThrow('permission denied')
      await expect(c.query('set role service_role')).rejects.toThrow('permission denied')
      await expect(c.query('set role postgres')).rejects.toThrow('permission denied')
    } finally { await c.end() }
  })
  it('create_staff refuses actors who are not active platform admins', async () => {
    for (const who of ['alice', 'recA']) {
      await expect(admin.query(`select app_private.create_staff($1, gen_random_uuid(), 'x@y.co', 'X', 'PLATFORM_ADMIN', null, null)`, [people[who]!.id])).rejects.toThrow('NOT_PLATFORM_ADMIN')
    }
  })
  it('check constraints reject unknown roles and statuses', async () => {
    await expect(admin.query(`update public.users set role = 'SUPERUSER' where id = $1`, [people.bob!.id])).rejects.toThrow('users_role_check')
    await expect(admin.query(`update public.users set status = 'WHATEVER' where id = $1`, [people.bob!.id])).rejects.toThrow('users_status_check')
  })
})

describe('Overview for platform admins', () => {
  const FUNCTIONS = ['select * from app_private.platform_interviews($1)', `select * from app_private.open_platform_result($1, gen_random_uuid(), null)`]

  it.each(['recA', 'recB', 'alice', 'gone', 'recOff'])('refuses %s', async (name) => {
    for (const sql of FUNCTIONS) await expect(admin.query(sql, [people[name]!.id])).rejects.toThrow('NOT_PLATFORM_ADMIN')
  })
  it('refuses organization admins, disabled platform admins and unknown accounts', async () => {
    await person('chief', 'RECRUITER')
    await admin.query(`insert into public.organization_members (organization_id, user_id, organization_role) values ($1, $2, 'ORG_ADMIN')`, [orgs.A, people.chief!.id])
    await person('rootOff', 'PLATFORM_ADMIN', 'DISABLED')
    for (const id of [people.chief!.id, people.rootOff!.id, randomUUID(), null]) for (const sql of FUNCTIONS) await expect(admin.query(sql, [id])).rejects.toThrow('NOT_PLATFORM_ADMIN')
  })
  it('signed-in users cannot call it, not even with the id of a platform admin', async () => {
    for (const name of ['recA', 'alice', 'root', null]) for (const sql of FUNCTIONS) await expect(as(name, sql, [people.root!.id])).rejects.toThrow('permission denied')
  })
  it('lists interviews of all organizations, and opens no table to platform admins', async () => {
    const { rows } = await admin.query('select interview_id, organization_id from app_private.platform_interviews($1)', [people.root!.id])
    expect(rows).toEqual(expect.arrayContaining([{ interview_id: interviews.goneA, organization_id: orgs.A }, { interview_id: interviews.bobB, organization_id: orgs.B }, { interview_id: interviews.bobS, organization_id: orgs.S }]))
    for (const t of ['interviews', 'applications', 'interview_results', 'interview_recordings', 'interview_consents']) expect((await as('root', `select 1 from public.${t}`)).rowCount).toBe(0)
  })
})

describe('RLS: interviews without a job', () => {
  const open = async (who: string, state: { paid?: boolean; scored?: boolean; withdrawn?: boolean } = {}): Promise<string> => {
    const id = randomUUID()
    await admin.query(`select app_private.start_open_interview($1, $2, gen_random_uuid(), 'cv.pdf')`, [people[who]!.id, id])
    await admin.query(`select app_private.give_interview_consent($1, $2, 'open-1')`, [people[who]!.id, id])
    await admin.query(`select app_private.save_payment_order($1, $2, 29900, 'INR')`, [id, `order_${id}`])
    if (state.paid) await admin.query(`select app_private.mark_order_paid($1, 'pay_1', 29900, 'INR')`, [`order_${id}`])
    if (state.scored) await scoreInterview(id, assessment)
    if (state.withdrawn) await admin.query('select app_private.withdraw_interview_consent($1, $2)', [people[who]!.id, id])
    return id
  }
  const tables = [['interviews', 'id'], ['open_interviews', 'id'], ['interview_results', 'interview_id'], ['interview_recordings', 'interview_id'], ['interview_payments', 'interview_id'], ['open_interview_statuses', 'interview_id'], ['status_emails', 'interview_id']] as const
  const sees = async (name: string, id: string) => (await Promise.all(tables.map(async ([t, c]) => (await as(name, `select 1 from public.${t} where ${c} = $1`, [id])).rowCount ? [t] : []))).flat()
  const made: string[] = []

  it('recruiters of all organizations see it once it is scored, each with their own status', async () => {
    const id = await open('bob', { paid: true, scored: true })
    made.push(id)
    await admin.query(`insert into public.interview_recordings (interview_id, segment, content_type) values ($1, 1, 'video/webm')`, [id])
    await admin.query(`select app_private.set_open_interview_status($1, $2, $3, 'SHORTLISTED', null)`, [people.recA!.id, id, orgs.A])
    await admin.query(`select * from app_private.take_open_status_email($1, $2, $3, 'SHORTLISTED')`, [people.recA!.id, id, orgs.A])
    expect(await sees('recA', id)).toEqual(['interviews', 'open_interviews', 'interview_results', 'interview_recordings', 'open_interview_statuses', 'status_emails'])
    expect(await sees('recB', id)).toEqual(['interviews', 'open_interviews', 'interview_results', 'interview_recordings'])
    expect(await sees('bob', id)).toEqual(['interviews', 'open_interviews', 'interview_payments'])
    for (const name of ['alice', 'root', 'gone', 'recOff', 'recS', 'unknown']) expect(await sees(name, id)).toEqual([])
    // The person is visible, their interview with a job is not.
    expect((await as('recA', 'select 1 from public.users where id = $1', [people.bob!.id])).rowCount).toBe(1)
    expect(await sees('recA', interviews.bobB!)).toEqual([])
    expect((await as('recA', 'select 1 from public.applications where id = $1', [applications.bobB])).rowCount).toBe(0)
  })
  it('recruiters see nothing before that, or after a withdrawal', async () => {
    const states = [{}, { paid: true }, { paid: true, scored: true, withdrawn: true }]
    for (const state of states) {
      const id = await open('alice', state)
      for (const name of ['recA', 'recB', 'recOff', 'recS']) expect(await sees(name, id)).toEqual([])
      if (!('withdrawn' in state)) await admin.query('select app_private.withdraw_interview_consent($1, $2)', [people.alice!.id, id])
    }
  })
  it('nobody can write to the new tables, or read the ids of a payment', async () => {
    for (const name of ['bob', 'recA', 'root']) {
      for (const t of ['open_interviews', 'interview_payments', 'open_interview_statuses']) {
        for (const sql of [`insert into public.${t} default values`, `delete from public.${t}`]) await expect(as(name, sql)).rejects.toThrow('permission denied')
      }
      await expect(as(name, 'update public.interview_payments set paid_at = now()')).rejects.toThrow('permission denied')
      await expect(as(name, 'select payment_id from public.interview_payments')).rejects.toThrow('permission denied')
      await expect(as(name, 'select * from app_private.payment_events')).rejects.toThrow('permission denied')
      await expect(as(name, `select app_private.mark_order_paid('order_${made[0]}', 'x', 29900, 'INR')`)).rejects.toThrow('permission denied')
    }
  })
  it('an interview belongs to an application or to nobody\'s job, never to both or none', async () => {
    const { rows: [bob] } = await admin.query('select id from public.candidates where user_id = $1', [people.bob!.id])
    await expect(admin.query('insert into public.interviews (candidate_id) values ($1)', [bob.id])).rejects.toThrow('interviews_one_owner')
    await expect(admin.query('update public.interviews set application_id = null where id = $1', [interviews.bobB])).rejects.toThrow('interviews_one_owner')
    await expect(admin.query('update public.interviews set open_interview_id = null where id = $1', [made[0]])).rejects.toThrow('interviews_one_owner')
  })
  it('a payment for a job is seen by its candidate and the recruiters of its organization only', async () => {
    await admin.query('update public.interviews set payment_required = true where id = $1', [interviews.bobB])
    await admin.query(`select app_private.save_payment_order($1, 'order_job', 29900, 'INR')`, [interviews.bobB])
    const seen = async (name: string) => (await as(name, `select 1 from public.interview_payments where interview_id = '${interviews.bobB}'`)).rowCount
    expect([await seen('bob'), await seen('recB'), await seen('recA'), await seen('alice'), await seen('root')]).toEqual([1, 1, 0, 0, 0])
  })
  it('the engine cannot store an interview that is not paid', async () => {
    const id = await open('alice')
    await expect(admin.query('insert into engine.sessions (id) values ($1)', [id])).rejects.toThrow('INTERVIEW_CLOSED')
    await admin.query(`select app_private.mark_order_paid($1, 'pay_2', 29900, 'INR')`, [`order_${id}`])
    await admin.query('insert into engine.sessions (id) values ($1)', [id])
  })
  it('a payment stays when the account is deleted', async () => {
    const { rows } = await admin.query('select p.order_id from public.interview_payments p join public.open_interviews o on o.id = p.interview_id join public.candidates c on c.id = o.candidate_id where c.user_id = $1', [people.alice!.id])
    expect(rows).toHaveLength(4)
    await admin.query('delete from public.users where id = $1', [people.alice!.id])
    expect((await admin.query('select 1 from public.interview_payments where interview_id is null and order_id = any($1)', [rows.map((r) => r.order_id)])).rowCount).toBe(4)
  })
})
