export type JobErrorCode = 'JOB_NOT_FOUND' | 'JOB_NOT_OPEN' | 'JOB_LOCKED' | 'JOB_OPEN' | 'ORGANIZATION_NOT_FOUND'

/** A rule of jobs was broken. The http layer turns it into a response. */
export class JobError extends Error {
  constructor(readonly code: JobErrorCode) { super(code) }
}
