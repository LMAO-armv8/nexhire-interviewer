import { SetMetadata } from '@nestjs/common'
import type { Role } from '../common/request.js'

export const PUBLIC = 'auth:public'
export const ROLES_KEY = 'auth:roles'
export const ANY_ORIGIN = 'auth:any-origin'
export const RATE_LIMIT = 'auth:rate-limit'

/** Opens a route to signed-out visitors. Routes are protected unless marked. */
export const Public = () => SetMetadata(PUBLIC, true)

/** For a route that another service calls. The route must check by itself who is calling. */
export const AnyOrigin = () => SetMetadata(ANY_ORIGIN, true)

/** Roles allowed on a route. A protected route without this decorator denies everyone. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles)

export interface RateLimitRule {
  name: string
  windowSeconds: number
  perIp: number
  /** Also limits attempts against one email address, whatever IP they come from. */
  perEmail?: number
}
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT, rule)
