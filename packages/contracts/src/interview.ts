import type { ConsentText } from './consent.js'

export const INTERVIEW_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'WITHDRAWN'] as const
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number]

/** Null instead of this for an interview that costs nothing. */
export interface PaymentState { paid: boolean; refunded: boolean }

export interface Interview {
  id: string
  status: InterviewStatus
  /** Applicants from before the price pay nothing. */
  payment: PaymentState | null
  /** Null for an interview without a job. */
  organizationName: string | null
  /** Only for an interview without a job. */
  open: OpenInterviewState | null
  consent: { version: string; givenAt: string } | null
  /** The current text, while consent is still needed. */
  consentText: ConsentText | null
  withdrawnAt: string | null
  /** Consent was withdrawn, but storage has not confirmed the deletion yet. */
  deletionPending: boolean
}

export interface OpenInterviewState {
  resumeName: string
  /** What the questions test, once they are prepared. */
  skills: string[]
  /** Recruiters see the interview when it is SCORED. FAILED: the candidate can have it scored again. */
  scoring: 'WAITING' | 'SCORED' | 'NO_ANSWERS' | 'FAILED'
}

/** Limits that the browser follows and the API enforces. */
export const RECORDING = {
  /** A crash of the browser loses at most this much. */
  partSeconds: 5,
  maxPartBytes: 5 * 1024 * 1024,
  /** One hour. */
  maxParts: 720,
  maxSegments: 10,
  /** A lost camera starts no segment after this one. The rest are for coming back after a reload. */
  maxAutomaticSegments: 3,
  /** After the interview the browser can still send what is missing. The database has the same limit. */
  uploadDays: 2,
  contentTypes: ['video/webm', 'video/mp4'],
} as const
export type RecordingContentType = (typeof RECORDING.contentTypes)[number]

/** Where the browser sends one part, with a PUT request and these headers. */
export interface UploadLink { url: string; headers: Record<string, string> }

/** What the browser recorded in one segment. */
export interface SegmentReport {
  /** Bytes of each part, in order. */
  sizes: number[]
  milliseconds: number
  /** The page was closed or the camera was lost, so the last seconds are missing. */
  cutOff: boolean
}
/** `saved`: the whole segment is in storage and checked. Otherwise the parts in `missing` have to be sent again. */
export interface SegmentCheck { saved: boolean; missing: number[] }

/**
 * For recruiters. UPLOADING: the browser is still sending. INCOMPLETE: something is missing, the rest can be played.
 * FAILED: nothing arrived. DELETED: too old or withdrawn.
 */
export type RecordingStatus = 'NOT_STARTED' | 'RECORDING' | 'UPLOADING' | 'READY' | 'INCOMPLETE' | 'FAILED' | 'DELETED'

export interface RecordingSegment {
  segment: number
  /** PROCESSING: still recording or being prepared. EMPTY: nothing arrived. DELETED: too old or withdrawn. */
  state: 'READY' | 'PROCESSING' | 'EMPTY' | 'DELETED'
  /** False when the end or a part in the middle may be missing. */
  complete: boolean
  /** The candidate's browser can still send the rest. */
  moreMayCome: boolean
  startedAt: string
  url: string | null
}

/** PREPARING: ask again in a few seconds. FAILED: the candidate can try again. RESUME_REFUSED: another resume is needed. */
export type Preparation = 'READY' | 'PREPARING' | 'FAILED' | 'RESUME_REFUSED'

/** Lets the candidate's browser join the call. */
export interface CallTicket {
  url: string
  token: string
  /** After this time without an interviewer, a new ticket starts another one. */
  waitSeconds: number
}
