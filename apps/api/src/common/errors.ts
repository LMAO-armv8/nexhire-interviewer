import { HttpException } from '@nestjs/common'

/** An error that is safe to show to the client. */
export class AppError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details: { fields?: Record<string, string>; retryAfter?: number } = {},
  ) {
    super(message, status)
  }
}

export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.')
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have access to this resource.')
export const accountDisabled = () =>
  new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact support for help.')
export const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.')
export const invalidLink = () =>
  new AppError(400, 'INVALID_OR_EXPIRED_LINK', 'This link is invalid or has expired. Request a new one.')
export const serviceUnavailable = () =>
  new AppError(503, 'SERVICE_UNAVAILABLE', 'The service is temporarily unavailable. Please try again shortly.')
