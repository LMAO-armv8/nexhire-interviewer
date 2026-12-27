import { type ConsentText, CURRENT_CONSENT, CURRENT_OPEN_CONSENT, type Interview } from '@app/contracts'
import { openResumeFolder } from '../../applications/domain/resume.js'
import type { Actor, Report } from '../../common/actor.js'
import { needsFileDeletion } from '../../storage/files.js'
import { InterviewError } from '../domain/errors.js'
import type { InterviewRecord } from '../domain/interview.js'
import { interviewFolder } from '../domain/recording.js'
import type { InterviewRepository, LiveCalls, RecordingStorage } from './ports.js'

const consentFor = ({ open }: InterviewRecord): ConsentText => open ? CURRENT_OPEN_CONSENT : CURRENT_CONSENT

/** Reading an interview, and giving and withdrawing consent. */
export class InterviewService {
  constructor(
    private readonly interviews: InterviewRepository, private readonly storage: RecordingStorage,
    private readonly calls: LiveCalls, private readonly report: Report,
  ) {}

  /** Also finishes a file deletion that failed before. */
  async load(actor: Actor, id: string): Promise<InterviewRecord> {
    const interview = await this.interviews.find(actor, id)
    if (!interview) throw new InterviewError('INTERVIEW_NOT_FOUND')
    if (!needsFileDeletion(interview)) return interview
    try {
      await this.deleteFiles(id)
      return { ...interview, filesDeletedAt: new Date() }
    } catch (error) {
      this.report(`Could not delete the files of withdrawn interview ${id}`, error)
      return interview
    }
  }

  async get(actor: Actor, id: string): Promise<Interview> {
    const i = await this.load(actor, id)
    const open = i.status === 'PENDING' || i.status === 'IN_PROGRESS'
    return {
      id: i.id, status: i.status, payment: i.payment, organizationName: i.organizationName, open: i.open,
      consent: i.consent && { version: i.consent.version, givenAt: i.consent.givenAt.toISOString() },
      consentText: open && !i.consent ? consentFor(i) : null,
      withdrawnAt: i.withdrawnAt?.toISOString() ?? null,
      deletionPending: i.withdrawnAt !== null && i.filesDeletedAt === null,
    }
  }

  async giveConsent(actor: Actor, id: string, version: string): Promise<Interview> {
    if (version !== consentFor(await this.load(actor, id)).version) throw new InterviewError('CONSENT_OUTDATED')
    await this.interviews.giveConsent(actor, id, version)
    return this.get(actor, id)
  }

  /** Access ends first. If storage then fails, a later request deletes the files. */
  async withdrawConsent(actor: Actor, id: string): Promise<Interview> {
    await this.interviews.withdrawConsent(actor, id)
    await this.calls.end(id)
    return this.get(actor, id)
  }

  async deleteFiles(id: string): Promise<void> {
    // The resume of an interview with a job belongs to the application.
    const files = (await Promise.all([interviewFolder(id), openResumeFolder(id)].map((folder) => this.storage.list(folder)))).flat()
    await this.storage.remove(files.map((f) => f.path))
    await this.interviews.markFilesDeleted(id)
  }
}
