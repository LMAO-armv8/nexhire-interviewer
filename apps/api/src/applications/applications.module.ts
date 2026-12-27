import { Module } from '@nestjs/common'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { CallRooms } from '../live/call-rooms.js'
import { InterviewEngine } from '../live/interview-engine.js'
import { ResendSender } from '../mail/resend.sender.js'
import { ApplicantService, CandidateApplicationService } from './application/application.service.js'
import type { AnswerScorer, ApplicationRepository, EmailSender, ResumeStorage } from './application/ports.js'
import { ResumeIntake } from './application/resume-intake.js'
import { ApplicantsController, CandidateApplicationsController, RecruiterController } from './http/applications.controllers.js'
import { GcsResumeStorage } from './infrastructure/gcs-resume.storage.js'
import { PostgresApplicationRepository } from './infrastructure/postgres-application.repository.js'
import { PostgresCandidateRepository } from './infrastructure/postgres-candidate.repository.js'

const report = reportTo('Applications')

/** The services are plain classes, so they are put together here. */
@Module({
  controllers: [CandidateApplicationsController, ApplicantsController, RecruiterController],
  providers: [
    { provide: PostgresApplicationRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresApplicationRepository(db) },
    { provide: PostgresCandidateRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresCandidateRepository(db) },
    { provide: GcsResumeStorage, inject: [ENV], useFactory: (env: Env) => new GcsResumeStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    { provide: ResumeIntake, inject: [GcsResumeStorage], useFactory: (storage: ResumeStorage) => new ResumeIntake(storage, report) },
    { provide: InterviewEngine, inject: [ENV], useFactory: (env: Env) => new InterviewEngine(env, report) },
    { provide: CallRooms, inject: [ENV], useFactory: (env: Env) => new CallRooms(env, report) },
    { provide: ResendSender, inject: [ENV], useFactory: (env: Env) => new ResendSender(env, report) },
    {
      provide: CandidateApplicationService, inject: [PostgresApplicationRepository, GcsResumeStorage, ResumeIntake, CallRooms],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage, resumes: ResumeIntake, calls: CallRooms) => new CandidateApplicationService(applications, storage, resumes, calls, report),
    },
    {
      provide: ApplicantService, inject: [PostgresApplicationRepository, GcsResumeStorage, InterviewEngine, ResendSender],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage, scorer: AnswerScorer, emails: EmailSender) => new ApplicantService(applications, storage, scorer, emails),
    },
  ],
  // Interviews without a job need the same.
  exports: [GcsResumeStorage, ResumeIntake, InterviewEngine, ResendSender],
})
export class ApplicationsModule {}
