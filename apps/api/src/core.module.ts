import { Global, Module } from '@nestjs/common'
import { AuditService } from './audit/audit.service.js'
import { ENV, loadEnv } from './config/env.js'
import { DatabaseService } from './database/database.service.js'
import { SessionCookies } from './security/cookies.js'
import { TokenService } from './security/token.service.js'
import { SupabaseAuthService } from './supabase/supabase-auth.service.js'

const providers = [{ provide: ENV, useFactory: () => loadEnv() }, DatabaseService, AuditService, SupabaseAuthService, TokenService, SessionCookies]

/** Services shared by every feature module. */
@Global()
@Module({ providers, exports: providers })
export class CoreModule {}
