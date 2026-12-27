import { Injectable } from '@nestjs/common'
import type { PlatformOrganization } from '@app/contracts'
import { AuditService } from '../audit/audit.service.js'
import { AppError, forbidden } from '../common/errors.js'
import type { AuthUser, Caller } from '../common/request.js'
import { DatabaseService, isUniqueViolation, only, raisedCode } from '../database/database.service.js'
import { SupabaseAuthService } from '../supabase/supabase-auth.service.js'
import type { CreateAdmin, CreateRecruiter } from './platform.schemas.js'

const emailTaken = () => new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.', { fields: { email: 'An account with this email already exists.' } })
const noOrganization = () => new AppError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.', { fields: { organizationId: 'Choose an active organization.' } })

const STATUS_ERRORS: Record<string, () => AppError> = {
  NOT_PLATFORM_ADMIN: forbidden,
  USER_NOT_FOUND: () => new AppError(404, 'USER_NOT_FOUND', 'User not found.'),
  CANNOT_CHANGE_OWN_STATUS: () => new AppError(409, 'CANNOT_CHANGE_OWN_STATUS', 'You cannot change the status of your own account.'),
  INVITE_NOT_ACCEPTED: () => new AppError(409, 'INVITE_NOT_ACCEPTED', 'This person has not set a password yet.'),
}

@Injectable()
export class PlatformService {
  constructor(private readonly supabase: SupabaseAuthService, private readonly db: DatabaseService, private readonly audit: AuditService) {}

  async createAdmin(actor: AuthUser, input: CreateAdmin, caller: Caller) {
    const id = await this.createStaff(actor, 'PLATFORM_ADMIN', input)
    await this.audit.record('platform.admin_created', { actorId: actor.id, targetId: id, caller })
    return { id, email: input.email, fullName: input.fullName, role: 'PLATFORM_ADMIN', status: 'INVITED' }
  }

  async createRecruiter(actor: AuthUser, input: CreateRecruiter, caller: Caller) {
    const found = await this.db.asUser(actor, (q) => q(`select 1 from public.organizations where id = $1 and status = 'ACTIVE'`, [input.organizationId]))
    if (found.length === 0) throw noOrganization()
    const id = await this.createStaff(actor, 'RECRUITER', input, input.organizationId, input.organizationRole)
    await this.audit.record('platform.recruiter_created', { actorId: actor.id, targetId: id, caller, metadata: { organizationId: input.organizationId } })
    return { id, email: input.email, fullName: input.fullName, role: 'RECRUITER', status: 'INVITED', organizationId: input.organizationId }
  }

  private async createStaff(
    actor: AuthUser, role: 'PLATFORM_ADMIN' | 'RECRUITER', input: CreateAdmin, organizationId: string | null = null, organizationRole: string | null = null,
  ): Promise<string> {
    // Checked first so that an existing user is never sent an invitation.
    if ((await this.db.system('select 1 from app_private.find_account($1)', [input.email])).length > 0) throw emailTaken()
    const authUserId = await this.supabase.invite(input.email)
    if (!authUserId) throw emailTaken()
    try {
      const row = only(await this.db.system<{ id: string }>('select app_private.create_staff($1, $2, $3, $4, $5, $6, $7) as id', [
        actor.id, authUserId, input.email, input.fullName, role, organizationId, organizationRole,
      ]))
      return row.id
    } catch (error) {
      await this.supabase.deleteUser(authUserId)
      if (isUniqueViolation(error)) throw emailTaken()
      const code = raisedCode(error)
      if (code === 'ORGANIZATION_NOT_FOUND') throw noOrganization()
      if (code === 'NOT_PLATFORM_ADMIN') throw forbidden()
      throw error
    }
  }

  async setStatus(actor: AuthUser, targetId: string, status: 'ACTIVE' | 'DISABLED', caller: Caller) {
    try {
      const row = only(await this.db.system<{ previous_status: string }>('select * from app_private.set_user_status($1, $2, $3)', [actor.id, targetId, status]))
      await this.audit.record('platform.user_status_changed', { actorId: actor.id, targetId, caller, metadata: { from: row.previous_status, to: status } })
      return { id: targetId, status }
    } catch (error) {
      const known = STATUS_ERRORS[raisedCode(error) ?? '']
      throw known ? known() : error
    }
  }

  async createOrganization(actor: AuthUser, name: string, caller: Caller) {
    try {
      const row = only(await this.db.asUser(actor, (q) => q<{ id: string; name: string; status: string }>('insert into public.organizations (name) values ($1) returning id, name, status', [name])))
      await this.audit.record('platform.organization_created', { actorId: actor.id, caller, metadata: { organizationId: row.id } })
      return row
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError(409, 'ORGANIZATION_EXISTS', 'An organization with this name already exists.', { fields: { name: 'An organization with this name already exists.' } })
      throw error
    }
  }

  /** People and candidates are counted once for each organization. */
  async listOrganizations(actor: AuthUser): Promise<PlatformOrganization[]> {
    const [all, numbers] = await Promise.all([
      this.db.asUser(actor, (q) => q<{ id: string; name: string; status: PlatformOrganization['status']; created_at: Date; recruiters: number }>(
        `select o.id, o.name, o.status, o.created_at, (select count(*)::integer from public.organization_members m where m.organization_id = o.id) as recruiters
         from public.organizations o order by o.name limit 500`)),
      this.db.system<{ id: string; jobs: number; candidates: number; interviews: number }>(
        `select id, sum(jobs)::integer as jobs, sum(candidates)::integer as candidates, sum(interviews)::integer as interviews from (
           select organization_id as id, count(*) as jobs, 0 as candidates, 0 as interviews from app_private.platform_jobs($1) group by 1
           union all
           select organization_id, 0, count(distinct candidate_id), count(interview_id) from app_private.platform_interviews($1) where organization_id is not null group by 1) n
         group by 1`, [actor.id], (code) => code === 'NOT_PLATFORM_ADMIN' ? forbidden() : new Error(code)),
    ])
    const found = new Map(numbers.map((n) => [n.id, n]))
    return all.map(({ created_at, ...o }) => ({ jobs: 0, candidates: 0, interviews: 0, ...found.get(o.id), ...o, createdAt: created_at.toISOString() }))
  }

  listUsers(actor: AuthUser) {
    return this.db.asUser(actor, (q) => q(
      `select u.id, u.full_name as "fullName", u.email, u.role, u.status, u.created_at as "createdAt",
              (select string_agg(o.name, ', ' order by o.name) from public.organization_members m
               join public.organizations o on o.id = m.organization_id where m.user_id = u.id) as organization
       from public.users u order by u.created_at desc limit 200`))
  }
}
