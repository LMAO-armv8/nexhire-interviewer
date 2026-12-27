import { type ApplicantPage, type ApplicationDetails, type ApplicationStatus, type InterviewStatus, type Level } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { ApplicationRepository, OwnApplicationRecord, StatusEmailOrder } from '../application/ports.js'
import { ApplicationError, type ApplicationErrorCode } from '../domain/errors.js'
import { progressOf } from '../domain/progress.js'
import { toResult } from './result.js'

const PAGE_SIZE = 50

interface OwnRow {
  id: string; job_id: string; job_title: string; organization_name: string; created_at: Date; status: ApplicationStatus
  withdrawn_at: Date | null; files_deleted_at: Date | null; interview_id: string | null; interview_status: InterviewStatus | null
  payment_required: boolean | null; paid_at: Date | null; refunded_at: Date | null
}
/** The result columns are all empty when there is no result. */
interface ResultRow { interview_status: InterviewStatus | null; unpaid: boolean | null; no_answers: boolean | null; score: number | null; level_reached: Level | null; finished: boolean | null }
interface ApplicantRow extends ResultRow { id: string; rank: string | null; full_name: string; created_at: Date; status: ApplicationStatus }
interface DetailsRow extends ResultRow {
  id: string; job_id: string; title: string; organization_name: string; full_name: string; email: string; phone: string | null
  profile_data: { headline?: string; location?: string }; created_at: Date; resume_name: string; status: ApplicationStatus
  emails: { status: ApplicationStatus; sentAt: number | null }[]
  changed_by: string | null; status_changed_at: Date | null; interview_id: string | null
  points: number | null; max_points: number | null; questions: unknown; can_score: boolean | null; notes: string[] | null
}

const progress = (r: ResultRow) => progressOf(r.interview_status, r.finished === null ? null : { finished: r.finished }, r.no_answers ?? false, r.unpaid ?? false)

export class PostgresApplicationRepository implements ApplicationRepository {
  constructor(private readonly db: DatabaseService) {}

  async add(actor: Actor, jobId: string, applicationId: string, resumeName: string): Promise<string> {
    return only(await this.call<{ v: string }>('select app_private.apply_to_job($1, $2, $3, $4) as v', [actor.id, jobId, applicationId, resumeName])).v
  }

  async own(actor: Actor): Promise<OwnApplicationRecord[]> {
    return (await this.call<OwnRow>('select * from app_private.list_own_applications($1)', [actor.id])).map((r) => ({
      id: r.id, jobId: r.job_id, jobTitle: r.job_title, organizationName: r.organization_name, createdAt: r.created_at, status: r.status,
      withdrawnAt: r.withdrawn_at, filesDeletedAt: r.files_deleted_at,
      interview: r.interview_id !== null && r.interview_status !== null ? {
        id: r.interview_id, status: r.interview_status, payment: r.payment_required ? { paid: r.paid_at !== null, refunded: r.refunded_at !== null } : null,
      } : null,
    }))
  }

  async withdraw(actor: Actor, applicationId: string): Promise<void> {
    await this.call('select app_private.withdraw_application($1, $2)', [actor.id, applicationId])
  }

  async markFilesDeleted(applicationId: string): Promise<void> {
    await this.call('select app_private.mark_application_files_deleted($1)', [applicationId])
  }

  async applicants(actor: Actor, jobId: string, page: number): Promise<ApplicantPage | null> {
    return this.db.asUser(actor, async (query) => {
      if ((await query('select 1 from public.jobs where id = $1', [jobId])).length === 0) return null
      const { total } = only(await query<{ total: number }>('select count(*)::integer as total from public.applications where job_id = $1', [jobId]))
      // Only finished and scored interviews have a rank. The others come last, by time.
      const rows = await query<ApplicantRow>(
        `select a.id, u.full_name, a.created_at, a.status, i.status as interview_status, i.payment_required and m.paid_at is null as unpaid, p.no_answers, r.score, r.level_reached, r.finished,
           case when r.finished then rank() over (partition by coalesce(r.finished, false) order by r.score desc) end as rank
         from public.applications a
         join public.candidates c on c.id = a.candidate_id
         join public.users u on u.id = c.user_id
         left join public.interviews i on i.application_id = a.id
         left join public.interview_results r on r.interview_id = i.id
         left join public.interview_payments m on m.interview_id = i.id
         left join lateral authz.interview_processing(i.id) p on true
         where a.job_id = $1
         order by rank nulls last, a.created_at, a.id
         limit $2 offset $3`, [jobId, PAGE_SIZE, (page - 1) * PAGE_SIZE])
      return {
        total, page, pageSize: PAGE_SIZE,
        applicants: rows.map((r) => ({
          id: r.id, rank: r.rank === null ? null : Number(r.rank), fullName: r.full_name, appliedAt: r.created_at.toISOString(),
          status: r.status, progress: progress(r), score: r.score, levelReached: r.level_reached,
        })),
      }
    })
  }

