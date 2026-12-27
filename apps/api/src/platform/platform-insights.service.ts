import { Injectable } from '@nestjs/common'
import type { AuditEvent, AuditGroup, AuditPage, InterviewStats, InterviewStatus, PlatformAnalytics, PlatformJobPage, PlatformOverview, PlatformPeoplePage, PlatformPerson, ScoreRanges, WeekCount } from '@app/contracts'
import { forbidden } from '../common/errors.js'
import type { AuthUser, Caller } from '../common/request.js'
import { DatabaseService, only, type Query } from '../database/database.service.js'
import type { AuditFilter, JobFilter, PeopleFilter } from './platform.schemas.js'

const PAGE_SIZE = 25
const WEEKS = 12
const MONTHS = 12
const INDIA = `at time zone 'Asia/Kolkata'`

interface EventRow {
  id: string; action: string; actor_name: string | null; actor_email: string | null; target_name: string | null; target_email: string | null; organization_name: string | null
  from: string | null; to: string | null; title: string | null; ip: string | null; created_at: Date
}
/** Fixed text, never from a request. */
const OPENED = `l.action ~ '_(opened|listed)$'`
const GROUPS: Record<AuditGroup, string> = { ACCOUNT: `l.action like 'auth.%'`, ACCESS: OPENED, CHANGES: `not ${OPENED} and l.action not like 'auth.%'` }
const LOG = `from public.audit_logs l left join public.users a on a.id = l.actor_user_id left join public.users t on t.id = l.target_user_id`

const toError = (code: string): Error => code === 'NOT_PLATFORM_ADMIN' ? forbidden() : new Error(code)
const person = (fullName: string | null, email: string | null) => fullName !== null && email !== null ? { fullName, email } : null

/** Numbers and lists for platform admins. The database functions and Row Level Security check the role again. */
@Injectable()
export class PlatformInsightsService {
  constructor(private readonly db: DatabaseService) {}

  async overview(actor: AuthUser): Promise<PlatformOverview> {
    const [jobs, interviews, own] = await Promise.all([
      this.db.system<{ open: number; total: number }>(`select (count(*) filter (where status = 'OPEN'))::integer as open, count(*)::integer as total from app_private.platform_jobs($1)`, [actor.id], toError),
      this.stats(actor, null),
      this.db.asUser(actor, async (query) => ({
        organizations: only(await query<{ active: number; total: number }>(`select (count(*) filter (where status = 'ACTIVE'))::integer as active, count(*)::integer as total from public.organizations`)),
        people: only(await query<{ recruiters: number; candidates: number }>(
          `select (count(*) filter (where role = 'RECRUITER'))::integer as recruiters, (count(*) filter (where role = 'CANDIDATE'))::integer as candidates from public.users`)),
        growth: await query<{ month: string; total: number }>(
          `select to_char(m, 'YYYY-MM') as month, (select count(*)::integer from public.organizations o where o.created_at ${INDIA} < m + interval '1 month') as total
           from generate_series(date_trunc('month', now() ${INDIA}) - interval '${MONTHS - 1} months', date_trunc('month', now() ${INDIA}), '1 month') m order by m`),
        events: await this.events(query, GROUPS.CHANGES, '', 8, 0),
      })),
    ])
    return { organizations: own.organizations, ...own.people, jobs: only(jobs), interviews, growth: own.growth, events: own.events }
  }

