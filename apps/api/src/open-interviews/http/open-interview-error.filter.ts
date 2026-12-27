import { type ArgumentsHost, Catch } from '@nestjs/common'
import { ErrorFilter } from '../../common/error.filter.js'
import { AppError } from '../../common/errors.js'
import { OpenInterviewError, type OpenInterviewErrorCode } from '../domain/errors.js'

const RESPONSES: Record<OpenInterviewErrorCode, [number, string]> = {
  INTERVIEW_NOT_FOUND: [404, 'Interview not found.'],
  INTERVIEW_CLOSED: [409, 'This interview is closed.'],
  CONSENT_REQUIRED: [409, 'Your consent is needed first.'],
  RESUME_IN_USE: [409, 'Your questions are already prepared from the present resume.'],
  NOT_AVAILABLE: [409, 'New AI interviews cannot be paid at the moment. Please try again later.'],
  PAYMENT_NOT_VERIFIED: [409, 'We could not confirm the payment yet. If you paid, wait a few minutes and open this page again. You do not have to pay twice.'],
  PAYMENT_UNAVAILABLE: [503, 'We cannot take a payment right now. Please try again later. You have not paid anything.'],
  WEBHOOK_REFUSED: [401, 'The signature is missing or wrong.'],
  CANNOT_SCORE: [409, 'This interview cannot be scored now.'],
  SCORING_FAILED: [503, 'Scoring did not work. Your answers are saved. Please try again later.'],
  TALENT_NOT_FOUND: [404, 'Candidate not found.'],
  STATUS_CHANGED: [409, 'The status was changed meanwhile. Please load the page again.'],
  EMAIL_LIMIT: [429, 'You sent 60 emails in the last hour. Please try again later.'],
  EMAIL_NOT_SENT: [503, 'The email was not sent. Please try again later.'],
}

@Catch(OpenInterviewError)
export class OpenInterviewErrorFilter extends ErrorFilter {
  override catch(error: OpenInterviewError, host: ArgumentsHost): void {
    const [status, message] = RESPONSES[error.code]
    super.catch(new AppError(status, error.code, message), host)
  }
}
