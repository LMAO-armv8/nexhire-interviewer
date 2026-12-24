import { type ArgumentsHost, Catch } from '@nestjs/common'
import { ErrorFilter } from '../../common/error.filter.js'
import { AppError } from '../../common/errors.js'
import { JobError, type JobErrorCode } from '../domain/errors.js'

const RESPONSES: Record<JobErrorCode, [number, string]> = {
  JOB_NOT_FOUND: [404, 'Job not found.'],
  JOB_NOT_OPEN: [404, 'This job is not open.'],
  JOB_LOCKED: [409, 'An interview was already approved, so only the title can change. This keeps the test the same for everyone.'],
  JOB_OPEN: [409, 'Close the job before you delete it.'],
  ORGANIZATION_NOT_FOUND: [404, 'Organization not found.'],
}

@Catch(JobError)
export class JobErrorFilter extends ErrorFilter {
  override catch(error: JobError, host: ArgumentsHost): void {
    const [status, message] = RESPONSES[error.code]
    super.catch(new AppError(status, error.code, message), host)
  }
}
