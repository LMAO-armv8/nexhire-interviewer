import { Controller, Get, Param, UseGuards } from '@nestjs/common'
import { type AuthUser, CurrentUser } from '../common/request.js'
import { DatabaseService } from '../database/database.service.js'
import { Roles } from '../security/decorators.js'
import { OrganizationMemberGuard } from '../security/guards.js'

@Roles('RECRUITER', 'PLATFORM_ADMIN')
@UseGuards(OrganizationMemberGuard)
@Controller('organizations/:organizationId')
export class OrganizationsController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser, @Param('organizationId') id: string) {
    const [row] = await this.db.asUser(user, (query) => query('select id, name, status from public.organizations where id = $1', [id]))
    return row
  }

  @Get('members')
  members(@CurrentUser() user: AuthUser, @Param('organizationId') id: string) {
    return this.db.asUser(user, (query) => query(
      `select u.id, u.full_name as "fullName", u.email, m.organization_role as "organizationRole"
       from public.organization_members m join public.users u on u.id = m.user_id
       where m.organization_id = $1 order by u.full_name`, [id]))
  }
}
