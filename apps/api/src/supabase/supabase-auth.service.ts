import { Inject, Injectable, Logger } from '@nestjs/common'
import { createClient, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { AppError, serviceUnavailable } from '../common/errors.js'
import type { Caller } from '../common/request.js'
import { ENV, type Env } from '../config/env.js'

export type LinkType = 'email' | 'invite' | 'recovery'

/** The only place that talks to Supabase Auth and holds the secret key. */
@Injectable()
export class SupabaseAuthService {
  private readonly logger = new Logger('SupabaseAuth')

  constructor(@Inject(ENV) private readonly env: Env) {}

  // A new client per call: supabase-js keeps the session in memory, so a shared
  // one could mix up users. The forwarded address lets Supabase apply its own
  // rate limits per visitor instead of per API server.
  private client(caller?: Caller): SupabaseClient {
    return createClient(this.env.SUPABASE_URL, this.env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: caller?.ip ? { 'Sb-Forwarded-For': caller.ip } : {} },
    })
  }

  private link(path: string): string {
    return `${this.env.WEB_ORIGIN}${path}`
  }

  /** Turns outages, throttling and password rules into client errors; other codes return to the caller. */
  private check(error: AuthError | null, operation: string): string | null {
    if (!error) return null
    if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit' || error.status === 429) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.', { retryAfter: 60 })
    }
    if (error.code === 'weak_password') {
      throw new AppError(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', {
        fields: { password: 'This password is too weak or has appeared in a data breach. Choose another.' },
      })
    }
    if (!error.status || error.status >= 500) {
      this.logger.error(`${operation} failed: ${error.code ?? error.name} (${error.status ?? 'no response'})`)
      throw serviceUnavailable()
    }
    return error.code ?? 'unknown'
  }

  async signUp(email: string, password: string, caller: Caller): Promise<{ id: string; isNew: boolean }> {
    const { data, error } = await this.client(caller).auth.signUp({
      email, password, options: { emailRedirectTo: this.link('/candidate/verify-email') },
    })
    const code = this.check(error, 'signUp')
    // Supabase hides existing accounts behind a fake user that has no identities.
    if (code === 'user_already_exists' || code === 'email_exists') return { id: '', isNew: false }
    if (code === 'email_address_invalid') {
      throw new AppError(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', { fields: { email: 'Enter a valid email address.' } })
    }
    if (code || !data.user) throw new Error(`signUp rejected: ${code}`)
    if (data.session) {
      // Fail closed: without confirmation anyone could register someone else's email.
      await this.deleteUser(data.user.id)
      this.logger.error('Email confirmation is turned off in Supabase Auth. Turn it on to accept registrations.')
      throw serviceUnavailable()
    }
    return { id: data.user.id, isNew: (data.user.identities?.length ?? 0) > 0 }
  }

  async resendConfirmation(email: string, caller: Caller): Promise<void> {
    const { error } = await this.client(caller).auth.resend({
      type: 'signup', email, options: { emailRedirectTo: this.link('/candidate/verify-email') },
    })
    this.check(error, 'resend')
  }

  async signIn(email: string, password: string, caller: Caller): Promise<Session | 'invalid' | 'unconfirmed'> {
    const { data, error } = await this.client(caller).auth.signInWithPassword({ email, password })
    const code = this.check(error, 'signIn')
    // Supabase reports this only after the password has been checked.
    if (code === 'email_not_confirmed') return 'unconfirmed'
    return code || !data.session ? 'invalid' : data.session
  }

  async refresh(refreshToken: string, caller: Caller): Promise<Session | null> {
    const { data, error } = await this.client(caller).auth.refreshSession({ refresh_token: refreshToken })
    return this.check(error, 'refresh') ? null : data.session
  }

  async redeemLink(tokenHash: string, type: LinkType, caller: Caller): Promise<Session | null> {
    const { data, error } = await this.client(caller).auth.verifyOtp({ token_hash: tokenHash, type })
    return this.check(error, 'verifyOtp') ? null : data.session
  }

  async sendRecovery(email: string, path: '/candidate/reset-password' | '/admin/reset-password', caller: Caller): Promise<void> {
    const { error } = await this.client(caller).auth.resetPasswordForEmail(email, { redirectTo: this.link(path) })
    this.check(error, 'recovery')
  }

  async signOut(accessToken: string, scope: 'local' | 'global'): Promise<void> {
    const { error } = await this.client().auth.admin.signOut(accessToken, scope)
    this.check(error, 'signOut')
  }

  async setPassword(authUserId: string, password: string): Promise<void> {
    const { error } = await this.client().auth.admin.updateUserById(authUserId, { password })
    const code = this.check(error, 'setPassword')
    if (code) throw new Error(`setPassword rejected: ${code}`)
  }

  /** Creates the auth user and emails a password setup link. Null if the email is taken. */
  async invite(email: string): Promise<string | null> {
    const { data, error } = await this.client().auth.admin.inviteUserByEmail(email, { redirectTo: this.link('/admin/setup-password') })
    const code = this.check(error, 'invite')
    if (code === 'email_exists' || code === 'user_already_exists') return null
    if (code || !data.user) throw new Error(`invite rejected: ${code}`)
    return data.user.id
  }

  async deleteUser(authUserId: string): Promise<void> {
    const { error } = await this.client().auth.admin.deleteUser(authUserId)
    if (error) this.logger.error(`Could not remove unfinished auth user ${authUserId}: ${error.code}`)
  }
}
