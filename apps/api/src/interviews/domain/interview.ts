import type { InterviewStatus } from '@app/contracts'

/** What the engine needs to prepare the questions. */
export interface InterviewOrder {
  applicationId: string
  jobId: string
  candidateName: string
  organizationName: string
  title: string
  description: string
  skills: string[]
  questionsPerSkill: number
}

export interface InterviewRecord {
  id: string
  status: InterviewStatus
  organizationName: string
  consent: { version: string; givenAt: Date } | null
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
  /** The server completed the interview, and the browser may still send the last recording parts until then. */
  uploadsUntil: Date | null
}
