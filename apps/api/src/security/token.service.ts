import { Inject, Injectable } from '@nestjs/common'
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyOptions, type JWTVerifyResult } from 'jose'
import { serviceUnavailable } from '../common/errors.js'
import type { AuthUser } from '../common/request.js'
import { ENV, type Env } from '../config/env.js'
import { DatabaseService } from '../database/database.service.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ContextRow = {
  user_id: string; email: string; full_name: string
  role: AuthUser['role']; status: AuthUser['status']; session_active: boolean
}

@Injectable()
export class TokenService {
  private readonly issuer: string
  private readonly verifySignature: (token: string, options: JWTVerifyOptions) => Promise<JWTVerifyResult>

  constructor(@Inject(ENV) env: Env, private readonly db: DatabaseService) {
    this.issuer = `${env.SUPABASE_URL}/auth/v1`
    // One key type with its own algorithm list prevents algorithm confusion.
    if (env.SUPABASE_JWT_SECRET) {
      const secret = new TextEncoder().encode(env.SUPABASE_JWT_SECRET)
      this.verifySignature = (token, options) => jwtVerify(token, secret, { ...options, algorithms: ['HS256'] })
    } else {
      const jwks = createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`))
      this.verifySignature = (token, options) => jwtVerify(token, jwks, { ...options, algorithms: ['ES256', 'RS256'] })
    }
  }

  /** Checks signature, algorithm, issuer, audience and expiry. Null if any fails. */
  async verify(token: string): Promise<{ authUserId: string; sessionId: string } | null> {
    const options = { issuer: this.issuer, audience: 'authenticated', requiredClaims: ['exp', 'sub', 'session_id'] }
    try {
      const { payload } = await this.verifySignature(token, options)
      const authUserId = payload.sub ?? ''
      const sessionId = String(payload.session_id)
      if (payload.role !== 'authenticated' || !UUID.test(authUserId) || !UUID.test(sessionId)) return null
      return { authUserId, sessionId }
    } catch (error) {
      const invalid = error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout) && error.code !== 'ERR_JOSE_GENERIC'
      if (invalid) return null
      throw serviceUnavailable()
    }
  }

  /**
   * Resolves a token to the account. Role and status come from the database on
   * every request, never from the token, so changes apply immediately.
   */
  async resolve(token: string): Promise<{ user: AuthUser; sessionActive: boolean } | null> {
    const claims = await this.verify(token)
    if (!claims) return null
    const [row] = await this.db.system<ContextRow>('select * from app_private.get_auth_context($1, $2)', [claims.authUserId, claims.sessionId])
    if (!row) return null
    return {
      sessionActive: row.session_active,
      user: { ...claims, id: row.user_id, email: row.email, fullName: row.full_name, role: row.role, status: row.status },
    }
  }
}
