import { Injectable } from '@nestjs/common'
import type { InterviewStatus, InterviewType, Level, PlatformInterviewCounts, PlatformInterviewPage, PlatformResult, PlatformView } from '@app/contracts'
import { AppError, forbidden } from '../common/errors.js'
import type { AuthUser, Caller } from '../common/request.js'
import { DatabaseService, only } from '../database/database.service.js'
import type { InterviewFilter } from './platform.schemas.js'

const PAGE_SIZE = 50

interface EntryRow {
  id: string; interview_id: string | null; candidate_name: string; candidate_email: string; organization_id: string | null; organization_name: string | null
  job_title: string | null; type: InterviewType | null; status: InterviewStatus | null; score: number | null; finished: boolean | null; created_at: Date; completed_at: Date | null
}
interface ResultRow { score: number; points: number; max_points: number; level_reached: Level | null; finished: boolean; questions: PlatformResult['questions'] }

/** Fixed text, never from a request. */
const VIEWS: Record<PlatformView, string> = {
  ALL: 'interview_id is not null',
  COMPLETED: `status = 'COMPLETED'`,
  IN_PROGRESS: `status = 'IN_PROGRESS'`,
  PENDING: `status = 'PENDING'`,
  SCORED: 'score is not null',
  UNSCORED: `interview_id is not null and score is null and status <> 'WITHDRAWN'`,
  NO_INTERVIEW: 'interview_id is null',
}
const count = (view: PlatformView) => `count(*) filter (where ${VIEWS[view]})::integer`
const FILTERED = `from app_private.platform_interviews($1)
  where ($2::uuid is null or organization_id = $2) and ($3::text is null or type = $3) and ($4::text is null or status = $4)
    and ($5 = '' or position(lower($5) in lower(job_title)) > 0)
    and ($6::date is null or (created_at at time zone 'Asia/Kolkata')::date >= $6) and ($7::date is null or (created_at at time zone 'Asia/Kolkata')::date <= $7)
    and ($8 = '' or position(lower($8) in lower(candidate_name)) > 0 or position(lower($8) in candidate_email) > 0 or starts_with(interview_id::text, lower($8)))`

const toError = (code: string): Error =>
  code === 'NOT_PLATFORM_ADMIN' ? forbidden() : code === 'RESULT_NOT_FOUND' ? resultNotFound() : new Error(code)
export const resultNotFound = () => new AppError(404, 'RESULT_NOT_FOUND', 'Result not found.')

/** All interviews, for platform admins only. The database functions check the role again. */
@Injectable()
export class PlatformInterviewsService {
  constructor(private readonly db: DatabaseService) {}

  async list(actor: AuthUser, { view, page, ...filter }: InterviewFilter, { ip }: Caller): Promise<PlatformInterviewPage> {
    const { organizationId, type, status, job, from, to, search } = filter
    const values = [actor.id, organizationId, type, status, job, from, to, search]
    // Without the texts, because they can be names.
    const used = Object.entries(filter).filter(([, value]) => value !== null && value !== '').map(([name]) => name).join(', ')
    // Not after the answer, and not through AuditService: without an entry there is no answer.
    await this.db.system('select app_private.write_audit($1, $2, null, $3, $4)', ['platform.interviews_listed', actor.id, ip, { view, page: String(page), filters: used, organizationId }])
    const [counts, organizations, entries] = await Promise.all([
      this.db.system<Record<PlatformView, number>>(`select ${(Object.keys(VIEWS) as PlatformView[]).map((v) => `${count(v)} as "${v}"`).join(', ')} ${FILTERED}`, values, toError),
      this.organizations(actor),
      this.db.system<EntryRow>(`select * ${FILTERED} and ${VIEWS[view]} order by created_at desc, id limit $9 offset $10`, [...values, PAGE_SIZE, (page - 1) * PAGE_SIZE], toError),
    ])
    return {
      counts: only(counts), organizations, page, pageSize: PAGE_SIZE,
      entries: entries.map((r) => ({
        id: r.id, interviewId: r.interview_id, candidate: { fullName: r.candidate_name, email: r.candidate_email },
        organization: r.organization_id !== null && r.organization_name !== null ? { id: r.organization_id, name: r.organization_name } : null,
        jobTitle: r.job_title, type: r.type, status: r.status, score: r.score, finished: r.finished,
        createdAt: r.created_at.toISOString(), completedAt: r.completed_at?.toISOString() ?? null,
      })),
    }
  }

  async openResult(actor: AuthUser, interviewId: string, { ip }: Caller): Promise<PlatformResult> {
    const { max_points, level_reached, ...rest } = only(await this.db.system<ResultRow>('select * from app_private.open_platform_result($1, $2, $3)', [actor.id, interviewId, ip], toError))
    return { ...rest, maxPoints: max_points, levelReached: level_reached }
  }

  /** Every organization, also those without an interview, and at the end the interviews without a job. */
  private async organizations(actor: AuthUser): Promise<PlatformInterviewPage['organizations']> {
    const [all, rows] = await Promise.all([
      this.db.asUser(actor, (q) => q<{ id: string; name: string }>('select id, name from public.organizations order by lower(name)')),
      this.db.system<PlatformInterviewCounts & { id: string | null }>(
        `select organization_id as id, ${count('ALL')} as interviews, ${count('COMPLETED')} as completed, ${count('IN_PROGRESS')} as "inProgress", ${count('PENDING')} as pending, ${count('SCORED')} as scored
         from app_private.platform_interviews($1) group by organization_id`, [actor.id], toError),
    ])
    const found = new Map(rows.map((r) => [r.id, r]))
    return [...all, { id: null, name: null }].map((o) => ({ interviews: 0, completed: 0, inProgress: 0, pending: 0, scored: 0, ...found.get(o.id), ...o }))
  }
}
