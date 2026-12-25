import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { AuditService, hashEmail } from '../audit/audit.service.js'
import { AppError, accountDisabled, forbidden, unauthenticated } from '../common/errors.js'
import { type AppRequest, callerOf, type Role } from '../common/request.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService, only } from '../database/database.service.js'
import { SessionCookies } from './cookies.js'
import { ANY_ORIGIN, PUBLIC, RATE_LIMIT, type RateLimitRule, ROLES_KEY } from './decorators.js'
import { TokenService } from './token.service.js'

const requestOf = (ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>()

/** CSRF protection: state-changing requests must come from our own web origin. */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = requestOf(ctx)
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true
    if (this.reflector.get<boolean | undefined>(ANY_ORIGIN, ctx.getHandler())) return true
    if (req.headers.origin !== this.env.WEB_ORIGIN) throw new AppError(403, 'INVALID_ORIGIN', 'Request origin not allowed.')
    return true
  }
}

/** Counters live in PostgreSQL, so the limit holds across API instances. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly db: DatabaseService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<RateLimitRule | undefined>(RATE_LIMIT, ctx.getHandler())
    if (!rule) return true
    const req = requestOf(ctx)
    await this.hit(`${rule.name}:ip:${callerOf(req).ip ?? 'unknown'}`, rule.perIp, rule.windowSeconds)
    const email: unknown = (req.body as { email?: unknown } | undefined)?.email
    if (rule.perEmail && typeof email === 'string') {
      await this.hit(emailLimitKey(rule.name, email.trim()), rule.perEmail, rule.windowSeconds)
    }
    return true
  }

  private async hit(key: string, limit: number, window: number): Promise<void> {
    const { wait } = only(await this.db.system<{ wait: number }>('select app_private.hit_rate_limit($1, $2, $3) as wait', [key, limit, window]))
    if (wait > 0) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.', { retryAfter: wait })
  }
}

export const emailLimitKey = (name: string, email: string) => `${name}:email:${hashEmail(email)}`

/** Requires a valid token, a live session and an active account. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly tokens: TokenService, private readonly cookies: SessionCookies) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true
    const req = requestOf(ctx)
    const { access } = this.cookies.read(req)
    const context = access ? await this.tokens.resolve(access) : null
    if (!context) throw unauthenticated()
    // Before the session check, because disabling an account also ends its sessions.
    if (context.user.status === 'DISABLED') throw accountDisabled()
    if (!context.sessionActive || context.user.status !== 'ACTIVE') throw unauthenticated()
    req.user = context.user
    return true
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly audit: AuditService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()]
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets) ?? []
    const req = requestOf(ctx)
    if (req.user && roles.includes(req.user.role)) return true
    await this.audit.record('auth.access_denied', {
      actorId: req.user?.id, caller: callerOf(req), metadata: { method: req.method, path: req.path.slice(0, 200) },
    })
    throw forbidden()
  }
}

/** Checks membership of the organization named by :organizationId, through RLS. */
@Injectable()
export class OrganizationMemberGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = requestOf(ctx)
    const id = String(req.params.organizationId ?? '')
    if (!req.user) throw unauthenticated()
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.')
    const rows = await this.db.asUser(req.user, (q) => q('select 1 from public.organizations where id::text = $1', [id.toLowerCase()]))
    // Same answer for "not yours" and "does not exist", so IDs cannot be probed.
    if (rows.length === 0) throw new AppError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.')
    return true
  }
}
