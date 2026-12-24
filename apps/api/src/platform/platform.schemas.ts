import { z } from 'zod'
import { email, fullName } from '../auth/dto/auth.schemas.js'

export const createAdminSchema = z.strictObject({ email, fullName })
export const createRecruiterSchema = z.strictObject({
  email, fullName,
  organizationId: z.uuid('Choose an organization.'),
  organizationRole: z.enum(['ORG_ADMIN', 'RECRUITER']).default('RECRUITER'),
})
export const createOrganizationSchema = z.strictObject({
  name: z.string('Enter a name.').transform((v) => v.normalize('NFC').trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(2, 'Enter a name.').max(120, 'Use 120 characters or fewer.').refine((v) => !/[\p{C}<>]/u.test(v), 'This name contains characters that are not allowed.')),
})
export const updateStatusSchema = z.strictObject({ status: z.enum(['ACTIVE', 'DISABLED']) })
export const uuidParam = z.uuid('Not a valid ID.')

export type CreateAdmin = z.output<typeof createAdminSchema>
export type CreateRecruiter = z.output<typeof createRecruiterSchema>
export type CreateOrganization = z.output<typeof createOrganizationSchema>
export type UpdateStatus = z.output<typeof updateStatusSchema>
