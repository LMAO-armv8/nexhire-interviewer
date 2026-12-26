import type { Job, JobStatus, PublicJob } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { JobContent, JobRepository } from '../application/ports.js'
import { JobError, type JobErrorCode } from '../domain/errors.js'

interface PublicRow { id: string; title: string; description: string; organization_name: string }
interface JobRow extends PublicRow {
  organization_id: string; skills: string[]; questions_per_skill: number; status: JobStatus; created_at: Date
  applicants: number; interviews: number; to_review: number
}

export class PostgresJobRepository implements JobRepository {
  constructor(private readonly db: DatabaseService) {}

  async findPublic(jobId: string): Promise<PublicJob | null> {
    const [row] = await this.call<PublicRow>('select * from app_private.get_public_job($1)', [jobId])
    return row ? { id: row.id, title: row.title, description: row.description, organizationName: row.organization_name } : null
  }

  list(actor: Actor): Promise<Job[]> {
    return this.select(actor, 'true', [])
  }

  async find(actor: Actor, jobId: string): Promise<Job | null> {
    return (await this.select(actor, 'j.id = $1', [jobId]))[0] ?? null
  }

  async create(actor: Actor, organizationId: string, c: JobContent): Promise<string> {
    return only(await this.call<{ id: string }>('select app_private.create_job($1, $2, $3, $4, $5, $6) as id',
      [actor.id, organizationId, c.title, c.description, c.skills, c.questionsPerSkill])).id
  }

  async update(actor: Actor, jobId: string, c: JobContent): Promise<void> {
    await this.call('select app_private.update_job($1, $2, $3, $4, $5, $6)', [actor.id, jobId, c.title, c.description, c.skills, c.questionsPerSkill])
  }

  async setStatus(actor: Actor, jobId: string, status: JobStatus): Promise<void> {
    await this.call('select app_private.set_job_status($1, $2, $3)', [actor.id, jobId, status])
  }

  async delete(actor: Actor, jobId: string, ip: string | null): Promise<void> {
    await this.call('select app_private.delete_job($1, $2, $3)', [actor.id, jobId, ip])
  }

  async toDelete(actor: Actor): Promise<{ jobId: string; interviewIds: string[] }[]> {
    return (await this.call<{ job_id: string; interview_ids: string[] }>('select * from app_private.jobs_to_delete($1)', [actor.id]))
      .map((r) => ({ jobId: r.job_id, interviewIds: r.interview_ids }))
  }

  async finishDeletion(jobId: string): Promise<void> {
    await this.call('select app_private.finish_job_deletion($1)', [jobId])
  }

  /** `where` is fixed text from this file. Withdrawn applications are not counted, because recruiters cannot see them. */
  private async select(actor: Actor, where: 'true' | 'j.id = $1', values: unknown[]): Promise<Job[]> {
    const rows = await this.db.asUser(actor, (query) => query<JobRow>(
      `select j.*, o.name as organization_name, n.*
       from public.jobs j
       join public.organizations o on o.id = j.organization_id
       cross join lateral (
         select count(*)::integer as applicants, count(i.id)::integer as interviews,
           (count(*) filter (where a.status = 'NEW' and i.status = 'COMPLETED'))::integer as to_review
         from public.applications a left join public.interviews i on i.application_id = a.id
         where a.job_id = j.id) n
       where ${where} order by j.created_at desc, j.id`, values))
    return rows.map((r) => ({
      id: r.id, organizationId: r.organization_id, organizationName: r.organization_name, title: r.title, description: r.description,
      skills: r.skills, questionsPerSkill: r.questions_per_skill, status: r.status, locked: r.interviews > 0,
      createdAt: r.created_at.toISOString(), applicants: r.applicants, toReview: r.to_review,
    }))
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new JobError(code as JobErrorCode))
  }
}
