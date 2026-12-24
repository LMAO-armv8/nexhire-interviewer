import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'

export const ROLES = ['CANDIDATE', 'RECRUITER', 'PLATFORM_ADMIN'] as const
export type Role = (typeof ROLES)[number]
export type AccountStatus = 'INVITED' | 'ACTIVE' | 'DISABLED'

export interface AuthUser {
  id: string
  authUserId: string
  sessionId: string
  email: string
  fullName: string
  role: Role
  status: AccountStatus
}

export type AppRequest = Request & { user?: AuthUser }

export interface Caller { ip: string | null }

export const callerOf = (req: Request): Caller => ({ ip: req.ip?.replace(/^::ffff:/, '') ?? null })

/** The signed-in user. Only use on routes that are not @Public(). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<AppRequest>().user
  if (!user) throw new Error('CurrentUser used on a public route')
  return user
})
