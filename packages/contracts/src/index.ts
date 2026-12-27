/** Types that the API returns and the web app reads. */
export const ROLES = ['CANDIDATE', 'RECRUITER', 'PLATFORM_ADMIN'] as const
export type Role = (typeof ROLES)[number]

export type AccountStatus = 'INVITED' | 'ACTIVE' | 'DISABLED'

export interface SessionUser {
  id: string
  email: string
  fullName: string
  role: Role
}

export * from './consent.js'
export * from './interview.js'
export * from './assessment.js'
export * from './job.js'
export * from './application.js'
export * from './status-email.js'
export * from './open-interview.js'
export * from './platform-interview.js'
export * from './workspace.js'
