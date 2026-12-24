import { createHash } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import type { Caller } from '../common/request.js'
import { DatabaseService } from '../database/database.service.js'

export type AuditAction =
  | 'auth.register' | 'auth.email_verified' | 'auth.login' | 'auth.login_failed' | 'auth.logout'
  | 'auth.password_reset_requested' | 'auth.password_changed' | 'auth.access_denied'
  | 'platform.admin_created' | 'platform.recruiter_created' | 'platform.user_status_changed' | 'platform.organization_created'

interface AuditEntry { actorId?: string; targetId?: string; caller: Caller; metadata?: Record<string, string | null> }

export const hashEmail = (email: string) => createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 32)

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit')

  constructor(private readonly db: DatabaseService) {}

  /** Never pass passwords, tokens or raw request bodies in metadata. */
  async record(action: AuditAction, { actorId, targetId, caller, metadata }: AuditEntry): Promise<void> {
    try {
      await this.db.system('select app_private.write_audit($1, $2, $3, $4, $5)', [
        action, actorId ?? null, targetId ?? null, caller.ip, metadata ?? {},
      ])
    } catch (error) {
      // The operation already happened, so report the gap instead of failing the request.
      this.logger.error(`Could not record ${action} (actor ${actorId ?? '-'}, target ${targetId ?? '-'}): ${(error as Error).message}`)
    }
  }
}
