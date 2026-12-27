import { Controller, Get, Query, Req } from '@nestjs/common'
import type { Request } from 'express'
import { type AuthUser, callerOf, CurrentUser } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { Roles } from '../security/decorators.js'
import { analyticsFilterSchema, type AuditFilter, auditFilterSchema, type JobFilter, jobFilterSchema, type PeopleFilter, peopleFilterSchema } from './platform.schemas.js'
import { PlatformInsightsService } from './platform-insights.service.js'

/** Read-only numbers and lists of the whole platform. */
@Roles('PLATFORM_ADMIN')
@Controller('platform')
export class PlatformInsightsController {
  constructor(private readonly insights: PlatformInsightsService) {}

  @Get('overview')
  overview(@CurrentUser() actor: AuthUser) {
    return this.insights.overview(actor)
  }

  @Get('analytics')
  analytics(@CurrentUser() actor: AuthUser, @Query(new ZodPipe(analyticsFilterSchema)) { organizationId }: { organizationId: string | null }) {
    return this.insights.analytics(actor, organizationId)
  }

  @Get('people')
  people(@CurrentUser() actor: AuthUser, @Query(new ZodPipe(peopleFilterSchema)) filter: PeopleFilter, @Req() req: Request) {
    return this.insights.people(actor, filter, callerOf(req))
  }

  @Get('jobs')
  jobs(@CurrentUser() actor: AuthUser, @Query(new ZodPipe(jobFilterSchema)) filter: JobFilter) {
    return this.insights.jobs(actor, filter)
  }

  @Get('audit')
  audit(@CurrentUser() actor: AuthUser, @Query(new ZodPipe(auditFilterSchema)) filter: AuditFilter) {
    return this.insights.audit(actor, filter)
  }
}
