import type { ConsentText } from './consent.js'

export type InterviewStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WITHDRAWN'

export interface Interview {
  id: string
  status: InterviewStatus
  organizationName: string
  consent: { version: string; givenAt: string } | null
  /** The current text, while consent is still needed. */
  consentText: ConsentText | null
  withdrawnAt: string | null
  /** Consent was withdrawn, but storage has not confirmed the deletion yet. */
  deletionPending: boolean
}

/** Limits that the browser follows and the API enforces. */
export const RECORDING = {
  partSeconds: 10,
  maxPartBytes: 5 * 1024 * 1024,
  maxParts: 150,
  maxSegments: 5,
  maxQueueBytes: 50 * 1024 * 1024,
  contentTypes: ['video/webm', 'video/mp4'],
} as const
export type RecordingContentType = (typeof RECORDING.contentTypes)[number]

/** Where the browser sends one part, with a PUT request and these headers. */
export interface UploadLink { url: string; headers: Record<string, string> }

export interface RecordingSegment {
  segment: number
  /** PROCESSING: still recording or being prepared. EMPTY: nothing arrived. DELETED: too old or withdrawn. */
  state: 'READY' | 'PROCESSING' | 'EMPTY' | 'DELETED'
  /** False when the end or a part in the middle may be missing. */
  complete: boolean
  startedAt: string
  url: string | null
}
