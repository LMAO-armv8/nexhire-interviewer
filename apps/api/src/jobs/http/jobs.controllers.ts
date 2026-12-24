import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, UseFilters } from '@nestjs/common'
import type { Request } from 'express'
import type { z } from 'zod'
import { IdPipe } from '../../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../../common/request.js'
import { ZodPipe } from '../../common/zod.pipe.js'
import { Public, RateLimit, Roles } from '../../security/decorators.js'
import { JobService } from '../application/job.service.js'
import { JobError } from '../domain/errors.js'
import { JobErrorFilter } from './job-error.filter.js'
import { createJobSchema, jobStatusSchema, updateJobSchema } from './job.schemas.js'

const jobId = new IdPipe(() => new JobError('JOB_NOT_FOUND'))
const openJobId = new IdPipe(() => new JobError('JOB_NOT_OPEN'))

@UseFilters(JobErrorFilter)
@Controller('public/jobs')
export class PublicJobsController {
  constructor(private readonly jobs: JobService) {}

  // Many candidates can share one address, for example at a college.
  @Public()
  @RateLimit({ name: 'public-job', windowSeconds: 60, perIp: 300 })
  @Get(':id')
  get(@Param('id', openJobId) id: string) {
    return this.jobs.getPublic(id)
  }
}

@Roles('RECRUITER')
@UseFilters(JobErrorFilter)
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.jobs.list(user)
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createJobSchema)) { organizationId, ...content }: z.output<typeof createJobSchema>) {
    return this.jobs.create(user, organizationId, content)
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', jobId) id: string) {
    return this.jobs.get(user, id)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', jobId) id: string, @Body(new ZodPipe(updateJobSchema)) content: z.output<typeof updateJobSchema>) {
    return this.jobs.update(user, id, content)
  }

  @Patch(':id/status')
  setStatus(@CurrentUser() user: AuthUser, @Param('id', jobId) id: string, @Body(new ZodPipe(jobStatusSchema)) body: z.output<typeof jobStatusSchema>) {
    return this.jobs.setStatus(user, id, body.status)
  }

  @Post(':id/deletion')
  @HttpCode(204)
  delete(@CurrentUser() user: AuthUser, @Param('id', jobId) id: string, @Req() req: Request) {
    return this.jobs.delete(user, id, callerOf(req).ip)
  }
}
