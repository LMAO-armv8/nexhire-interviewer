import type { Job, JobStatus, PublicJob } from '@app/contracts'
import { jobResumeFolder } from '../../applications/domain/resume.js'
import type { Actor, Report } from '../../common/actor.js'
import { interviewFolder } from '../../interviews/domain/recording.js'
import { JobError } from '../domain/errors.js'
import type { JobContent, JobFiles, JobRepository } from './ports.js'

export class JobService {
  constructor(private readonly jobs: JobRepository, private readonly files: JobFiles, private readonly report: Report) {}

  async getPublic(id: string): Promise<PublicJob> {
    const job = await this.jobs.findPublic(id)
    if (!job) throw new JobError('JOB_NOT_OPEN')
    return job
  }

  /** Also finishes deletions that failed before. */
  async list(actor: Actor): Promise<Job[]> {
    await this.deleteHidden(actor)
    return this.jobs.list(actor)
  }

  async get(actor: Actor, id: string): Promise<Job> {
    const job = await this.jobs.find(actor, id)
    if (!job) throw new JobError('JOB_NOT_FOUND')
    return job
  }

  async create(actor: Actor, organizationId: string, content: JobContent): Promise<Job> {
    return this.get(actor, await this.jobs.create(actor, organizationId, content))
  }

  async update(actor: Actor, id: string, content: JobContent): Promise<Job> {
    await this.jobs.update(actor, id, content)
    return this.get(actor, id)
  }

  async setStatus(actor: Actor, id: string, status: JobStatus): Promise<Job> {
    await this.jobs.setStatus(actor, id, status)
    return this.get(actor, id)
  }

  /** The job is hidden first. If storage then fails, a later request deletes the rest. */
  async delete(actor: Actor, id: string, ip: string | null): Promise<void> {
    await this.jobs.delete(actor, id, ip)
    await this.deleteHidden(actor)
  }

  private async deleteHidden(actor: Actor): Promise<void> {
    await Promise.all((await this.jobs.toDelete(actor)).map(async ({ jobId, interviewIds }) => {
      try {
        await this.files.removeFolder(jobResumeFolder(jobId))
        for (const id of interviewIds) await this.files.removeFolder(interviewFolder(id))
        // The row goes last, because it is the only list of what to delete.
        await this.jobs.finishDeletion(jobId)
      } catch (error) {
        this.report(`Could not delete the files of job ${jobId}`, error)
      }
    }))
  }
}
