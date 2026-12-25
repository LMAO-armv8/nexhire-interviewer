import { Module } from '@nestjs/common'
import { ResumeIntake } from '../applications/application/resume-intake.js'
import { ApplicationsModule } from '../applications/applications.module.js'
import { GcsResumeStorage } from '../applications/infrastructure/gcs-resume.storage.js'
import { reportTo } from '../common/report.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'
import { InterviewService } from '../interviews/application/interview.service.js'
import { InterviewsModule } from '../interviews/interviews.module.js'
import { InterviewEngine } from '../live/interview-engine.js'
import { ResendSender } from '../mail/resend.sender.js'
import { OpenInterviewService } from './application/open-interview.service.js'
import { PaymentService } from './application/payment.service.js'
import { TalentService } from './application/talent.service.js'
import { OpenInterviewsController, PaymentWebhookController, TalentController } from './http/open-interviews.controllers.js'
import { PostgresOpenInterviewRepository } from './infrastructure/postgres-open-interview.repository.js'
import { PostgresTalentRepository } from './infrastructure/postgres-talent.repository.js'
import { RazorpayGateway } from './infrastructure/razorpay.gateway.js'

const report = reportTo('OpenInterviews')
const isAvailable = (env: Env) => env.OPEN_INTERVIEWS === 'on'

/** Interviews without a job: the candidate pays, and all recruiters see the scored result. */
@Module({
  imports: [ApplicationsModule, InterviewsModule],
  controllers: [OpenInterviewsController, PaymentWebhookController, TalentController],
  providers: [
    { provide: PostgresOpenInterviewRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresOpenInterviewRepository(db) },
    { provide: PostgresTalentRepository, inject: [DatabaseService], useFactory: (db: DatabaseService) => new PostgresTalentRepository(db) },
    { provide: RazorpayGateway, inject: [ENV], useFactory: (env: Env) => new RazorpayGateway(env, report) },
    {
      provide: OpenInterviewService, inject: [PostgresOpenInterviewRepository, InterviewService, ResumeIntake, InterviewEngine, ENV],
      useFactory: (open: PostgresOpenInterviewRepository, interviews: InterviewService, resumes: ResumeIntake, scorer: InterviewEngine, env: Env) =>
        new OpenInterviewService(open, interviews, resumes, scorer, isAvailable(env), report),
    },
    {
      provide: PaymentService, inject: [PostgresOpenInterviewRepository, RazorpayGateway, InterviewService, ENV],
      useFactory: (open: PostgresOpenInterviewRepository, gateway: RazorpayGateway, interviews: InterviewService, env: Env) =>
        new PaymentService(open, gateway, interviews, isAvailable(env), report),
    },
    {
      provide: TalentService, inject: [PostgresTalentRepository, GcsResumeStorage, ResendSender],
      useFactory: (talent: PostgresTalentRepository, storage: GcsResumeStorage, emails: ResendSender) => new TalentService(talent, storage, emails),
    },
  ],
})
export class OpenInterviewsModule {}
