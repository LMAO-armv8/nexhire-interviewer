import { INTERVIEW_STATUSES, INTERVIEW_TYPES, PLATFORM_VIEWS } from '@app/contracts'
import { z } from 'zod'
import { email, fullName } from '../auth/dto/auth.schemas.js'
import { line } from '../common/text.js'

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

/** An empty field of the form is no filter. */
const none = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable())
export const interviewFilterSchema = z.strictObject({
  view: z.enum(PLATFORM_VIEWS).default('ALL'),
  organizationId: none(z.guid('Not a valid ID.')),
  type: none(z.enum(INTERVIEW_TYPES)),
  status: none(z.enum(INTERVIEW_STATUSES)),
  job: line(120).default(''),
  from: none(z.iso.date('Not a valid date.')),
  to: none(z.iso.date('Not a valid date.')),
  search: line(254).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

export type CreateAdmin = z.output<typeof createAdminSchema>
export type CreateRecruiter = z.output<typeof createRecruiterSchema>
export type CreateOrganization = z.output<typeof createOrganizationSchema>
export type UpdateStatus = z.output<typeof updateStatusSchema>
export type InterviewFilter = z.output<typeof interviewFilterSchema>
