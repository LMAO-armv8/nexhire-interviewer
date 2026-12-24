import { Controller, Get } from '@nestjs/common'
import { publicUser } from '../auth/auth.service.js'
import { type AuthUser, CurrentUser } from '../common/request.js'
import { DatabaseService } from '../database/database.service.js'
import { Roles } from '../security/decorators.js'

@Roles('PLATFORM_ADMIN', 'RECRUITER')
@Controller('admin/profile')
export class AdminController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const organizations = await this.db.asUser(user, (query) =>
      query<{ id: string; name: string; organizationRole: string }>(
        `select o.id, o.name, m.organization_role as "organizationRole"
         from public.organization_members m join public.organizations o on o.id = m.organization_id
         where m.user_id = $1 order by o.name`, [user.id]))
    return { ...publicUser(user), organizations }
  }
}
