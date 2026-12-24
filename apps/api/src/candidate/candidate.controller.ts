import { Body, Controller, Get, Patch } from '@nestjs/common'
import { z } from 'zod'
import { fullName } from '../auth/dto/auth.schemas.js'
import { AppError } from '../common/errors.js'
import { type AuthUser, CurrentUser } from '../common/request.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { DatabaseService, type Query } from '../database/database.service.js'
import { Roles } from '../security/decorators.js'

const line = (max: number) =>
  z.string().transform((v) => v.normalize('NFC').trim().replace(/\s+/g, ' '))
    .pipe(z.string().max(max, `Use ${max} characters or fewer.`).refine((v) => !/[\p{C}<>]/u.test(v), 'This text contains characters that are not allowed.'))

export const updateProfileSchema = z.strictObject({
  fullName: fullName.optional(),
  phone: z.union([
    z.literal('').transform(() => null), z.null(),
    z.string().transform((v) => v.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/)),
  ], 'Use the international format, for example +91 98765 43210.').optional(),
  headline: line(120).optional(),
  location: line(120).optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update.')

type UpdateProfile = z.output<typeof updateProfileSchema>
type ProfileRow = { full_name: string; email: string; phone: string | null; profile_data: { headline?: string; location?: string } }

@Roles('CANDIDATE')
@Controller('candidate/profile')
export class CandidateController {
  constructor(private readonly db: DatabaseService) {}

  private async load(query: Query, user: AuthUser) {
    const [row] = await query<ProfileRow>(
      `select u.full_name, u.email, c.phone, c.profile_data
       from public.candidates c join public.users u on u.id = c.user_id where c.user_id = $1`, [user.id])
    if (!row) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Profile not found.')
    return {
      id: user.id, fullName: row.full_name, email: row.email, phone: row.phone,
      headline: row.profile_data.headline ?? '', location: row.profile_data.location ?? '',
    }
  }

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.db.asUser(user, (query) => this.load(query, user))
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(updateProfileSchema)) body: UpdateProfile) {
    return this.db.asUser(user, async (query) => {
      if (body.fullName !== undefined) await query('update public.users set full_name = $2 where id = $1', [user.id, body.fullName])
      if (body.phone !== undefined) await query('update public.candidates set phone = $2 where user_id = $1', [user.id, body.phone])
      const extra = Object.fromEntries(Object.entries({ headline: body.headline, location: body.location }).filter(([, v]) => v !== undefined))
      if (Object.keys(extra).length > 0) {
        await query('update public.candidates set profile_data = profile_data || $2::jsonb where user_id = $1', [user.id, JSON.stringify(extra)])
      }
      return this.load(query, user)
    })
  }
}
