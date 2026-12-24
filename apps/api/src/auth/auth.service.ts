import { Injectable, Logger } from '@nestjs/common'
import type { Session } from '@supabase/supabase-js'
import { AuditService, hashEmail } from '../audit/audit.service.js'
import { AppError, accountDisabled, invalidCredentials, invalidLink, unauthenticated } from '../common/errors.js'
import type { AuthUser, Caller, Role } from '../common/request.js'
import { DatabaseService, only } from '../database/database.service.js'
import { emailLimitKey } from '../security/guards.js'
import { TokenService } from '../security/token.service.js'
import { SupabaseAuthService } from '../supabase/supabase-auth.service.js'
import type { LoginInput, RegisterInput, SetPasswordInput } from './dto/auth.schemas.js'

export type Portal = 'candidate' | 'admin'
export const PORTAL_ROLES: Record<Portal, readonly Role[]> = {
  candidate: ['CANDIDATE'],
  admin: ['PLATFORM_ADMIN', 'RECRUITER'],
}

type AccountRow = { user_id: string; auth_user_id: string; role: Role; status: AuthUser['status'] }

export const publicUser = ({ id, email, fullName, role }: AuthUser) => ({ id, email, fullName, role })

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth')

  constructor(
    private readonly supabase: SupabaseAuthService,
    private readonly db: DatabaseService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  private async findAccount(email: string): Promise<AccountRow | undefined> {
    return (await this.db.system<AccountRow>('select * from app_private.find_account($1)', [email]))[0]
  }

  /**
   * Always succeeds from the caller's point of view. An existing email gets no
   * second account, and the reply does not reveal that the account exists.
   */
  async registerCandidate(input: RegisterInput, caller: Caller): Promise<void> {
    const existing = await this.findAccount(input.email)
    if (existing) {
      // Resends the link if a candidate never confirmed; does nothing otherwise.
      if (existing.role === 'CANDIDATE') this.inBackground(this.supabase.resendConfirmation(input.email, caller))
      return
    }
    const { id, isNew } = await this.supabase.signUp(input.email, input.password, caller)
    if (!isNew) return
    try {
      const row = only(await this.db.system<{ id: string }>('select app_private.create_candidate($1, $2, $3) as id', [id, input.email, input.fullName]))
      await this.audit.record('auth.register', { actorId: row.id, targetId: row.id, caller })
    } catch (error) {
      // Two identical requests can race; the winner's account must stay.
      if (await this.findAccount(input.email)) return
      await this.supabase.deleteUser(id)
      throw error
    }
  }

  async resendVerification(email: string, caller: Caller): Promise<void> {
    const account = await this.findAccount(email)
    if (account?.role === 'CANDIDATE') this.inBackground(this.supabase.resendConfirmation(email, caller))
  }

  /** Confirms the address without signing in, so a forwarded link grants no access. */
  async verifyEmail(tokenHash: string, caller: Caller): Promise<void> {
    const session = await this.supabase.redeemLink(tokenHash, 'email', caller)
    if (!session) throw invalidLink()
    const context = await this.tokens.resolve(session.access_token)
    await this.supabase.signOut(session.access_token, 'global')
    if (!context) throw invalidLink()
    await this.audit.record('auth.email_verified', { actorId: context.user.id, targetId: context.user.id, caller })
  }

  async login(portal: Portal, input: LoginInput, caller: Caller): Promise<{ user: AuthUser; session: Session }> {
    const failed = (reason: string, userId?: string) =>
      this.audit.record('auth.login_failed', { targetId: userId, caller, metadata: { portal, reason, emailHash: hashEmail(input.email) } })

    const session = await this.supabase.signIn(input.email, input.password, caller)
    if (session === 'invalid') {
      await failed('invalid_credentials')
      throw invalidCredentials()
    }
    if (session === 'unconfirmed') {
      await failed('email_not_verified')
      if (portal === 'admin') throw invalidCredentials()
      throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email address before signing in.')
    }

    const context = await this.tokens.resolve(session.access_token)
    const user = context?.user
    const wrongPortal = !user || !PORTAL_ROLES[portal].includes(user.role)
    if (wrongPortal || !context.sessionActive || user.status !== 'ACTIVE') {
      await this.supabase.signOut(session.access_token, 'local')
      await failed(wrongPortal ? 'wrong_portal' : 'not_active', user?.id)
      // Safe to say: the password was correct. The wrong portal gets no hint.
      if (!wrongPortal && user.status === 'DISABLED') throw accountDisabled()
      throw invalidCredentials()
    }
    await this.db.system('select app_private.clear_rate_limit($1)', [emailLimitKey(`login:${portal}`, input.email)])
    await this.audit.record('auth.login', { actorId: user.id, targetId: user.id, caller, metadata: { portal } })
    return { user, session }
  }

  async refresh(refreshToken: string | undefined, caller: Caller): Promise<{ user: AuthUser; session: Session }> {
    const session = refreshToken ? await this.supabase.refresh(refreshToken, caller) : null
    const context = session ? await this.tokens.resolve(session.access_token) : null
    if (!session || !context) throw unauthenticated()
    if (!context.sessionActive || context.user.status !== 'ACTIVE') {
      await this.supabase.signOut(session.access_token, 'local')
      throw context.user.status === 'DISABLED' ? accountDisabled() : unauthenticated()
    }
    return { user: context.user, session }
  }

  /** Ends the session at Supabase, even when the access token has already expired. */
  async logout(tokens: { access?: string; refresh?: string }, caller: Caller): Promise<void> {
    let token = tokens.access && (await this.tokens.verify(tokens.access)) ? tokens.access : undefined
    if (!token && tokens.refresh) token = (await this.supabase.refresh(tokens.refresh, caller))?.access_token
    if (!token) return
    const context = await this.tokens.resolve(token)
    await this.supabase.signOut(token, 'local')
    if (context) await this.audit.record('auth.logout', { actorId: context.user.id, targetId: context.user.id, caller })
  }

  async requestPasswordReset(portal: Portal, email: string, caller: Caller): Promise<void> {
    const account = await this.findAccount(email)
    if (!account || !PORTAL_ROLES[portal].includes(account.role) || account.status === 'DISABLED') return
    await this.audit.record('auth.password_reset_requested', { targetId: account.user_id, caller, metadata: { portal } })
    this.inBackground(this.supabase.sendRecovery(email, `/${portal}/reset-password`, caller))
  }

  /** Used for resets and for the first password of an invited staff member. */
  async setPassword(portal: Portal, type: 'recovery' | 'invite', input: SetPasswordInput, caller: Caller): Promise<void> {
    const session = await this.supabase.redeemLink(input.tokenHash, type, caller)
    if (!session) throw invalidLink()
    try {
      const user = (await this.tokens.resolve(session.access_token))?.user
      if (!user || !PORTAL_ROLES[portal].includes(user.role) || user.status === 'DISABLED') throw invalidLink()
      await this.supabase.setPassword(user.authUserId, input.password)
      await this.db.system('select app_private.activate_invited($1)', [user.authUserId])
      await this.audit.record('auth.password_changed', { actorId: user.id, targetId: user.id, caller, metadata: { portal, type } })
    } finally {
      // Signs out every device, including anyone who knew the old password.
      await this.supabase.signOut(session.access_token, 'global')
    }
  }

  // Not awaited, so response time does not reveal whether an account exists.
  private inBackground(task: Promise<void>): void {
    task.catch((error: unknown) => {
      if (!(error instanceof AppError && error.code === 'RATE_LIMITED')) this.logger.error(`Email not sent: ${(error as Error).message}`)
    })
  }
}
