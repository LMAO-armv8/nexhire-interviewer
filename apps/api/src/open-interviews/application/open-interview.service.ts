import { randomUUID } from 'node:crypto'
import type { Interview, OwnOpenInterviews } from '@app/contracts'
import type { AnswerScorer } from '../../applications/application/ports.js'
import type { ResumeIntake, ResumeUpload } from '../../applications/application/resume-intake.js'
import { openResumePath } from '../../applications/domain/resume.js'
import type { Actor, Report } from '../../common/actor.js'
import type { InterviewService } from '../../interviews/application/interview.service.js'
import { needsFileDeletion } from '../../storage/files.js'
import { OpenInterviewError } from '../domain/errors.js'
import type { OpenInterviewRepository, OwnOpenInterviewRecord } from './ports.js'

/** What candidates do with an interview without a job, besides paying. The rest is the same as with a job. */
export class OpenInterviewService {
  constructor(
    private readonly open: OpenInterviewRepository, private readonly interviews: InterviewService, private readonly resumes: ResumeIntake,
    private readonly scorer: AnswerScorer, private readonly available: boolean, private readonly report: Report,
  ) {}

  /** Also finishes file deletions that failed before. */
  async own(actor: Actor): Promise<OwnOpenInterviews> {
    const interviews = await Promise.all((await this.open.own(actor)).map(async (i) => ({
      id: i.id, status: i.status, createdAt: i.createdAt.toISOString(), paid: i.paid, refunded: i.refunded, deletionPending: !(await this.deleteFiles(i)),
    })))
    return { available: this.available, interviews }
  }

  /** Leads to the unfinished interview if there is one. */
  async start(actor: Actor, upload: ResumeUpload): Promise<{ id: string }> {
    if (!this.available) throw new OpenInterviewError('NOT_AVAILABLE')
    const id = randomUUID()
    const resumeId = randomUUID()
    const target = openResumePath(id, resumeId)
    const counts = await this.resumes.take(actor, upload, target, (name) => this.open.start(actor, id, resumeId, name))
    if (counts !== id) await this.resumes.discard(target)
    return { id: counts }
  }

  async replaceResume(actor: Actor, id: string, upload: ResumeUpload): Promise<Interview> {
    const resumeId = randomUUID()
    const old = await this.resumes.take(actor, upload, openResumePath(id, resumeId), (name) => this.open.replaceResume(actor, id, resumeId, name))
    await this.resumes.discard(openResumePath(id, old))
    return this.interviews.get(actor, id)
  }

  /** Repeats a scoring that failed. Recruiters cannot do it, because they see the interview only with a score. */
  async score(actor: Actor, id: string): Promise<Interview> {
    await this.open.checkScoring(actor, id)
    if (!(await this.scorer.score(id))) throw new OpenInterviewError('SCORING_FAILED')
    const interview = await this.interviews.get(actor, id)
    // The engine also answers when it could not score.
    if (interview.open?.scoring === 'FAILED') throw new OpenInterviewError('SCORING_FAILED')
    return interview
  }

  /** False when files of a closed interview may still exist. */
  private async deleteFiles(interview: OwnOpenInterviewRecord): Promise<boolean> {
    if (!needsFileDeletion(interview)) return true
    try {
      await this.interviews.deleteFiles(interview.id)
      return true
    } catch (error) {
      this.report(`Could not delete the files of closed interview ${interview.id}`, error)
      return false
    }
  }
}
