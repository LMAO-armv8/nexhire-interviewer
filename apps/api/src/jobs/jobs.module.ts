import { Module } from '@nestjs/common'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { GcsStorage } from '../storage/gcs.storage.js'
import { JobService } from './application/job.service.js'
import type { JobFiles, JobRepository } from './application/ports.js'
import { JobsController, PublicJobsController } from './http/jobs.controllers.js'
import { PostgresJobRepository } from './infrastructure/postgres-job.repository.js'

/** The service is a plain class, so it is put together here. */
@Module({
  controllers: [PublicJobsController, JobsController],
  providers: [
    { provide: PostgresJobRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresJobRepository(db) },
    { provide: GcsStorage, inject: [ENV], useFactory: (env: Env) => new GcsStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    { provide: JobService, inject: [PostgresJobRepository, GcsStorage], useFactory: (jobs: JobRepository, files: JobFiles) => new JobService(jobs, files, reportTo('Jobs')) },
  ],
})
export class JobsModule {}
