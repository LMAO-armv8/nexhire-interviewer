export type OpenInterviewErrorCode =
  | 'INTERVIEW_NOT_FOUND' | 'INTERVIEW_CLOSED' | 'CONSENT_REQUIRED' | 'RESUME_IN_USE' | 'NOT_AVAILABLE'
  | 'PAYMENT_NOT_VERIFIED' | 'PAYMENT_UNAVAILABLE' | 'WEBHOOK_REFUSED' | 'CANNOT_SCORE' | 'SCORING_FAILED'
  | 'TALENT_NOT_FOUND' | 'STATUS_CHANGED' | 'EMAIL_LIMIT' | 'EMAIL_NOT_SENT'

/** A rule of interviews without a job was broken. The http layer turns it into a response. */
export class OpenInterviewError extends Error {
  constructor(readonly code: OpenInterviewErrorCode) { super(code) }
}
