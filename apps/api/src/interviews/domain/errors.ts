export type InterviewErrorCode =
  | 'INTERVIEW_NOT_FOUND' | 'INTERVIEW_CLOSED' | 'CONSENT_REQUIRED' | 'CONSENT_OUTDATED' | 'PAYMENT_REQUIRED'
  | 'SEGMENT_NOT_FOUND' | 'SEGMENT_CLOSED' | 'SEGMENT_LIMIT'
  | 'RECORDING_NOT_SHARED' | 'NOT_PLATFORM_ADMIN'
  | 'RECORDING_REQUIRED' | 'NOT_PREPARED' | 'CALL_UNAVAILABLE'

/** A rule of the interview was broken. The http layer turns it into a response. */
export class InterviewError extends Error {
  constructor(readonly code: InterviewErrorCode) { super(code) }
}
