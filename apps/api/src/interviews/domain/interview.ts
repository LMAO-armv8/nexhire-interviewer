import type { InterviewStatus, OpenInterviewState, PaymentState } from '@app/contracts'

/** What the engine needs to prepare the questions. */
export interface InterviewOrder {
  candidateName: string
  /** In storage. */
  resumePath: string
  /** Without a job the skills come from the resume. */
  job: { organizationName: string; title: string; description: string; skills: string[]; questionsPerSkill: number } | null
  /** The engine found nothing to ask about in this resume. */
  resumeRefused: boolean
}

export interface InterviewRecord {
  id: string
  status: InterviewStatus
  payment: PaymentState | null
  /** Null for an interview without a job. */
  organizationName: string | null
  open: OpenInterviewState | null
  consent: { version: string; givenAt: Date } | null
  completedAt: Date | null
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
  /** The server completed the interview, and the browser may still send the last recording parts until then. */
  uploadsUntil: Date | null
}
