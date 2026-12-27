import type { InterviewStatus, RecordingContentType } from '@app/contracts'
import { openResumePath, resumePath } from '../../applications/domain/resume.js'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { InterviewRepository } from '../application/ports.js'
import { InterviewError, type InterviewErrorCode } from '../domain/errors.js'
import type { InterviewOrder, InterviewRecord } from '../domain/interview.js'
import type { OpenedRecording, Recording } from '../domain/recording.js'

interface InterviewRow {
  id: string; status: InterviewStatus; organization_name: string | null; text_version: string | null; given_at: Date | null
  withdrawn_at: Date | null; files_deleted_at: Date | null; uploads_until: Date | null; completed_at: Date | null
  payment_required: boolean; paid_at: Date | null; refunded_at: Date | null
  /** Empty for an interview with a job. */
  resume_name: string | null
  skills: string[] | null; scored: boolean | null; no_answers: boolean | null; can_score: boolean | null
}
interface OrderRow {
  candidate_name: string
  /** All empty without a job. */
  application_id: string | null; job_id: string; organization_name: string; title: string; description: string; skills: string[]; questions_per_skill: number
  resume_id: string; resume_refused: boolean
}
interface RecordingRow {
  id: string; interview_id: string; segment: number; content_type: RecordingContentType
  started_at: Date; expires_at: Date; expected_parts: number | null; joined_parts: number | null
  closed_at: Date | null; cut_off: boolean; captured_ms: number | null; duration_ms: number | null
}

const toRecording = (r: RecordingRow): Recording => ({
  id: r.id, interviewId: r.interview_id, segment: r.segment, contentType: r.content_type,
  startedAt: r.started_at, expiresAt: r.expires_at, expectedParts: r.expected_parts, joinedParts: r.joined_parts,
  closed: r.closed_at !== null, cutOff: r.cut_off, capturedMs: r.captured_ms, durationMs: r.duration_ms,
})

const openState = (r: InterviewRow): InterviewRecord['open'] => r.resume_name === null ? null : {
  resumeName: r.resume_name, skills: r.skills ?? [],
  scoring: r.scored ? 'SCORED' : r.no_answers ? 'NO_ANSWERS' : r.can_score ? 'FAILED' : 'WAITING',
}

export class PostgresInterviewRepository implements InterviewRepository {
  constructor(private readonly db: DatabaseService) {}

  async find(actor: Actor, interviewId: string): Promise<InterviewRecord | null> {
    const [row] = await this.db.asUser(actor, (query) => query<InterviewRow>(
      `select i.id, i.status, o.name as organization_name, c.text_version, c.given_at, i.withdrawn_at, i.files_deleted_at, i.uploads_until, i.completed_at,
         w.resume_name, i.payment_required, p.paid_at, p.refunded_at, e.skills, e.scored, e.no_answers, e.can_score
       from public.interviews i
       left join public.organizations o on o.id = i.organization_id
       left join public.open_interviews w on w.id = i.open_interview_id
       left join public.interview_payments p on p.interview_id = i.id
       left join lateral authz.own_open_interview(w.id) e on true
       left join public.interview_consents c on c.interview_id = i.id
       where i.id = $1`, [interviewId]))
    if (!row) return null
    return {
      id: row.id, status: row.status, payment: row.payment_required ? { paid: row.paid_at !== null, refunded: row.refunded_at !== null } : null, organizationName: row.organization_name, open: openState(row),
      consent: row.text_version !== null && row.given_at !== null ? { version: row.text_version, givenAt: row.given_at } : null,
      completedAt: row.completed_at, withdrawnAt: row.withdrawn_at, filesDeletedAt: row.files_deleted_at, uploadsUntil: row.uploads_until,
    }
  }

  async giveConsent(actor: Actor, interviewId: string, version: string): Promise<void> {
    await this.call('select app_private.give_interview_consent($1, $2, $3)', [actor.id, interviewId, version])
  }

  async withdrawConsent(actor: Actor, interviewId: string): Promise<void> {
    await this.call('select app_private.withdraw_interview_consent($1, $2)', [actor.id, interviewId])
  }

