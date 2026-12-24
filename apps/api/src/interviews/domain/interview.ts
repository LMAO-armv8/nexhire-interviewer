import type { InterviewStatus } from '@app/contracts'

export interface InterviewRecord {
  id: string
  status: InterviewStatus
  organizationName: string
  consent: { version: string; givenAt: Date } | null
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
}
