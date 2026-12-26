import type { CallTicket, Preparation, RecordingContentType, UploadLink } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import type { StoredFile } from '../../storage/files.js'
import type { InterviewOrder, InterviewRecord } from '../domain/interview.js'
import type { OpenedRecording, Recording } from '../domain/recording.js'

export interface InterviewRepository {
  /** Null when it does not exist or this user may not see it. */
  find(actor: Actor, interviewId: string): Promise<InterviewRecord | null>
  giveConsent(actor: Actor, interviewId: string, version: string): Promise<void>
  withdrawConsent(actor: Actor, interviewId: string): Promise<void>
  /** Fails without consent and after the interview. */
  order(actor: Actor, interviewId: string): Promise<InterviewOrder>
  /** Fails unless this candidate is being recorded and the questions are ready. */
  checkCall(actor: Actor, interviewId: string): Promise<void>
  markFilesDeleted(interviewId: string): Promise<void>
  startSegment(actor: Actor, interviewId: string, contentType: RecordingContentType): Promise<number>
  /** Fails unless this candidate may upload to the segment now. */
  openSegment(actor: Actor, interviewId: string, segment: number): Promise<RecordingContentType>
  /** Ends the interview and returns all its recordings. */
  complete(actor: Actor, interviewId: string, segment: number, expectedParts: number | null): Promise<Recording[]>
  /** Stores what the browser recorded in one segment. The interview goes on. */
  endSegment(actor: Actor, interviewId: string, segment: number, report: { parts: number; milliseconds: number; cutOff: boolean }): Promise<Recording>
  /** Empty for anyone but recruiters of the organization. */
  recordings(actor: Actor, interviewId: string): Promise<Recording[]>
  /** For platform admins. Logs the opening. Fails unless the candidate's consent text named them. */
  openForPlatform(actor: Actor, interviewId: string, ip: string | null): Promise<OpenedRecording[]>
  /** False when another request is already joining, or consent was withdrawn. */
  claimJoin(recordingId: string): Promise<boolean>
  /** After a join that failed. */
  releaseJoin(recordingId: string): Promise<void>
  /** CLOSED: the file has all parts. OPEN: some are missing. WITHDRAWN: consent was withdrawn meanwhile. */
  storeFile(recordingId: string, file: { parts: number; size: number; durationMs: number | null }): Promise<'CLOSED' | 'OPEN' | 'WITHDRAWN'>
  /** Fails if the entry cannot be stored. */
  logOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void>
}

export interface RecordingStorage {
  uploadLink(path: string, contentType: RecordingContentType): Promise<UploadLink>
  readLink(path: string): Promise<string>
  list(folder: string): Promise<StoredFile[]>
  /** Joins the parts in order. The parts stay. Safe to repeat. Fails when the file is not as large as `size`. */
  join(parts: string[], target: string, file: { contentType: RecordingContentType; recordedAt: Date; size: number }): Promise<void>
  /** Reads a file in pieces. */
  read(path: string, size: number): AsyncIterable<Buffer>
  write(path: string, data: Buffer, contentType: RecordingContentType): Promise<void>
  /** Files that do not exist are skipped. */
  remove(paths: string[]): Promise<void>
}

export interface QuestionEngine {
  /** Null when the interview was closed meanwhile. */
  prepare(interviewId: string, order: InterviewOrder, resumeUrl: string): Promise<Preparation | null>
}

export interface LiveCalls {
  /** Null when no call can be started now. */
  ticket(interviewId: string): Promise<CallTicket | null>
  /** Never fails. A call that cannot be reached ends by its own time limit. */
  end(interviewId: string): Promise<void>
}