  async order(actor: Actor, interviewId: string): Promise<InterviewOrder> {
    const r = only(await this.call<OrderRow>('select * from app_private.get_interview_order($1, $2)', [actor.id, interviewId]))
    return {
      candidateName: r.candidate_name, resumeRefused: r.resume_refused,
      ...(r.application_id === null ? { resumePath: openResumePath(interviewId, r.resume_id), job: null } : {
        resumePath: resumePath(r.job_id, r.application_id),
        job: { organizationName: r.organization_name, title: r.title, description: r.description, skills: r.skills, questionsPerSkill: r.questions_per_skill },
      }),
    }
  }

  async checkCall(actor: Actor, interviewId: string): Promise<void> {
    await this.call('select app_private.check_interview_call($1, $2)', [actor.id, interviewId])
  }

  async markFilesDeleted(interviewId: string): Promise<void> {
    await this.call('select app_private.mark_interview_files_deleted($1)', [interviewId])
  }

  async startSegment(actor: Actor, interviewId: string, contentType: RecordingContentType): Promise<number> {
    return only(await this.call<{ v: number }>('select app_private.start_recording_segment($1, $2, $3) as v', [actor.id, interviewId, contentType])).v
  }

  async openSegment(actor: Actor, interviewId: string, segment: number): Promise<RecordingContentType> {
    return only(await this.call<{ v: RecordingContentType }>('select app_private.open_recording_segment($1, $2, $3) as v', [actor.id, interviewId, segment])).v
  }

  async complete(actor: Actor, interviewId: string, segment: number, expectedParts: number | null): Promise<Recording[]> {
    return (await this.call<RecordingRow>('select * from app_private.complete_interview($1, $2, $3, $4)', [actor.id, interviewId, segment, expectedParts])).map(toRecording)
  }

  async endSegment(actor: Actor, interviewId: string, segment: number, { parts, milliseconds, cutOff }: { parts: number; milliseconds: number; cutOff: boolean }): Promise<Recording> {
    return toRecording(only(await this.call<RecordingRow>('select * from app_private.end_recording_segment($1, $2, $3, $4, $5, $6)', [actor.id, interviewId, segment, parts, milliseconds, cutOff])))
  }

  async recordings(actor: Actor, interviewId: string): Promise<Recording[]> {
    return (await this.db.asUser(actor, (query) => query<RecordingRow>(
      'select * from public.interview_recordings where interview_id = $1 order by segment', [interviewId]))).map(toRecording)
  }

  async openForPlatform(actor: Actor, interviewId: string, ip: string | null): Promise<OpenedRecording[]> {
    const rows = await this.call<RecordingRow & { status: InterviewStatus; uploads_until: Date | null; completed_at: Date | null }>('select * from app_private.open_platform_recordings($1, $2, $3)', [actor.id, interviewId, ip])
    return rows.map((r) => ({ recording: toRecording(r), status: r.status, uploadsUntil: r.uploads_until, completedAt: r.completed_at }))
  }

  async claimJoin(recordingId: string): Promise<boolean> {
    return only(await this.call<{ v: boolean }>('select app_private.claim_recording_join($1) as v', [recordingId])).v
  }

  async releaseJoin(recordingId: string): Promise<void> {
    await this.call('select app_private.release_recording_join($1)', [recordingId])
  }

  async storeFile(recordingId: string, { parts, size, durationMs }: { parts: number; size: number; durationMs: number | null }): Promise<'CLOSED' | 'OPEN' | 'WITHDRAWN'> {
    return only(await this.call<{ v: 'CLOSED' | 'OPEN' | 'WITHDRAWN' }>('select app_private.store_recording_file($1, $2, $3, $4) as v', [recordingId, parts, size, durationMs])).v
  }

  async logOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void> {
    await this.call('select app_private.write_audit($1, $2, $3, $4, $5)', ['interview.recording_opened', actor.id, null, ip, { interviewId }])
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new InterviewError(code as InterviewErrorCode))
  }
}
