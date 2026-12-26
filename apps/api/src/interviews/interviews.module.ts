import { Module } from '@nestjs/common'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { CallRooms } from '../live/call-rooms.js'
import { InterviewEngine } from '../live/interview-engine.js'
import { CallService } from './application/call.service.js'
import { InterviewService } from './application/interview.service.js'
import type { InterviewRepository, LiveCalls, QuestionEngine, RecordingStorage } from './application/ports.js'
import { RecordingService } from './application/recording.service.js'
import { InterviewsController } from './http/interviews.controller.js'
import { GcsRecordingStorage } from './infrastructure/gcs-recording.storage.js'
import { PostgresInterviewRepository } from './infrastructure/postgres-interview.repository.js'

const report = reportTo('Interviews')

/** The services are plain classes, so they are put together here. */
@Module({
  controllers: [InterviewsController],
  providers: [
    { provide: PostgresInterviewRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresInterviewRepository(db) },
    { provide: GcsRecordingStorage, inject: [ENV], useFactory: (env: Env) => new GcsRecordingStorage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT }) },
    { provide: InterviewEngine, inject: [ENV], useFactory: (env: Env) => new InterviewEngine(env, report) },
    { provide: CallRooms, inject: [ENV], useFactory: (env: Env) => new CallRooms(env, report) },
    {
      provide: InterviewService, inject: [PostgresInterviewRepository, GcsRecordingStorage, CallRooms],
      useFactory: (interviews: InterviewRepository, storage: RecordingStorage, calls: LiveCalls) => new InterviewService(interviews, storage, calls, report),
    },
    {
      provide: CallService, inject: [PostgresInterviewRepository, GcsRecordingStorage, InterviewEngine, CallRooms],
      useFactory: (interviews: InterviewRepository, storage: RecordingStorage, engine: QuestionEngine, calls: LiveCalls) => new CallService(interviews, storage, engine, calls),
    },
    {
      provide: RecordingService, inject: [InterviewService, PostgresInterviewRepository, GcsRecordingStorage, CallRooms, ENV],
      useFactory: (access: InterviewService, interviews: InterviewRepository, storage: RecordingStorage, calls: LiveCalls, env: Env) =>
        new RecordingService(access, interviews, storage, calls, report, env.RECORDING_QUIET_SECONDS * 1000),
    },
  ],
  exports: [InterviewService, RecordingService],
})
export class InterviewsModule {}
