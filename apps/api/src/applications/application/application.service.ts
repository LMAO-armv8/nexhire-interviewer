import { randomUUID } from 'node:crypto'
import { type ApplicantPage, type ApplicationDetails, type ApplicationStatus, type EmailStatus, type OwnApplication, RESUME, type ResumeKind, statusEmailText, type UploadLink } from '@app/contracts'
import type { Actor, Report } from '../../common/actor.js'
import type { LiveCalls } from '../../interviews/application/ports.js'
import { interviewFolder } from '../../interviews/domain/recording.js'
import { needsFileDeletion } from '../../storage/files.js'
import { ApplicationError } from '../domain/errors.js'
import { resumeKind, resumeName, resumePath, uploadPath } from '../domain/resume.js'
import type { AnswerScorer, ApplicationRepository, EmailSender, OwnApplicationRecord, ResumeStorage } from './ports.js'

/** What candidates do: apply, follow and withdraw their applications. */
export class CandidateApplicationService {
  constructor(
    private readonly applications: ApplicationRepository, private readonly storage: ResumeStorage,
    private readonly calls: Pick<LiveCalls, 'end'>, private readonly report: Report,
  ) {}

  async uploadLink(actor: Actor, kind: ResumeKind): Promise<{ uploadId: string; upload: UploadLink }> {
    const uploadId = randomUUID()
    return { uploadId, upload: await this.storage.uploadLink(uploadPath(actor.id, uploadId), RESUME.types[kind]) }
  }

  /** The upload link can still be used later, so the checked file is copied to where no link reaches. */
  async apply(actor: Actor, jobId: string, { uploadId, fileName }: { uploadId: string; fileName: string }): Promise<{ id: string }> {
    const upload = uploadPath(actor.id, uploadId)
    const file = await this.storage.open(upload)
    if (!file) throw new ApplicationError('RESUME_MISSING')
    try {
      const kind = resumeKind(file)
      if (!kind) throw new ApplicationError('RESUME_NOT_ACCEPTED')
      const id = randomUUID()
      const name = resumeName(fileName, kind)
      const resume = resumePath(jobId, id)
      await file.copyTo(resume, { kind, name })
      try {
        await this.applications.add(actor, jobId, id, name)
      } catch (error) {
        await this.discard(resume)
        throw error
      }
      return { id }
    } finally {
      await this.discard(upload)
    }
  }

  /** Also finishes file deletions that failed before. */
  async own(actor: Actor): Promise<OwnApplication[]> {
    return Promise.all((await this.applications.own(actor)).map(async (a) => ({
      id: a.id, jobId: a.jobId, jobTitle: a.jobTitle, organizationName: a.organizationName,
      appliedAt: a.createdAt.toISOString(), interview: a.interview,
      withdrawn: a.withdrawnAt !== null, deletionPending: !(await this.deleteFiles(a)),
    })))
  }

  /** Access ends first. If storage then fails, a later request deletes the files. */
  async withdraw(actor: Actor, id: string): Promise<OwnApplication[]> {
    await this.applications.withdraw(actor, id)
    const own = await this.applications.own(actor)
    const interview = own.find((a) => a.id === id)?.interview
    if (interview) await this.calls.end(interview.id)
    return this.own(actor)
  }

  /** False when files of a withdrawn application may still exist. */
  private async deleteFiles(a: OwnApplicationRecord): Promise<boolean> {
    if (!needsFileDeletion(a)) return true
    try {
      await this.storage.remove([resumePath(a.jobId, a.id)])
      if (a.interview) await this.storage.removeFolder(interviewFolder(a.interview.id))
      await this.applications.markFilesDeleted(a.id)
      return true
    } catch (error) {
      this.report(`Could not delete the files of withdrawn application ${a.id}`, error)
      return false
    }
  }

  /** A file that stays goes with the folder it is in: after a day, or with the job. */
  private async discard(path: string): Promise<void> {
    await this.storage.remove([path]).catch((e: unknown) => this.report(`Could not delete ${path}`, e))
  }
}

/** What recruiters do: read, approve and sort the applicants of their organization. */
export class ApplicantService {
  constructor(private readonly applications: ApplicationRepository, private readonly storage: ResumeStorage, private readonly scorer: AnswerScorer, private readonly emails: EmailSender) {}

  async list(actor: Actor, jobId: string, page: number): Promise<ApplicantPage> {
    const applicants = await this.applications.applicants(actor, jobId, page)
    if (!applicants) throw new ApplicationError('JOB_NOT_FOUND')
    return applicants
  }

  async get(actor: Actor, id: string): Promise<ApplicationDetails> {
    const application = await this.applications.find(actor, id)
    if (!application) throw new ApplicationError('APPLICATION_NOT_FOUND')
    return application
  }

  async approve(actor: Actor, id: string, ip: string | null): Promise<ApplicationDetails> {
    await this.applications.approve(actor, id, ip)
    return this.get(actor, id)
  }

  /** The status stays when the email fails. The details then say that it was not sent. */
  async setStatus(actor: Actor, id: string, { status, email }: { status: ApplicationStatus; email: boolean }, ip: string | null): Promise<ApplicationDetails> {
    await this.applications.setStatus(actor, id, status, ip)
    if (email && status !== 'NEW') {
      try { await this.inform(actor, id, status) } catch (e) { if (!(e instanceof ApplicationError)) throw e }
    }
    return this.get(actor, id)
  }

  /** Sends the email about the present status if the candidate has not got it. */
  async sendStatusEmail(actor: Actor, id: string, status: EmailStatus): Promise<ApplicationDetails> {
    if (!(await this.inform(actor, id, status))) throw new ApplicationError('EMAIL_NOT_SENT')
    return this.get(actor, id)
  }

  private async inform(actor: Actor, id: string, status: EmailStatus): Promise<boolean> {
    const order = await this.applications.takeStatusEmail(actor, id, status)
    if (!order) return true
    const sent = await this.emails.send({ key: order.id, to: order.to, replyTo: order.replyTo, ...statusEmailText(status, order) })
    await this.applications.finishStatusEmail(order.id, sent)
    return sent
  }

  /** Repeats a scoring that failed or never ran. */
  async score(actor: Actor, id: string): Promise<ApplicationDetails> {
    if (!(await this.scorer.score(await this.applications.checkScoring(actor, id)))) throw new ApplicationError('SCORING_FAILED')
    const application = await this.get(actor, id)
    if (!application.result && application.progress !== 'NO_ANSWERS') throw new ApplicationError('SCORING_FAILED')
    return application
  }

  /** The log entry comes first: without it there is no link. */
  async openResume(actor: Actor, id: string, ip: string | null): Promise<{ url: string }> {
    const { job } = await this.get(actor, id)
    await this.applications.logResumeOpened(actor, id, ip)
    return { url: await this.storage.readLink(resumePath(job.id, id)) }
  }
}