  async find(actor: Actor, applicationId: string): Promise<ApplicationDetails | null> {
    const [r] = await this.db.asUser(actor, (query) => query<DetailsRow>(
      `select a.id, a.job_id, j.title, o.name as organization_name, u.full_name, u.email, c.phone, c.profile_data, a.created_at, a.resume_name, a.status,
         s.full_name as changed_by, a.status_changed_at, i.id as interview_id, i.status as interview_status, i.payment_required and m.paid_at is null as unpaid,
         r.score, r.points, r.max_points, r.level_reached, r.finished, r.questions, p.no_answers, p.can_score, p.notes,
         (select coalesce(json_agg(json_build_object('status', e.status, 'sentAt', extract(epoch from e.sent_at) * 1000)), '[]') from public.status_emails e
            where e.application_id = a.id and e.status <> 'INTERVIEW' and e.requested_at >= a.status_changed_at) as emails
       from public.applications a
       join public.jobs j on j.id = a.job_id
       join public.organizations o on o.id = a.organization_id
       join public.candidates c on c.id = a.candidate_id
       join public.users u on u.id = c.user_id
       left join public.users s on s.id = a.status_changed_by
       left join public.interviews i on i.application_id = a.id
       left join public.interview_results r on r.interview_id = i.id
       left join public.interview_payments m on m.interview_id = i.id
       left join lateral authz.interview_processing(i.id) p on true
       where a.id = $1`, [applicationId]))
    if (!r) return null
    return {
      id: r.id, job: { id: r.job_id, title: r.title }, organizationName: r.organization_name,
      candidate: { fullName: r.full_name, email: r.email, phone: r.phone, headline: r.profile_data.headline ?? '', location: r.profile_data.location ?? '' },
      appliedAt: r.created_at.toISOString(), resumeName: r.resume_name, status: r.status,
      statusChange: r.status_changed_at && { by: r.changed_by, at: r.status_changed_at.toISOString() },
      emails: r.emails.map((e) => ({ status: e.status, sentAt: e.sentAt === null ? null : new Date(e.sentAt).toISOString() })),
      progress: progress(r), interviewId: r.interview_id, result: r.finished === null ? null : toResult(r),
      canScore: r.can_score ?? false, notes: r.notes ?? [],
    }
  }

  async setStatus(actor: Actor, applicationId: string, status: ApplicationStatus, ip: string | null): Promise<void> {
    await this.call('select app_private.set_application_status($1, $2, $3, $4)', [actor.id, applicationId, status, ip])
  }

  async takeStatusEmail(actor: Actor, applicationId: string, status: ApplicationStatus): Promise<StatusEmailOrder | null> {
    const [r] = await this.call<{ id: string; recipient: string; reply_to: string | null; candidate_name: string; job_title: string; organization_name: string }>(
      'select * from app_private.take_status_email($1, $2, $3)', [actor.id, applicationId, status])
    return r ? { id: r.id, to: r.recipient, replyTo: r.reply_to, candidateName: r.candidate_name, jobTitle: r.job_title, organizationName: r.organization_name } : null
  }

  async finishStatusEmail(emailId: string, sent: boolean): Promise<void> {
    await this.call('select app_private.finish_status_email($1, $2)', [emailId, sent])
  }

  async checkScoring(actor: Actor, applicationId: string): Promise<string> {
    return only(await this.call<{ v: string }>('select app_private.check_scoring($1, $2) as v', [actor.id, applicationId])).v
  }

  async logResumeOpened(actor: Actor, applicationId: string, ip: string | null): Promise<void> {
    await this.call('select app_private.write_audit($1, $2, $3, $4, $5)', ['application.resume_opened', actor.id, null, ip, { applicationId }])
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new ApplicationError(code as ApplicationErrorCode))
  }
}