  async analytics(actor: AuthUser, organizationId: string | null): Promise<PlatformAnalytics> {
    const [stats, names, rows] = await Promise.all([
      this.stats(actor, organizationId),
      this.db.asUser(actor, (q) => q<{ id: string; name: string }>('select id, name from public.organizations order by lower(name)')),
      this.db.system<Omit<PlatformAnalytics['organizations'][number], 'name'>>(
        `select organization_id as id, count(interview_id)::integer as interviews, (count(*) filter (where status = 'PENDING'))::integer as pending,
           (count(*) filter (where status = 'IN_PROGRESS'))::integer as "inProgress", (count(*) filter (where status = 'COMPLETED'))::integer as completed,
           count(score)::integer as scored, avg(score) filter (where finished) as average
         from app_private.platform_interviews($1) group by 1`, [actor.id], toError),
    ])
    const found = new Map(rows.map((r) => [r.id, r]))
    return {
      stats,
      organizations: [...names, { id: null, name: null }].map((o) => ({ interviews: 0, pending: 0, inProgress: 0, completed: 0, scored: 0, average: null, ...found.get(o.id), ...o })),
    }
  }

  async people(actor: AuthUser, { role, status, organizationId, search, page }: PeopleFilter, { ip }: Caller): Promise<PlatformPeoplePage> {
    // Without an entry there is no answer. The search is left out, because it can be a name.
    if (role === 'CANDIDATE') await this.db.system('select app_private.write_audit($1, $2, null, $3, $4)', ['platform.candidates_listed', actor.id, ip, { page: String(page) }])
    const { total, rows } = await this.db.asUser(actor, async (query) => {
      const where = `where u.role = $1 and ($2::text is null or u.status = $2)
        and ($3::uuid is null or exists (select 1 from public.organization_members m where m.user_id = u.id and m.organization_id = $3))
        and ($4 = '' or position(lower($4) in lower(u.full_name)) > 0 or position(lower($4) in u.email) > 0)`
      const values = [role, status, organizationId, search]
      return {
        ...only(await query<{ total: number }>(`select count(*)::integer as total from public.users u ${where}`, values)),
        rows: await query<Omit<PlatformPerson, 'createdAt' | 'applications' | 'interviews'> & { created_at: Date; candidate_id: string | null }>(
          `select u.id, u.full_name as "fullName", u.email, u.role, u.status, u.created_at, c.id as candidate_id,
             (select coalesce(json_agg(json_build_object('id', o.id, 'name', o.name, 'organizationRole', m.organization_role) order by o.name), '[]')
              from public.organization_members m join public.organizations o on o.id = m.organization_id where m.user_id = u.id) as organizations
           from public.users u left join public.candidates c on c.user_id = u.id ${where} order by u.created_at desc, u.id limit $5 offset $6`, [...values, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      }
    })
    const candidates = rows.flatMap((r) => r.candidate_id ?? [])
    const numbers = candidates.length === 0 ? [] : await this.db.system<{ candidate_id: string; applications: number; interviews: number }>(
      `select candidate_id, (count(*) filter (where type = 'JOB'))::integer as applications, count(interview_id)::integer as interviews
       from app_private.platform_interviews($1) where candidate_id = any($2) group by 1`, [actor.id, candidates], toError)
    const found = new Map(numbers.map((n) => [n.candidate_id, n]))
    return {
      total, page, pageSize: PAGE_SIZE,
      entries: rows.map(({ created_at, candidate_id, ...r }) => {
        const n = found.get(candidate_id ?? '')
        return { ...r, createdAt: created_at.toISOString(), applications: n?.applications ?? 0, interviews: n?.interviews ?? 0 }
      }),
    }
  }

  async jobs(actor: AuthUser, { status, organizationId, search, page }: JobFilter): Promise<PlatformJobPage> {
    const from = `from app_private.platform_jobs($1) where ($2::text is null or status = $2) and ($3::uuid is null or organization_id = $3) and ($4 = '' or position(lower($4) in lower(title)) > 0)`
    const values = [actor.id, status, organizationId, search]
    const [count, rows] = await Promise.all([
      this.db.system<{ total: number }>(`select count(*)::integer as total ${from}`, values, toError),
      this.db.system<{ id: string; title: string; organization_id: string; organization_name: string; status: 'OPEN' | 'CLOSED'; skills: string[]; applicants: number; completed: number; created_at: Date }>(
        `select * ${from} order by created_at desc, id limit $5 offset $6`, [...values, PAGE_SIZE, (page - 1) * PAGE_SIZE], toError),
    ])
    return {
      ...only(count), page, pageSize: PAGE_SIZE,
      entries: rows.map((r) => ({
        id: r.id, title: r.title, organization: { id: r.organization_id, name: r.organization_name }, status: r.status, skills: r.skills,
        applicants: r.applicants, completed: r.completed, createdAt: r.created_at.toISOString(),
      })),
    }
  }

  async audit(actor: AuthUser, { group, search, page }: AuditFilter): Promise<AuditPage> {
    const where = group === null ? 'true' : GROUPS[group]
    return this.db.asUser(actor, async (query) => ({
      ...only(await query<{ total: number }>(`select count(*)::integer as total ${LOG} where ${where} and ${this.matches}`, [search])),
      entries: await this.events(query, where, search, PAGE_SIZE, (page - 1) * PAGE_SIZE), page, pageSize: PAGE_SIZE,
    }))
  }

  private readonly matches = `($1 = '' or exists (select 1 from unnest(array[a.full_name, a.email, t.full_name, t.email]) x where position(lower($1) in lower(x)) > 0))`

  /** `where` is fixed text from this file. */
  private async events(query: Query, where: string, search: string, limit: number, offset: number): Promise<AuditEvent[]> {
    const rows = await query<EventRow>(
      `select l.id::text as id, l.action, a.full_name as actor_name, a.email as actor_email, t.full_name as target_name, t.email as target_email, l.metadata ->> 'from' as "from", l.metadata ->> 'to' as "to",
         l.metadata ->> 'title' as title, host(l.ip) as ip, l.created_at, (select o.name from public.organizations o where o.id::text = l.metadata ->> 'organizationId') as organization_name
       ${LOG} where ${where} and ${this.matches} order by l.id desc limit $2 offset $3`, [search, limit, offset])
    return rows.map((r) => ({
      id: r.id, action: r.action, actor: person(r.actor_name, r.actor_email), target: person(r.target_name, r.target_email), organizationName: r.organization_name,
      from: r.from, to: r.to, title: r.title, ip: r.ip, at: r.created_at.toISOString(),
    }))
  }

  private async stats(actor: AuthUser, organizationId: string | null): Promise<InterviewStats> {
    const entries = `with e as materialized (select * from app_private.platform_interviews($1) where interview_id is not null and ($2::uuid is null or organization_id = $2))`
    const [totals, weeks] = await Promise.all([
      this.db.system<Record<InterviewStatus, number> & { scored: number; count: number; average: number | null; ranges: ScoreRanges }>(
        `${entries} select ${(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'WITHDRAWN'] as const).map((s) => `(count(*) filter (where status = '${s}'))::integer as "${s}"`).join(', ')},
           count(score)::integer as scored, (count(*) filter (where finished))::integer as count, avg(score) filter (where finished) as average,
           array[${[0, 1, 2, 3, 4].map((n) => `(count(*) filter (where finished and least(floor(score / 20), 4) = ${n}))::integer`).join(', ')}] as ranges from e`, [actor.id, organizationId], toError),
      this.db.system<WeekCount>(
        `${entries} select to_char(w, 'YYYY-MM-DD') as start,
           (select count(*)::integer from e where date_trunc('week', e.created_at ${INDIA}) = w) as created,
           (select count(*)::integer from e where date_trunc('week', e.completed_at ${INDIA}) = w and e.status = 'COMPLETED') as completed
         from generate_series(date_trunc('week', now() ${INDIA}) - interval '${WEEKS - 1} weeks', date_trunc('week', now() ${INDIA}), '1 week') w order by w`, [actor.id, organizationId], toError),
    ])
    const { scored, count, average, ranges, ...statuses } = only(totals)
    return { statuses, scored, scores: { count, average, ranges }, weeks }
  }
}
