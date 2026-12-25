import { createHash } from 'node:crypto'
import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, UseFilters } from '@nestjs/common'
import { APPLICATION_STATUSES, OPEN_EMAIL_STATUSES } from '@app/contracts'
import type { Request } from 'express'
import { z } from 'zod'
import { ApplicationErrorFilter } from '../../applications/http/application-error.filter.js'
import { resumeUploadSchema } from '../../applications/http/applications.controllers.js'
import { IdPipe } from '../../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../../common/request.js'
import { ZodPipe } from '../../common/zod.pipe.js'
import { AnyOrigin, Public, Roles } from '../../security/decorators.js'
import { OpenInterviewService } from '../application/open-interview.service.js'
import { PaymentService } from '../application/payment.service.js'
import { TalentService } from '../application/talent.service.js'
import { OpenInterviewError } from '../domain/errors.js'
import { OpenInterviewErrorFilter } from './open-interview-error.filter.js'

const interviewId = new IdPipe(() => new OpenInterviewError('INTERVIEW_NOT_FOUND'))
const talentId = new IdPipe(() => new OpenInterviewError('TALENT_NOT_FOUND'))
const paymentSchema = z.strictObject({ paymentId: z.string().min(1).max(100), signature: z.string().regex(/^[0-9a-f]{64}$/) })
const organizationId = z.guid().transform((v) => v.toLowerCase())
const statusSchema = z.strictObject({ organizationId, status: z.enum(APPLICATION_STATUSES), email: z.boolean().default(false) })
const emailSchema = z.strictObject({ organizationId, status: z.enum(OPEN_EMAIL_STATUSES) })
const page = new ZodPipe(z.coerce.number().int().min(1).max(10_000).catch(1))
const skill = new ZodPipe(z.string().trim().max(100).catch(''))

@Roles('CANDIDATE')
@UseFilters(OpenInterviewErrorFilter, ApplicationErrorFilter)
@Controller()
export class OpenInterviewsController {
  constructor(private readonly interviews: OpenInterviewService, private readonly payments: PaymentService) {}

  @Get('candidate/open-interviews')
  own(@CurrentUser() user: AuthUser) {
    return this.interviews.own(user)
  }

  @Post('candidate/open-interviews')
  start(@CurrentUser() user: AuthUser, @Body(new ZodPipe(resumeUploadSchema)) body: z.output<typeof resumeUploadSchema>) {
    return this.interviews.start(user, body)
  }

  @Post('open-interviews/:id/resume')
  @HttpCode(200)
  replaceResume(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Body(new ZodPipe(resumeUploadSchema)) body: z.output<typeof resumeUploadSchema>) {
    return this.interviews.replaceResume(user, id, body)
  }

  @Post('open-interviews/:id/checkout')
  @HttpCode(200)
  checkout(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.payments.checkout(user, id)
  }

  @Post('open-interviews/:id/payment')
  @HttpCode(204)
  confirm(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Body(new ZodPipe(paymentSchema)) body: z.output<typeof paymentSchema>) {
    return this.payments.confirm(user, id, body)
  }

  /** Can take a minute. */
  @Post('open-interviews/:id/score')
  @HttpCode(200)
  score(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.interviews.score(user, id)
  }
}

@UseFilters(OpenInterviewErrorFilter)
@Controller('payments')
export class PaymentWebhookController {
  constructor(private readonly payments: PaymentService) {}

  /** Called by Razorpay. The signature takes the place of login and origin. main.ts leaves the body as it came. */
  @Public()
  @AnyOrigin()
  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: Request, @Headers('x-razorpay-signature') signature = '', @Headers('x-razorpay-event-id') eventId?: string) {
    const raw: unknown = req.body
    if (!Buffer.isBuffer(raw)) throw new OpenInterviewError('WEBHOOK_REFUSED')
    await this.payments.webhook(raw, signature, eventId?.slice(0, 100) ?? createHash('sha256').update(raw).digest('hex'))
    return { received: true }
  }
}

@Roles('RECRUITER')
@UseFilters(OpenInterviewErrorFilter)
@Controller('talent')
export class TalentController {
  constructor(private readonly talent: TalentService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('skill', skill) wanted: string, @Query('page', page) number: number) {
    return this.talent.list(user, wanted, number)
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', talentId) id: string) {
    return this.talent.get(user, id)
  }

  @Patch(':id/status')
  setStatus(@CurrentUser() user: AuthUser, @Param('id', talentId) id: string, @Body(new ZodPipe(statusSchema)) body: z.output<typeof statusSchema>, @Req() req: Request) {
    return this.talent.setStatus(user, id, body, callerOf(req).ip)
  }

  @Post(':id/status-email')
  @HttpCode(200)
  sendStatusEmail(@CurrentUser() user: AuthUser, @Param('id', talentId) id: string, @Body(new ZodPipe(emailSchema)) body: z.output<typeof emailSchema>) {
    return this.talent.sendStatusEmail(user, id, body)
  }

  /** POST, because every opening is logged. */
  @Post(':id/resume/open')
  @HttpCode(200)
  openResume(@CurrentUser() user: AuthUser, @Param('id', talentId) id: string, @Req() req: Request) {
    return this.talent.openResume(user, id, callerOf(req).ip)
  }
}
