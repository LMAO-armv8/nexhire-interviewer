import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common'
import type { Request } from 'express'
import { type AuthUser, callerOf, CurrentUser } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { RateLimit, Roles } from '../security/decorators.js'
import {
  type CreateAdmin, createAdminSchema, type CreateOrganization, createOrganizationSchema,
  type CreateRecruiter, createRecruiterSchema, type UpdateStatus, updateStatusSchema, uuidParam,
} from './platform.schemas.js'
import { PlatformService } from './platform.service.js'

const INVITES = { name: 'invite', windowSeconds: 3600, perIp: 100 }

@Roles('PLATFORM_ADMIN')
@Controller('platform')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Post('admins')
  @RateLimit(INVITES)
  createAdmin(@CurrentUser() actor: AuthUser, @Body(new ZodPipe(createAdminSchema)) body: CreateAdmin, @Req() req: Request) {
    return this.platform.createAdmin(actor, body, callerOf(req))
  }

  @Post('recruiters')
  @RateLimit(INVITES)
  createRecruiter(@CurrentUser() actor: AuthUser, @Body(new ZodPipe(createRecruiterSchema)) body: CreateRecruiter, @Req() req: Request) {
    return this.platform.createRecruiter(actor, body, callerOf(req))
  }

  @Get('users')
  users(@CurrentUser() actor: AuthUser) {
    return this.platform.listUsers(actor)
  }

  @Patch('users/:id/status')
  setStatus(@CurrentUser() actor: AuthUser, @Param('id', new ZodPipe(uuidParam)) id: string, @Body(new ZodPipe(updateStatusSchema)) body: UpdateStatus, @Req() req: Request) {
    return this.platform.setStatus(actor, id, body.status, callerOf(req))
  }

  @Get('organizations')
  organizations(@CurrentUser() actor: AuthUser) {
    return this.platform.listOrganizations(actor)
  }

  @Post('organizations')
  createOrganization(@CurrentUser() actor: AuthUser, @Body(new ZodPipe(createOrganizationSchema)) body: CreateOrganization, @Req() req: Request) {
    return this.platform.createOrganization(actor, body.name, callerOf(req))
  }
}
