import { type ArgumentsHost, Catch } from '@nestjs/common'
import { ErrorFilter } from '../../common/error.filter.js'
import { AppError } from '../../common/errors.js'
import { InterviewError, type InterviewErrorCode } from '../domain/errors.js'

const RESPONSES: Record<InterviewErrorCode, [number, string]> = {
  INTERVIEW_NOT_FOUND: [404, 'Interview not found.'],
  INTERVIEW_CLOSED: [409, 'This interview is closed.'],
  CONSENT_REQUIRED: [409, 'Your consent is needed first.'],
  CONSENT_OUTDATED: [409, 'This text has changed. Please read the new version.'],
  SEGMENT_NOT_FOUND: [404, 'This recording does not exist.'],
  SEGMENT_CLOSED: [409, 'This recording is already finished.'],
  SEGMENT_LIMIT: [409, 'The recording was restarted too many times. Please contact the hiring team.'],
  STORAGE_NOT_CONFIGURED: [503, 'Recording is not set up on this server.'],
}

@Catch(InterviewError)
export class InterviewErrorFilter extends ErrorFilter {
  override catch(error: InterviewError, host: ArgumentsHost): void {
    const [status, message] = RESPONSES[error.code]
    super.catch(new AppError(status, error.code, message), host)
  }
}
