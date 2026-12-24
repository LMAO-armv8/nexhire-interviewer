import type { Job, JobStatus, PublicJob } from '@app/contracts'
import type { Actor } from '../../common/actor.js'

export interface JobContent { title: string; description: string; skills: string[]; questionsPerSkill: number }

export interface JobRepository {
  /** Null unless the job is open. */
  findPublic(jobId: string): Promise<PublicJob | null>
  /** Jobs of the recruiter's organizations, newest first. */
  list(actor: Actor): Promise<Job[]>
  find(actor: Actor, jobId: string): Promise<Job | null>
  create(actor: Actor, organizationId: string, content: JobContent): Promise<string>
  update(actor: Actor, jobId: string, content: JobContent): Promise<void>
  setStatus(actor: Actor, jobId: string, status: JobStatus): Promise<void>
  /** Hides the job from everyone. */
  delete(actor: Actor, jobId: string, ip: string | null): Promise<void>
  /** Hidden jobs of the recruiter's organizations whose files may still exist. */
  toDelete(actor: Actor): Promise<{ jobId: string; interviewIds: string[] }[]>
  finishDeletion(jobId: string): Promise<void>
}

export interface JobFiles {
  removeFolder(folder: string): Promise<void>
}
