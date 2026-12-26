import type { InterviewResult } from './application.js'
import type { InterviewStatus } from './interview.js'

/** JOB: for a job of an organization. OPEN: paid, without a job. */
export const INTERVIEW_TYPES = ['JOB', 'OPEN'] as const
export type InterviewType = (typeof INTERVIEW_TYPES)[number]

/** UNSCORED leaves out withdrawn interviews. NO_INTERVIEW: applicants without an interview, and people who only registered. */
export const PLATFORM_VIEWS = ['ALL', 'COMPLETED', 'IN_PROGRESS', 'PENDING', 'SCORED', 'UNSCORED', 'NO_INTERVIEW'] as const
export type PlatformView = (typeof PLATFORM_VIEWS)[number]

/** One line of the overview for platform admins. */
export interface PlatformInterview {
  /** Of the interview, or else of the application or the candidate. */
  id: string
  interviewId: string | null
  candidate: { fullName: string; email: string }
  /** Null without a job. */
  organization: { id: string; name: string } | null
  jobTitle: string | null
  /** Null for a candidate who only registered. */
  type: InterviewType | null
  /** Null when there is no interview. */
  status: InterviewStatus | null
  score: number | null
  /** False: the score is partial. */
  finished: boolean | null
  createdAt: string
  completedAt: string | null
}

export interface PlatformInterviewCounts { interviews: number; completed: number; inProgress: number; pending: number; scored: number }
export interface PlatformInterviewPage {
  entries: PlatformInterview[]
  /** How many match the filters, in each view. */
  counts: Record<PlatformView, number>
  /** Without filters. The one with the id null has the interviews without a job. */
  organizations: ({ id: string | null; name: string | null } & PlatformInterviewCounts)[]
  page: number
  pageSize: number
}

/** The points of one interview, without the reasons. */
export type PlatformResult = Omit<InterviewResult, 'questions'> & { questions: Omit<InterviewResult['questions'][number], 'evidence'>[] }
