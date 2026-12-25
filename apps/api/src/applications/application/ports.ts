import type { ApplicantPage, ApplicationDetails, ApplicationStatus, EmailStatus, EmailText, InterviewStatus, ResumeKind, StatusEmailNames, UploadLink } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import type { UploadedFile } from '../domain/resume.js'

export interface OwnApplicationRecord {
  id: string
  jobId: string
  jobTitle: string
  organizationName: string
  createdAt: Date
  status: ApplicationStatus
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
  interview: { id: string; status: InterviewStatus } | null
}

export interface ApplicationRepository {
  /** Fails when the job is not open or this candidate applied before. */
  add(actor: Actor, jobId: string, applicationId: string, resumeName: string): Promise<void>
  own(actor: Actor): Promise<OwnApplicationRecord[]>
  withdraw(actor: Actor, applicationId: string): Promise<void>
  markFilesDeleted(applicationId: string): Promise<void>
  /** Null when the job does not exist or belongs to another organization. */
  applicants(actor: Actor, jobId: string, page: number): Promise<ApplicantPage | null>
  /** Null for anyone but recruiters of the organization. */
  find(actor: Actor, applicationId: string): Promise<ApplicationDetails | null>
  approve(actor: Actor, applicationId: string, ip: string | null): Promise<void>
  setStatus(actor: Actor, applicationId: string, status: ApplicationStatus, ip: string | null): Promise<void>
  /** The email about this status or the interview, to be sent now. Null when it was sent or is being sent. */
  takeStatusEmail(actor: Actor, applicationId: string, status: EmailStatus): Promise<StatusEmailOrder | null>
  finishStatusEmail(emailId: string, sent: boolean): Promise<void>
  /** Returns the interview. Fails unless this recruiter may have it scored now. */
  checkScoring(actor: Actor, applicationId: string): Promise<string>
  /** Fails if the entry cannot be stored. */
  logResumeOpened(actor: Actor, applicationId: string, ip: string | null): Promise<void>
}

export interface StatusEmailOrder extends StatusEmailNames { id: string; to: string; replyTo: string | null }

export interface EmailSender {
  /** False when it was not accepted. */
  send(email: EmailText & { key: string; to: string; replyTo: string | null }): Promise<boolean>
}

export interface AnswerScorer {
  /** Stores the score itself. False when it did not work. */
  score(interviewId: string): Promise<boolean>
}

export interface ResumeStorage {
  uploadLink(path: string, contentType: string): Promise<UploadLink>
  /**
   * Reads the size and both ends of a file. Null when there is none. `copyTo`
   * copies exactly what was read, even if the file was replaced meanwhile: then it fails.
   */
  open(path: string): Promise<(UploadedFile & { copyTo(target: string, file: { kind: ResumeKind; name: string }): Promise<void> }) | null>
  readLink(path: string): Promise<string>
  /** Files that do not exist are skipped. */
  remove(paths: string[]): Promise<void>
  removeFolder(folder: string): Promise<void>
}
