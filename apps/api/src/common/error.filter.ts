import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common'
import type { Request, Response } from 'express'
import { AppError } from './errors.js'

const GENERIC: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'The request is not valid.'],
  404: ['NOT_FOUND', 'Not found.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request is too large.'],
}

/** One error shape for every response. Internal details stay in the server log. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error')

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp()
    const res = http.getResponse<Response>()
    const req = http.getRequest<Request>()
    if (res.headersSent) return

    if (error instanceof AppError) {
      if (error.details.retryAfter) res.setHeader('Retry-After', String(error.details.retryAfter))
      res.status(error.getStatus()).json({ error: { code: error.code, message: error.message, ...error.details } })
      return
    }
    const raw = error instanceof HttpException ? error.getStatus() : Number((error as { status?: unknown } | null)?.status)
    const known = GENERIC[raw]
    if (known) {
      res.status(raw).json({ error: { code: known[0], message: known[1] } })
      return
    }
    // Path without the query string, and no body: either could hold a secret.
    this.logger.error(`${req.method} ${req.path}: ${error instanceof Error ? (error.stack ?? error.message) : 'unknown error'}`)
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } })
  }
}
