import { Body, Controller, Get, HttpCode, Param, Post, Req, UseFilters } from '@nestjs/common'
import { RECORDING } from '@app/contracts'
import type { Request } from 'express'
import { z } from 'zod'
import { IdPipe } from '../../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../../common/request.js'
import { ZodPipe } from '../../common/zod.pipe.js'
import { Roles } from '../../security/decorators.js'
import { CallService } from '../application/call.service.js'
import { InterviewService } from '../application/interview.service.js'
import { RecordingService } from '../application/recording.service.js'
import { InterviewError } from '../domain/errors.js'
import { InterviewErrorFilter } from './interview-error.filter.js'

const interviewId = new IdPipe(() => new InterviewError('INTERVIEW_NOT_FOUND'))
const consentSchema = z.strictObject({ version: z.string().min(1).max(40) })
const startSchema = z.strictObject({ contentType: z.enum(RECORDING.contentTypes) })
const segment = z.number().int().min(1).max(RECORDING.maxSegments)
/** `parts` is null when the recording stopped before the interview ended. */
const finishSchema = z.strictObject({ segment, parts: z.number().int().min(0).max(RECORDING.maxParts).nullable() })
const reportSchema = z.strictObject({
  sizes: z.array(z.number().int().min(1).max(RECORDING.maxPartBytes)).max(RECORDING.maxParts),
  milliseconds: z.number().int().min(0).max(24 * 60 * 60_000), cutOff: z.boolean(),
})
const segmentParam = new ZodPipe(z.coerce.number().pipe(segment))
const partParam = new ZodPipe(z.coerce.number().int().min(1).max(RECORDING.maxParts))

@UseFilters(InterviewErrorFilter)
@Controller('interviews/:id')
export class InterviewsController {
  constructor(private readonly interviews: InterviewService, private readonly calls: CallService, private readonly recordings: RecordingService) {}

  @Roles('CANDIDATE', 'RECRUITER')
  @Get()
  get(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.interviews.get(user, id)
  }

  @Roles('CANDIDATE')
  @Post('consent')
  @HttpCode(200)
  consent(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Body(new ZodPipe(consentSchema)) body: z.output<typeof consentSchema>) {
    return this.interviews.giveConsent(user, id, body.version)
  }

  @Roles('CANDIDATE')
  @Post('withdrawal')
  @HttpCode(200)
  withdraw(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.interviews.withdrawConsent(user, id)
  }

  /** Can take a minute. A second request meanwhile answers PREPARING. */
  @Roles('CANDIDATE')
  @Post('prepare')
  @HttpCode(200)
  prepare(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.calls.prepare(user, id)
  }

  @Roles('CANDIDATE')
  @Post('call')
  @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.calls.join(user, id)
  }

  @Roles('CANDIDATE')
  @Post('recording/segments')
  start(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Body(new ZodPipe(startSchema)) body: z.output<typeof startSchema>) {
    return this.recordings.start(user, id, body.contentType)
  }

  @Roles('CANDIDATE')
  @Post('recording/segments/:segment/parts/:part')
  @HttpCode(200)
  uploadLink(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Param('segment', segmentParam) segment: number, @Param('part', partParam) part: number) {
    return this.recordings.uploadLink(user, id, segment, part)
  }

  /** Answers whether the whole segment is in storage. Reads the video, so it can take some seconds. */
  @Roles('CANDIDATE')
  @Post('recording/segments/:segment/end')
  @HttpCode(200)
  end(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Param('segment', segmentParam) segment: number, @Body(new ZodPipe(reportSchema)) body: z.output<typeof reportSchema>) {
    return this.recordings.end(user, id, segment, body)
  }

  @Roles('CANDIDATE')
  @Post('recording/finish')
  @HttpCode(204)
  finish(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Body(new ZodPipe(finishSchema)) body: z.output<typeof finishSchema>) {
    return this.recordings.finish(user, id, body.segment, body.parts)
  }

  /** Says only whether there is a recording, so it is not logged. */
  @Roles('RECRUITER')
  @Get('recording')
  status(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string) {
    return this.recordings.status(user, id)
  }

  /** POST, because every opening is logged. */
  @Roles('RECRUITER')
  @Post('recording/open')
  @HttpCode(200)
  open(@CurrentUser() user: AuthUser, @Param('id', interviewId) id: string, @Req() req: Request) {
    return this.recordings.open(user, id, callerOf(req).ip)
  }
}
