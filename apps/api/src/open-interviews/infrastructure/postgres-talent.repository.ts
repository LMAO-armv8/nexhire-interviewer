import type { ApplicationStatus, EmailStatus, Level, TalentDetails, TalentPage, TalentStatus } from '@app/contracts'
import { type ResultColumns, toResult } from '../../applications/infrastructure/result.js'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { TalentRepository } from '../application/ports.js'
import { OpenInterviewError, type OpenInterviewErrorCode } from '../domain/errors.js'

const PAGE_SIZE = 50

interface PersonRow { id: string; full_name: string; profile_data: { headline?: string; location?: string }; completed_at: Date }
interface EntryRow extends PersonRow { skills: string[]; score: number; level_reached: Level | null; finished: boolean; statuses: TalentStatus[] }
interface DetailsRow extends PersonRow, ResultColumns {
  email: string; phone: string | null; resume_id: string; resume_name: string
  /** Times are in milliseconds. */
  decisions: (TalentStatus & { by: string | null; at: number | null; emails: { status: EmailStatus; sentAt: number | null }[] })[]
}
const time = (ms: number | null) => ms === null ? null : new Date(ms).toISOString()

/** Row Level Security shows open interviews only when they are scored, and only the organizations of the recruiter. */
const FROM = `from public.interviews i
  join public.open_interviews w on w.id = i.open_interview_id
  join public.interview_results r on r.interview_id = i.id
  join public.candidates c on c.id = i.candidate_id
  join public.users u on u.id = c.user_id`
const STATUSES = 'public.organizations o left join public.open_interview_statuses s on s.organization_id = o.id and s.interview_id = i.id'

export class PostgresTalentRepository implements TalentRepository {
  constructor(private readonly db: DatabaseService) {}

  async list(actor: Actor, skill: string, page: number): Promise<TalentPage> {
    const matches = `where ($1 = '' or exists (select 1 from jsonb_array_elements(r.questions) q where position(lower($1) in lower(q ->> 'skill')) > 0))`
    return this.db.asUser(actor, async (query) => {
      const { total } = only(await query<{ total: number }>(`select count(*)::integer as total ${FROM} ${matches}`, [skill]))
      const rows = await query<EntryRow>(
        `select i.id, u.full_name, c.profile_data, i.completed_at, r.score, r.level_reached, r.finished,
           (select array_agg(x.skill order by x.first) from (
             select e.q ->> 'skill' as skill, min(e.n) as first from jsonb_array_elements(r.questions) with ordinality e (q, n) group by 1) x) as skills,
           (select coalesce(json_agg(json_build_object('organizationId', o.id, 'organizationName', o.name, 'status', coalesce(s.status, 'NEW')) order by o.name), '[]') from ${STATUSES}) as statuses
         ${FROM} ${matches} order by i.completed_at desc, i.id limit $2 offset $3`, [skill, PAGE_SIZE, (page - 1) * PAGE_SIZE])
      return {
        total, page, pageSize: PAGE_SIZE,
        entries: rows.map((r) => ({
          id: r.id, fullName: r.full_name, headline: r.profile_data.headline ?? '', location: r.profile_data.location ?? '', completedAt: r.completed_at.toISOString(),
          skills: r.skills, score: r.score, levelReached: r.level_reached, finished: r.finished, statuses: r.statuses,
        })),
      }
    })
  }

  async find(actor: Actor, interviewId: string): Promise<(TalentDetails & { resumeId: string }) | null> {
    const [r] = await this.db.asUser(actor, (query) => query<DetailsRow>(
      `select i.id, u.full_name, u.email, c.phone, c.profile_data, i.completed_at, w.resume_id, w.resume_name,
         r.score, r.points, r.max_points, r.level_reached, r.finished, r.questions,
         (select coalesce(json_agg(json_build_object(
            'organizationId', o.id, 'organizationName', o.name, 'status', coalesce(s.status, 'NEW'), 'by', b.full_name, 'at', extract(epoch from s.changed_at) * 1000,
            'emails', (select coalesce(json_agg(json_build_object('status', e.status, 'sentAt', extract(epoch from e.sent_at) * 1000)), '[]')
              from public.status_emails e where e.interview_id = i.id and e.organization_id = o.id and e.requested_at >= s.changed_at)) order by o.name), '[]')
          from ${STATUSES} left join public.users b on b.id = s.changed_by) as decisions
       ${FROM} where i.id = $1`, [interviewId]))
    if (!r) return null
    return {
      id: r.id, resumeId: r.resume_id, resumeName: r.resume_name, completedAt: r.completed_at.toISOString(), result: toResult(r),
      candidate: { fullName: r.full_name, email: r.email, phone: r.phone, headline: r.profile_data.headline ?? '', location: r.profile_data.location ?? '' },
      decisions: r.decisions.map(({ by, at, emails, ...d }) => {
        const changed = time(at)
        return { ...d, statusChange: changed === null ? null : { by, at: changed }, emails: emails.map((e) => ({ status: e.status, sentAt: time(e.sentAt) })) }
      }),
    }
  }

  async setStatus(actor: Actor, interviewId: string, organizationId: string, status: ApplicationStatus, ip: string | null): Promise<void> {
    await this.call('select app_private.set_open_interview_status($1, $2, $3, $4, $5)', [actor.id, interviewId, organizationId, status, ip])
  }

  async takeStatusEmail(actor: Actor, interviewId: string, organizationId: string, status: ApplicationStatus): ReturnType<TalentRepository['takeStatusEmail']> {
    const [r] = await this.call<{ id: string; recipient: string; reply_to: string | null; candidate_name: string; organization_name: string }>(
      'select * from app_private.take_open_status_email($1, $2, $3, $4)', [actor.id, interviewId, organizationId, status])
    return r ? { id: r.id, to: r.recipient, replyTo: r.reply_to, candidateName: r.candidate_name, organizationName: r.organization_name } : null
  }

  async finishStatusEmail(emailId: string, sent: boolean): Promise<void> {
    await this.call('select app_private.finish_status_email($1, $2)', [emailId, sent])
  }

  async logResumeOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void> {
    await this.call('select app_private.write_audit($1, $2, $3, $4, $5)', ['open_interview.resume_opened', actor.id, null, ip, { interviewId }])
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new OpenInterviewError(code as OpenInterviewErrorCode))
  }
}
