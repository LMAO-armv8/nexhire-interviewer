import { type ArgumentsHost, Catch } from '@nestjs/common'
import { ErrorFilter } from '../../common/error.filter.js'
import { AppError } from '../../common/errors.js'
import { InterviewError, type InterviewErrorCode } from '../domain/errors.js'

const RESPONSES: Record<InterviewErrorCode, [number, string]> = {
  INTERVIEW_NOT_FOUND: [404, 'Interview not found.'],
  INTERVIEW_CLOSED: [409, 'This interview is closed.'],
  CONSENT_REQUIRED: [409, 'Your consent is needed first.'],
  CONSENT_OUTDATED: [409, 'This text has changed. Please read the new version.'],
  PAYMENT_REQUIRED: [409, 'This interview is not paid yet.'],
  SEGMENT_NOT_FOUND: [404, 'This recording does not exist.'],
  SEGMENT_CLOSED: [409, 'This recording is already finished.'],
  SEGMENT_LIMIT: [409, 'The recording was restarted too many times. Please contact the hiring team.'],
  RECORDING_NOT_SHARED: [409, 'You cannot open this recording. The text that the candidate agreed to did not say that platform admins can see it.'],
  NOT_PLATFORM_ADMIN: [403, 'You do not have access to this.'],
  RECORDING_REQUIRED: [409, 'The recording must be on first.'],
  NOT_PREPARED: [409, 'Your interview is not ready yet. Load this page again.'],
  CALL_UNAVAILABLE: [503, 'We cannot start a call right now. Please come back later. Your interview stays open.'],
}

@Catch(InterviewError)
export class InterviewErrorFilter extends ErrorFilter {
  override catch(error: InterviewError, host: ArgumentsHost): void {
    const [status, message] = RESPONSES[error.code]
    super.catch(new AppError(status, error.code, message), host)
  }
}
