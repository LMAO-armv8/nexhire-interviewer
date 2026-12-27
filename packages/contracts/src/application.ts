import type { Level } from './assessment.js'
import type { InterviewStatus, PaymentState } from './interview.js'
import type { StatusEmail } from './status-email.js'

export const RESUME = {
  maxBytes: 5 * 1024 * 1024,
  /** File extension and type. */
  types: {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
} as const
export type ResumeKind = keyof typeof RESUME.types

/** Set by a recruiter by hand. No score changes it. */
export const APPLICATION_STATUSES = ['NEW', 'SHORTLISTED', 'REJECTED', 'HIRED'] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

/**
 * Only SCORED applicants have a rank. NOT_PAID: waits for a manual interview, and can still pay.
 * NOT_FINISHED: it ended early and has a partial score.
 */
export type Progress = 'NOT_PAID' | 'NOT_STARTED' | 'IN_PROGRESS' | 'NOT_FINISHED' | 'WAITING_FOR_SCORE' | 'NO_ANSWERS' | 'CONSENT_WITHDRAWN' | 'SCORED'

export interface Applicant {
  id: string
  /** Counted over all applicants of the job. Equal scores share a rank. */
  rank: number | null
  fullName: string
  appliedAt: string
  status: ApplicationStatus
  progress: Progress
  /** A partial score when the interview was not finished. */
  score: number | null
  levelReached: Level | null
}
export interface ApplicantPage { applicants: Applicant[]; total: number; page: number; pageSize: number }

export interface InterviewResult {
  score: number
  points: number
  maxPoints: number
  levelReached: Level | null
  finished: boolean
  questions: { id: string; skill: string; level: Level; answered: boolean; score: number; points: number; evidence: string }[]
}

/** One applicant, for recruiters. */
export interface ApplicationDetails {
  id: string
  job: { id: string; title: string }
  organizationName: string
  candidate: { fullName: string; email: string; phone: string | null; headline: string; location: string }
  appliedAt: string
  resumeName: string
  status: ApplicationStatus
  statusChange: { by: string | null; at: string } | null
  /** At most one for each status. */
  emails: StatusEmail[]
  progress: Progress
  interviewId: string | null
  result: InterviewResult | null
  /** The answers are saved, but scoring failed or never ran. */
  canScore: boolean
  /** What went wrong while the questions were prepared, for example an unreadable resume. */
  notes: string[]
}

/** One application, for its candidate. It has the status from the moment it is set, but never a score or rank. */
export interface OwnApplication {
  id: string
  jobId: string
  jobTitle: string
  organizationName: string
  appliedAt: string
  status: ApplicationStatus
  withdrawn: boolean
  /** Withdrawn, but storage has not confirmed the deletion yet. */
  deletionPending: boolean
  interview: { id: string; status: InterviewStatus; payment: PaymentState | null } | null
}
