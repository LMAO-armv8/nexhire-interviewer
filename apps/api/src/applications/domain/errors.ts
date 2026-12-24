export type ApplicationErrorCode =
  | 'APPLICATION_NOT_FOUND' | 'JOB_NOT_FOUND' | 'JOB_NOT_OPEN' | 'ALREADY_APPLIED' | 'RESUME_MISSING' | 'RESUME_NOT_ACCEPTED'
  | 'CANNOT_SCORE' | 'SCORING_FAILED'

/** A rule of applying was broken. The http layer turns it into a response. */
export class ApplicationError extends Error {
  constructor(readonly code: ApplicationErrorCode) { super(code) }
}
