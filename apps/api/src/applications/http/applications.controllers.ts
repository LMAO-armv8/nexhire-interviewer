import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, UseFilters } from '@nestjs/common'
import { APPLICATION_STATUSES, CANDIDATE_SORTS, INTERVIEW_STATUSES, RESUME, type ResumeKind, STAGES } from '@app/contracts'
import type { Request } from 'express'
import { z } from 'zod'
import { IdPipe } from '../../common/id.pipe.js'
import { type AuthUser, callerOf, CurrentUser } from '../../common/request.js'
import { line } from '../../common/text.js'
import { none, ZodPipe } from '../../common/zod.pipe.js'
import { RateLimit, Roles } from '../../security/decorators.js'
import { ApplicantService, CandidateApplicationService } from '../application/application.service.js'
import { ResumeIntake } from '../application/resume-intake.js'
import { ApplicationError } from '../domain/errors.js'
import { PostgresCandidateRepository } from '../infrastructure/postgres-candidate.repository.js'
import { ApplicationErrorFilter } from './application-error.filter.js'

const applicationId = new IdPipe(() => new ApplicationError('APPLICATION_NOT_FOUND'))
const jobId = new IdPipe(() => new ApplicationError('JOB_NOT_FOUND'))
const openJobId = new IdPipe(() => new ApplicationError('JOB_NOT_OPEN'))
const uploadSchema = z.strictObject({ kind: z.enum(Object.keys(RESUME.types) as [ResumeKind, ...ResumeKind[]]) })
/** A resume that the browser has uploaded. */
export const resumeUploadSchema = z.strictObject({ uploadId: z.guid().transform((v) => v.toLowerCase()), fileName: z.string().min(1).max(255) })
const statusSchema = z.strictObject({ status: z.enum(APPLICATION_STATUSES), email: z.boolean().default(false) })
const emailSchema = z.strictObject({ status: z.enum(APPLICATION_STATUSES) })
const searchSchema = z.strictObject({
  search: line(254).default(''),
  jobId: none(z.guid('Not a valid ID.')),
  stage: none(z.enum(STAGES)),
  interview: none(z.enum(INTERVIEW_STATUSES)),
  scored: z.stringbool().default(false),
  sort: z.enum(CANDIDATE_SORTS).default('newest'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
const page = new ZodPipe(z.coerce.number().int().min(1).max(10_000).catch(1))

@Roles('CANDIDATE')
@UseFilters(ApplicationErrorFilter)
@Controller()
export class CandidateApplicationsController {
  constructor(private readonly applications: CandidateApplicationService, private readonly resumes: ResumeIntake) {}

  @Get('candidate/applications')
  own(@CurrentUser() user: AuthUser) {
    return this.applications.own(user)
  }

  // Many candidates can share one address, for example at a college.
  @RateLimit({ name: 'resume-upload', windowSeconds: 3600, perIp: 300 })
  @Post('candidate/resume-uploads')
  uploadLink(@CurrentUser() user: AuthUser, @Body(new ZodPipe(uploadSchema)) body: z.output<typeof uploadSchema>) {
    return this.resumes.uploadLink(user, body.kind)
  }

  // Each application opens an interview, which costs money.
  @RateLimit({ name: 'apply', windowSeconds: 3600, perIp: 300 })
  @Post('jobs/:id/applications')
  apply(@CurrentUser() user: AuthUser, @Param('id', openJobId) id: string, @Body(new ZodPipe(resumeUploadSchema)) body: z.output<typeof resumeUploadSchema>) {
    return this.applications.apply(user, id, body)
  }

  @Post('applications/:id/withdrawal')
  @HttpCode(200)
  withdraw(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string) {
    return this.applications.withdraw(user, id)
  }
}

/** Read-only, over all jobs of the recruiter's organizations. */
@Roles('RECRUITER')
@Controller('recruiter')
export class RecruiterController {
  constructor(private readonly candidates: PostgresCandidateRepository) {}

  @Get('overview')
  overview(@CurrentUser() user: AuthUser) {
    return this.candidates.overview(user)
  }

  @Get('candidates')
  search(@CurrentUser() user: AuthUser, @Query(new ZodPipe(searchSchema)) filter: z.output<typeof searchSchema>) {
    return this.candidates.search(user, filter)
  }
}

@Roles('RECRUITER')
@UseFilters(ApplicationErrorFilter)
@Controller()
export class ApplicantsController {
  constructor(private readonly applicants: ApplicantService) {}

  @Get('jobs/:id/applicants')
  list(@CurrentUser() user: AuthUser, @Param('id', jobId) id: string, @Query('page', page) number: number) {
    return this.applicants.list(user, id, number)
  }

  @Get('applications/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string) {
    return this.applicants.get(user, id)
  }

  @Patch('applications/:id/status')
  setStatus(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string, @Body(new ZodPipe(statusSchema)) body: z.output<typeof statusSchema>, @Req() req: Request) {
    return this.applicants.setStatus(user, id, body, callerOf(req).ip)
  }

  @Post('applications/:id/status-email')
  @HttpCode(200)
  sendStatusEmail(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string, @Body(new ZodPipe(emailSchema)) body: z.output<typeof emailSchema>) {
    return this.applicants.sendStatusEmail(user, id, body.status)
  }

  /** Can take a minute. */
  @Post('applications/:id/score')
  @HttpCode(200)
  score(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string) {
    return this.applicants.score(user, id)
  }

  /** POST, because every opening is logged. */
  @Post('applications/:id/resume/open')
  @HttpCode(200)
  openResume(@CurrentUser() user: AuthUser, @Param('id', applicationId) id: string, @Req() req: Request) {
    return this.applicants.openResume(user, id, callerOf(req).ip)
  }
}
