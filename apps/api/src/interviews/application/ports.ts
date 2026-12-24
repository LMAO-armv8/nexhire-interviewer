import type { RecordingContentType, UploadLink } from '@app/contracts'
import type { InterviewRecord } from '../domain/interview.js'
import type { Recording, StoredFile } from '../domain/recording.js'

/** The signed-in user. Reads run as this user, so Row Level Security applies. */
export interface Actor { id: string; authUserId: string; sessionId: string }

export interface InterviewRepository {
  /** Null when it does not exist or this user may not see it. */
  find(actor: Actor, interviewId: string): Promise<InterviewRecord | null>
  giveConsent(actor: Actor, interviewId: string, version: string): Promise<void>
  withdrawConsent(actor: Actor, interviewId: string): Promise<void>
  markFilesDeleted(interviewId: string): Promise<void>
  startSegment(actor: Actor, interviewId: string, contentType: RecordingContentType): Promise<number>
  /** Fails unless this candidate may upload to the segment now. */
  openSegment(actor: Actor, interviewId: string, segment: number): Promise<RecordingContentType>
  /** Ends the interview and returns all its recordings. */
  complete(actor: Actor, interviewId: string, segment: number, expectedParts: number | null): Promise<Recording[]>
  /** Empty for anyone but recruiters of the organization. */
  recordings(actor: Actor, interviewId: string): Promise<Recording[]>
  /** False when another request is already joining, or consent was withdrawn. */
  claimJoin(recordingId: string): Promise<boolean>
  /** False when consent was withdrawn meanwhile. */
  finishJoin(recordingId: string, parts: number): Promise<boolean>
  /** Fails if the entry cannot be stored. */
  logOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void>
}

export interface RecordingStorage {
  uploadLink(path: string, contentType: RecordingContentType): Promise<UploadLink>
  readLink(path: string): Promise<string>
  list(folder: string): Promise<StoredFile[]>
  /** Joins the parts in order. The parts stay. Safe to repeat. */
  join(parts: string[], target: string, file: { contentType: RecordingContentType; recordedAt: Date }): Promise<void>
  /** Files that do not exist are skipped. */
  remove(paths: string[]): Promise<void>
}

/** Reports a problem that must not fail the request. */
export type Report = (message: string, error: unknown) => void
