import { Module } from '@nestjs/common'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { CallRooms } from '../live/call-rooms.js'
import { InterviewEngine } from '../live/interview-engine.js'
import { ResendSender } from '../mail/resend.sender.js'
import { ApplicantService, CandidateApplicationService } from './application/application.service.js'
import type { AnswerScorer, ApplicationRepository, EmailSender, ResumeStorage } from './application/ports.js'
import { ApplicantsController, CandidateApplicationsController } from './http/applications.controllers.js'
import { GcsResumeStorage } from './infrastructure/gcs-resume.storage.js'
import { PostgresApplicationRepository } from './infrastructure/postgres-application.repository.js'

const report = reportTo('Applications')

/** The services are plain classes, so they are put together here. */
@Module({
  controllers: [CandidateApplicationsController, ApplicantsController],
  providers: [
    { provide: PostgresApplicationRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresApplicationRepository(db) },
    { provide: GcsResumeStorage, inject: [ENV], useFactory: (env: Env) => new GcsResumeStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    { provide: InterviewEngine, inject: [ENV], useFactory: (env: Env) => new InterviewEngine(env, report) },
    { provide: CallRooms, inject: [ENV], useFactory: (env: Env) => new CallRooms(env, report) },
    { provide: ResendSender, inject: [ENV], useFactory: (env: Env) => new ResendSender(env, report) },
    {
      provide: CandidateApplicationService, inject: [PostgresApplicationRepository, GcsResumeStorage, CallRooms],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage, calls: CallRooms) => new CandidateApplicationService(applications, storage, calls, report),
    },
    {
      provide: ApplicantService, inject: [PostgresApplicationRepository, GcsResumeStorage, InterviewEngine, ResendSender],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage, scorer: AnswerScorer, emails: EmailSender) => new ApplicantService(applications, storage, scorer, emails),
    },
  ],
})
export class ApplicationsModule {}
