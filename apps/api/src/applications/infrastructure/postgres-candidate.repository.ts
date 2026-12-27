import { type CandidatePage, type CandidateSort, type InterviewStatus, type Level, type RecruiterActivity, type RecruiterOverview, type ScoreRanges, type Stage, STAGES, type ApplicationStatus } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { CandidateFilter, CandidateRepository } from '../application/ports.js'
import { progressOf } from '../domain/progress.js'

const PAGE_SIZE = 25

interface EntryRow {
  id: string; full_name: string; email: string; job_id: string; title: string; resume_name: string; stage: Stage; status: ApplicationStatus
  interview_status: InterviewStatus | null; unpaid: boolean | null; no_answers: boolean | null; score: number | null; level_reached: Level | null; finished: boolean | null
  created_at: Date; completed_at: Date | null
}

/** The status of a recruiter comes first. Only new applications are told apart by their interview. */
const STAGE = `case when a.status <> 'NEW' then a.status when i.status = 'IN_PROGRESS' then 'INTERVIEW' when i.status = 'COMPLETED' then 'REVIEW' else 'APPLIED' end`
/** Row Level Security leaves out other organizations, withdrawn applications and deleted jobs. */
const FROM = `from public.applications a
  join public.jobs j on j.id = a.job_id
  join public.candidates c on c.id = a.candidate_id
  join public.users u on u.id = c.user_id
  left join public.interviews i on i.application_id = a.id
  left join public.interview_results r on r.interview_id = i.id
  left join public.interview_payments m on m.interview_id = i.id`
/** Fixed text, never from a request. */
const ORDER: Record<CandidateSort, string> = {
  newest: 'created_at desc, id', oldest: 'created_at, id', name: 'lower(full_name), created_at, id',
  score: 'finished desc nulls last, score desc nulls last, created_at, id',
}
const none = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>

export class PostgresCandidateRepository implements CandidateRepository {
  constructor(private readonly db: DatabaseService) {}

  async search(actor: Actor, { search, jobId, stage, interview, scored, sort, page }: CandidateFilter): Promise<CandidatePage> {
    const found = `with found as (
      select a.id, u.full_name, u.email, a.job_id, j.title, a.resume_name, ${STAGE} as stage, a.status, i.id as interview_id, i.status as interview_status, i.payment_required and m.paid_at is null as unpaid,
        r.score, r.level_reached, r.finished, a.created_at, i.completed_at
      ${FROM}
      where ($1 = '' or position(lower($1) in lower(u.full_name)) > 0 or position(lower($1) in u.email) > 0)
        and ($2::uuid is null or a.job_id = $2) and (not $3::boolean or r.score is not null))`
    const values = [search, jobId, scored]
    return this.db.asUser(actor, async (query) => {
      const groups = await query<{ stage: Stage; interview: InterviewStatus | null; n: number }>(`${found} select stage, interview_status as interview, count(*)::integer as n from found group by 1, 2`, values)
      const rows = await query<EntryRow>(
        `${found}, shown as (
           select *, row_number() over (order by ${ORDER[sort]}) as place from found
           where ($4::text is null or stage = $4) and ($5::text is null or interview_status = $5)
           order by place limit $6 offset $7)
         select s.*, p.no_answers from shown s left join lateral authz.interview_processing(s.interview_id) p on true order by s.place`,
        [...values, stage, interview, PAGE_SIZE, (page - 1) * PAGE_SIZE])
      const stages = none(STAGES)
      const interviews = none<InterviewStatus>(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'WITHDRAWN'])
      let total = 0
      for (const g of groups) {
        const inStage = stage === null || g.stage === stage
        const inInterview = interview === null || g.interview === interview
        if (inInterview) stages[g.stage] += g.n
        if (inStage && g.interview !== null) interviews[g.interview] += g.n
        if (inStage && inInterview) total += g.n
      }
      return {
        stages, interviews, total, page, pageSize: PAGE_SIZE,
        entries: rows.map((r) => ({
          id: r.id, fullName: r.full_name, email: r.email, job: { id: r.job_id, title: r.title }, resumeName: r.resume_name, stage: r.stage, status: r.status,
          progress: progressOf(r.interview_status, r.finished === null ? null : { finished: r.finished }, r.no_answers ?? false, r.unpaid ?? false),
          score: r.score, levelReached: r.level_reached, appliedAt: r.created_at.toISOString(), completedAt: r.completed_at?.toISOString() ?? null,
        })),
      }
    })
  }

  async overview(actor: Actor): Promise<RecruiterOverview> {
    return this.db.asUser(actor, async (query) => {
      const jobs = only(await query<{ open: number; total: number }>(`select (count(*) filter (where status = 'OPEN'))::integer as open, count(*)::integer as total from public.jobs`))
      const totals = only(await query<{ candidates: number; completed: number; count: number; average: number | null; ranges: ScoreRanges }>(
        `select count(distinct a.candidate_id)::integer as candidates, (count(*) filter (where i.status = 'COMPLETED'))::integer as completed,
           (count(*) filter (where r.finished))::integer as count, avg(r.score) filter (where r.finished) as average,
           array[${[0, 1, 2, 3, 4].map((n) => `(count(*) filter (where r.finished and least(floor(r.score / 20), 4) = ${n}))::integer`).join(', ')}] as ranges
         ${FROM}`))
      const groups = await query<{ stage: Stage; n: number }>(`select ${STAGE} as stage, count(*)::integer as n ${FROM} group by 1`)
      const waiting = await query<{ id: string; full_name: string; title: string; created_at: Date }>(
        `select a.id, u.full_name, j.title, a.created_at ${FROM} where a.status = 'NEW' and i.status = 'PENDING' order by a.created_at desc, a.id limit 5`)
      const activity = await query<{ kind: RecruiterActivity['kind']; id: string; full_name: string; title: string; status: ApplicationStatus; at: Date }>(
        `select e.kind, a.id, u.full_name, j.title, a.status, e.at ${FROM}
         cross join lateral (values ('APPLIED', a.created_at), ('COMPLETED', case when i.status = 'COMPLETED' then i.completed_at end), ('STATUS', a.status_changed_at)) e (kind, at)
         where e.at is not null order by e.at desc, a.id limit 8`)
      const { count, average, ranges } = totals
      return {
        jobs, candidates: totals.candidates, completed: totals.completed, scores: { count, average, ranges },
        stages: { ...none(STAGES), ...Object.fromEntries(groups.map((g) => [g.stage, g.n])) },
        notStarted: waiting.map((w) => ({ applicationId: w.id, fullName: w.full_name, jobTitle: w.title, appliedAt: w.created_at.toISOString() })),
        activity: activity.map((e) => ({ kind: e.kind, applicationId: e.id, fullName: e.full_name, jobTitle: e.title, status: e.status, at: e.at.toISOString() })),
      }
    })
  }
}
