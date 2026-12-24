import { Module } from '@nestjs/common'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { ApplicantService, CandidateApplicationService } from './application/application.service.js'
import type { ApplicationRepository, ResumeStorage } from './application/ports.js'
import { ApplicantsController, CandidateApplicationsController } from './http/applications.controllers.js'
import { GcsResumeStorage } from './infrastructure/gcs-resume.storage.js'
import { PostgresApplicationRepository } from './infrastructure/postgres-application.repository.js'

/** The services are plain classes, so they are put together here. */
@Module({
  controllers: [CandidateApplicationsController, ApplicantsController],
  providers: [
    { provide: PostgresApplicationRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresApplicationRepository(db) },
    { provide: GcsResumeStorage, inject: [ENV], useFactory: (env: Env) => new GcsResumeStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    {
      provide: CandidateApplicationService, inject: [PostgresApplicationRepository, GcsResumeStorage],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage) => new CandidateApplicationService(applications, storage, reportTo('Applications')),
    },
    {
      provide: ApplicantService, inject: [PostgresApplicationRepository, GcsResumeStorage],
      useFactory: (applications: ApplicationRepository, storage: ResumeStorage) => new ApplicantService(applications, storage),
    },
  ],
})
export class ApplicationsModule {}
