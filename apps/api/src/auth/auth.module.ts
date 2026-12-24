import { Module } from '@nestjs/common'
import { AdminAuthController, CandidateAuthController, SessionController } from './auth.controllers.js'
import { AuthService } from './auth.service.js'

@Module({ controllers: [CandidateAuthController, AdminAuthController, SessionController], providers: [AuthService] })
export class AuthModule {}
