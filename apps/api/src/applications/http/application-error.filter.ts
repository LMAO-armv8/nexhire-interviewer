import { type ArgumentsHost, Catch } from '@nestjs/common'
import { ErrorFilter } from '../../common/error.filter.js'
import { AppError } from '../../common/errors.js'
import { ApplicationError, type ApplicationErrorCode } from '../domain/errors.js'

const RESPONSES: Record<ApplicationErrorCode, [number, string]> = {
  APPLICATION_NOT_FOUND: [404, 'Application not found.'],
  JOB_NOT_FOUND: [404, 'Job not found.'],
  JOB_NOT_OPEN: [409, 'This job is not open for applications.'],
  ALREADY_APPLIED: [409, 'You already applied for this job.'],
  RESUME_MISSING: [409, 'Your file did not arrive. Please choose it again.'],
  RESUME_NOT_ACCEPTED: [400, 'We could not accept this file. Use a PDF or Word (.docx) file of up to 5 MB.'],
  CANNOT_SCORE: [409, 'This interview cannot be scored now.'],
  STATUS_CHANGED: [409, 'The status was changed meanwhile. Please load the page again.'],
  EMAIL_LIMIT: [429, 'You sent 60 emails in the last hour. Please try again later.'],
  EMAIL_NOT_SENT: [503, 'The email was not sent. Please try again later.'],
  SCORING_FAILED: [503, 'Scoring did not work. The answers are saved. Please try again later.'],
}

@Catch(ApplicationError)
export class ApplicationErrorFilter extends ErrorFilter {
  override catch(error: ApplicationError, host: ArgumentsHost): void {
    const [status, message] = RESPONSES[error.code]
    super.catch(new AppError(status, error.code, message), host)
  }
}
