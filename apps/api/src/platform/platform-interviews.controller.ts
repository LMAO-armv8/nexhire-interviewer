import { Controller, Get, HttpCode, Param, Post, Query, Req, UseFilters } from '@nestjs/common'
import type { Request } from 'express'
import { IdPipe } from '../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { RecordingService } from '../interviews/application/recording.service.js'
import { InterviewError } from '../interviews/domain/errors.js'
import { InterviewErrorFilter } from '../interviews/http/interview-error.filter.js'
import { Roles } from '../security/decorators.js'
import { type InterviewFilter, interviewFilterSchema } from './platform.schemas.js'
import { PlatformInterviewsService, resultNotFound } from './platform-interviews.service.js'

@Roles('PLATFORM_ADMIN')
@Controller('platform/interviews')
export class PlatformInterviewsController {
  constructor(private readonly interviews: PlatformInterviewsService, private readonly recordings: RecordingService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query(new ZodPipe(interviewFilterSchema)) filter: InterviewFilter, @Req() req: Request) {
    return this.interviews.list(actor, filter, callerOf(req))
  }

  /** POST, because every opening is logged. */
  @Post(':id/result/open')
  @HttpCode(200)
  openResult(@CurrentUser() actor: AuthUser, @Param('id', new IdPipe(resultNotFound)) id: string, @Req() req: Request) {
    return this.interviews.openResult(actor, id, callerOf(req))
  }

  /** Only when the candidate agreed to a text that names platform admins. */
  @UseFilters(InterviewErrorFilter)
  @Post(':id/recording/open')
  @HttpCode(200)
  openRecording(@CurrentUser() actor: AuthUser, @Param('id', new IdPipe(() => new InterviewError('INTERVIEW_NOT_FOUND'))) id: string, @Req() req: Request) {
    return this.recordings.openForPlatform(actor, id, callerOf(req).ip)
  }
}
