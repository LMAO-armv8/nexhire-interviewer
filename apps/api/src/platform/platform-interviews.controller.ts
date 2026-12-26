import { Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common'
import type { Request } from 'express'
import { IdPipe } from '../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { Roles } from '../security/decorators.js'
import { type InterviewFilter, interviewFilterSchema } from './platform.schemas.js'
import { PlatformInterviewsService, resultNotFound } from './platform-interviews.service.js'

@Roles('PLATFORM_ADMIN')
@Controller('platform/interviews')
export class PlatformInterviewsController {
  constructor(private readonly interviews: PlatformInterviewsService) {}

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
}
