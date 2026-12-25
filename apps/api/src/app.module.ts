import { Module } from '@nestjs/common'
import { APP_FILTER, APP_GUARD } from '@nestjs/core'
import { AdminModule } from './admin/admin.module.js'
import { ApplicationsModule } from './applications/applications.module.js'
import { AuthModule } from './auth/auth.module.js'
import { CandidateModule } from './candidate/candidate.module.js'
import { ErrorFilter } from './common/error.filter.js'
import { CoreModule } from './core.module.js'
import { InterviewsModule } from './interviews/interviews.module.js'
import { JobsModule } from './jobs/jobs.module.js'
import { OpenInterviewsModule } from './open-interviews/open-interviews.module.js'
import { OrganizationsModule } from './organizations/organizations.module.js'
import { PlatformModule } from './platform/platform.module.js'
import { AuthGuard, OriginGuard, RateLimitGuard, RolesGuard } from './security/guards.js'

@Module({
  imports: [CoreModule, AuthModule, CandidateModule, AdminModule, PlatformModule, OrganizationsModule, InterviewsModule, JobsModule, ApplicationsModule, OpenInterviewsModule],
  providers: [
    { provide: APP_FILTER, useClass: ErrorFilter },
    // Global and in this order. Every route is protected unless marked @Public().
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
