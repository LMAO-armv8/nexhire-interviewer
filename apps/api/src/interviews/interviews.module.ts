import { Logger, Module } from '@nestjs/common'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { InterviewService } from './application/interview.service.js'
import type { InterviewRepository, RecordingStorage, Report } from './application/ports.js'
import { RecordingService } from './application/recording.service.js'
import { InterviewsController } from './http/interviews.controller.js'
import { GcsRecordingStorage } from './infrastructure/gcs-recording.storage.js'
import { PostgresInterviewRepository } from './infrastructure/postgres-interview.repository.js'

const logger = new Logger('Interviews')
const report: Report = (message, error) => logger.error(`${message}: ${error instanceof Error ? error.message : 'unknown error'}`)

/** The services are plain classes, so they are put together here. */
@Module({
  controllers: [InterviewsController],
  providers: [
    { provide: PostgresInterviewRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresInterviewRepository(db) },
    { provide: GcsRecordingStorage, inject: [ENV], useFactory: (env: Env) => new GcsRecordingStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    {
      provide: InterviewService, inject: [PostgresInterviewRepository, GcsRecordingStorage],
      useFactory: (interviews: InterviewRepository, storage: RecordingStorage) => new InterviewService(interviews, storage, report),
    },
    {
      provide: RecordingService, inject: [InterviewService, PostgresInterviewRepository, GcsRecordingStorage, ENV],
      useFactory: (access: InterviewService, interviews: InterviewRepository, storage: RecordingStorage, env: Env) =>
        new RecordingService(access, interviews, storage, report, env.RECORDING_QUIET_SECONDS * 1000),
    },
  ],
})
export class InterviewsModule {}
