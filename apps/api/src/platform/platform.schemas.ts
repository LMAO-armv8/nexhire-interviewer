import { AUDIT_GROUPS, INTERVIEW_STATUSES, INTERVIEW_TYPES, JOB_STATUSES, PLATFORM_VIEWS, ROLES } from '@app/contracts'
import { z } from 'zod'
import { email, fullName } from '../auth/dto/auth.schemas.js'
import { line } from '../common/text.js'
import { none } from '../common/zod.pipe.js'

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

const organizationId = none(z.guid('Not a valid ID.'))
const search = line(254).default('')
const page = z.coerce.number().int().min(1).max(10_000).default(1)

export const peopleFilterSchema = z.strictObject({ role: z.enum(ROLES), status: none(z.enum(['INVITED', 'ACTIVE', 'DISABLED'])), organizationId, search, page })
export const jobFilterSchema = z.strictObject({ status: none(z.enum(JOB_STATUSES)), organizationId, search, page })
export const auditFilterSchema = z.strictObject({ group: none(z.enum(AUDIT_GROUPS)), search, page })
export const analyticsFilterSchema = z.strictObject({ organizationId })
export const interviewFilterSchema = z.strictObject({
  view: z.enum(PLATFORM_VIEWS).default('ALL'),
  organizationId,
  type: none(z.enum(INTERVIEW_TYPES)),
  status: none(z.enum(INTERVIEW_STATUSES)),
  job: line(120).default(''),
  from: none(z.iso.date('Not a valid date.')),
  to: none(z.iso.date('Not a valid date.')),
  search,
  page,
})

export type CreateAdmin = z.output<typeof createAdminSchema>
export type CreateRecruiter = z.output<typeof createRecruiterSchema>
export type CreateOrganization = z.output<typeof createOrganizationSchema>
export type UpdateStatus = z.output<typeof updateStatusSchema>
export type PeopleFilter = z.output<typeof peopleFilterSchema>
export type JobFilter = z.output<typeof jobFilterSchema>
export type AuditFilter = z.output<typeof auditFilterSchema>
export type InterviewFilter = z.output<typeof interviewFilterSchema>
