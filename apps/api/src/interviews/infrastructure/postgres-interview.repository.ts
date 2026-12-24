import type { InterviewStatus, RecordingContentType } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { InterviewRepository } from '../application/ports.js'
import { InterviewError, type InterviewErrorCode } from '../domain/errors.js'
import type { InterviewOrder, InterviewRecord } from '../domain/interview.js'
import type { Recording } from '../domain/recording.js'

interface InterviewRow {
  id: string; status: InterviewStatus; organization_name: string; text_version: string | null; given_at: Date | null
  withdrawn_at: Date | null; files_deleted_at: Date | null; uploads_until: Date | null
}
interface OrderRow {
  application_id: string; job_id: string; candidate_name: string; organization_name: string
  title: string; description: string; skills: string[]; questions_per_skill: number
}
interface RecordingRow {
  id: string; interview_id: string; segment: number; content_type: RecordingContentType
  started_at: Date; expires_at: Date; expected_parts: number | null; joined_parts: number | null
}

const toRecording = (r: RecordingRow): Recording => ({
  id: r.id, interviewId: r.interview_id, segment: r.segment, contentType: r.content_type,
  startedAt: r.started_at, expiresAt: r.expires_at, expectedParts: r.expected_parts, joinedParts: r.joined_parts,
})

export class PostgresInterviewRepository implements InterviewRepository {
  constructor(private readonly db: DatabaseService) {}

  async find(actor: Actor, interviewId: string): Promise<InterviewRecord | null> {
    const [row] = await this.db.asUser(actor, (query) => query<InterviewRow>(
      `select i.id, i.status, o.name as organization_name, c.text_version, c.given_at, i.withdrawn_at, i.files_deleted_at, i.uploads_until
       from public.interviews i
       join public.organizations o on o.id = i.organization_id
       left join public.interview_consents c on c.interview_id = i.id
       where i.id = $1`, [interviewId]))
    if (!row) return null
    return {
      id: row.id, status: row.status, organizationName: row.organization_name,
      consent: row.text_version !== null && row.given_at !== null ? { version: row.text_version, givenAt: row.given_at } : null,
      withdrawnAt: row.withdrawn_at, filesDeletedAt: row.files_deleted_at, uploadsUntil: row.uploads_until,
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
      applicationId: r.application_id, jobId: r.job_id, candidateName: r.candidate_name, organizationName: r.organization_name,
      title: r.title, description: r.description, skills: r.skills, questionsPerSkill: r.questions_per_skill,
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

  async recordings(actor: Actor, interviewId: string): Promise<Recording[]> {
    return (await this.db.asUser(actor, (query) => query<RecordingRow>(
      'select * from public.interview_recordings where interview_id = $1 order by segment', [interviewId]))).map(toRecording)
  }

  async claimJoin(recordingId: string): Promise<boolean> {
    return only(await this.call<{ v: boolean }>('select app_private.claim_recording_join($1) as v', [recordingId])).v
  }

  async finishJoin(recordingId: string, parts: number): Promise<boolean> {
    return only(await this.call<{ v: boolean }>('select app_private.finish_recording_join($1, $2) as v', [recordingId, parts])).v
  }

  async logOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void> {
    await this.call('select app_private.write_audit($1, $2, $3, $4, $5)', ['interview.recording_opened', actor.id, null, ip, { interviewId }])
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new InterviewError(code as InterviewErrorCode))
  }
}
