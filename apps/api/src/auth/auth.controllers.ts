import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { callerOf } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { SessionCookies } from '../security/cookies.js'
import { Public, RateLimit } from '../security/decorators.js'
import { AuthService, publicUser } from './auth.service.js'
import {
  type EmailInput, emailSchema, type LoginInput, loginSchema, type RegisterInput, registerSchema,
  type SetPasswordInput, setPasswordSchema, type VerifyEmailInput, verifyEmailSchema,
} from './dto/auth.schemas.js'

const QUARTER_HOUR = 900
const HOUR = 3600
const EMAIL_SENT = { message: 'If the address can be used, we have sent an email with the next step.' }

@Public()
@Controller('auth/candidate')
export class CandidateAuthController {
  constructor(private readonly auth: AuthService, private readonly cookies: SessionCookies) {}

  @Post('register')
  @HttpCode(202)
  @RateLimit({ name: 'register', windowSeconds: HOUR, perIp: 20, perEmail: 5 })
  async register(@Body(new ZodPipe(registerSchema)) body: RegisterInput, @Req() req: Request) {
    await this.auth.registerCandidate(body, callerOf(req))
    return EMAIL_SENT
  }

  @Post('verify-email')
  @HttpCode(200)
  @RateLimit({ name: 'link', windowSeconds: QUARTER_HOUR, perIp: 30 })
  async verifyEmail(@Body(new ZodPipe(verifyEmailSchema)) body: VerifyEmailInput, @Req() req: Request) {
    await this.auth.verifyEmail(body.tokenHash, callerOf(req))
    return { verified: true }
  }

  @Post('resend-verification')
  @HttpCode(202)
  @RateLimit({ name: 'email', windowSeconds: HOUR, perIp: 20, perEmail: 5 })
  async resend(@Body(new ZodPipe(emailSchema)) body: EmailInput, @Req() req: Request) {
    await this.auth.resendVerification(body.email, callerOf(req))
    return EMAIL_SENT
  }

  @Post('login')
  @HttpCode(200)
  @RateLimit({ name: 'login:candidate', windowSeconds: QUARTER_HOUR, perIp: 50, perEmail: 10 })
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, session } = await this.auth.login('candidate', body, callerOf(req))
    this.cookies.set(res, session)
    return { user: publicUser(user) }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.cookies.clear(res)
    await this.auth.logout(this.cookies.read(req), callerOf(req))
  }

  @Post('forgot-password')
  @HttpCode(202)
  @RateLimit({ name: 'email', windowSeconds: HOUR, perIp: 20, perEmail: 5 })
  async forgot(@Body(new ZodPipe(emailSchema)) body: EmailInput, @Req() req: Request) {
    await this.auth.requestPasswordReset('candidate', body.email, callerOf(req))
    return EMAIL_SENT
  }

  @Post('reset-password')
  @HttpCode(204)
  @RateLimit({ name: 'link', windowSeconds: QUARTER_HOUR, perIp: 30 })
  async reset(@Body(new ZodPipe(setPasswordSchema)) body: SetPasswordInput, @Req() req: Request) {
    await this.auth.setPassword('candidate', 'recovery', body, callerOf(req))
  }
}

/** There is deliberately no registration route here. */
@Public()
@Controller('auth/admin')
export class AdminAuthController {
  constructor(private readonly auth: AuthService, private readonly cookies: SessionCookies) {}

  @Post('login')
  @HttpCode(200)
  @RateLimit({ name: 'login:admin', windowSeconds: QUARTER_HOUR, perIp: 20, perEmail: 5 })
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, session } = await this.auth.login('admin', body, callerOf(req))
    this.cookies.set(res, session)
    return { user: publicUser(user) }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.cookies.clear(res)
    await this.auth.logout(this.cookies.read(req), callerOf(req))
  }

  @Post('forgot-password')
  @HttpCode(202)
  @RateLimit({ name: 'email', windowSeconds: HOUR, perIp: 20, perEmail: 5 })
  async forgot(@Body(new ZodPipe(emailSchema)) body: EmailInput, @Req() req: Request) {
    await this.auth.requestPasswordReset('admin', body.email, callerOf(req))
    return EMAIL_SENT
  }

  @Post('reset-password')
  @HttpCode(204)
  @RateLimit({ name: 'link', windowSeconds: QUARTER_HOUR, perIp: 30 })
  async reset(@Body(new ZodPipe(setPasswordSchema)) body: SetPasswordInput, @Req() req: Request) {
    await this.auth.setPassword('admin', 'recovery', body, callerOf(req))
  }

  @Post('setup-password')
  @HttpCode(204)
  @RateLimit({ name: 'link', windowSeconds: QUARTER_HOUR, perIp: 30 })
  async setup(@Body(new ZodPipe(setPasswordSchema)) body: SetPasswordInput, @Req() req: Request) {
    await this.auth.setPassword('admin', 'invite', body, callerOf(req))
  }
}

@Public()
@Controller('auth')
export class SessionController {
  constructor(private readonly auth: AuthService, private readonly cookies: SessionCookies) {}

  @Post('refresh')
  @HttpCode(200)
  @RateLimit({ name: 'refresh', windowSeconds: 60, perIp: 120 })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const { user, session } = await this.auth.refresh(this.cookies.read(req).refresh, callerOf(req))
      this.cookies.set(res, session)
      return { user: publicUser(user) }
    } catch (error) {
      const status = (error as { getStatus?: () => number }).getStatus?.()
      if (status === 401 || status === 403) this.cookies.clear(res)
      throw error
    }
  }
}
