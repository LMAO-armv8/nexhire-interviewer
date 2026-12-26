import type { ApplicationStatus, InterviewResult } from './application.js'
import type { Level } from './assessment.js'
import type { InterviewStatus } from './interview.js'
import type { StatusEmail } from './status-email.js'

/** In paise. The server fixes the price, and each order keeps the one it was made with. */
export const OPEN_INTERVIEW_PRICE = { amount: 100, currency: 'INR' } as const
/** How the questions are chosen. Fewer skills in the resume get more questions each. */
export const OPEN_INTERVIEW_QUESTIONS = { skills: 3, questionsPerSkill: 2 } as const
export const inRupees = (paise: number): string => `${paise / 100} ${paise === 100 ? 'rupee' : 'rupees'}`

/** One interview without a job, for its candidate. */
export interface OwnOpenInterview {
  id: string
  status: InterviewStatus
  createdAt: string
  paid: boolean
  refunded: boolean
  /** Closed, but storage has not confirmed the deletion yet. */
  deletionPending: boolean
}
/** `available`: new ones can be started and paid. */
export interface OwnOpenInterviews { available: boolean; interviews: OwnOpenInterview[] }

/** What the payment window needs. The browser never sends an amount. */
export type Checkout =
  | { paid: true }
  | { paid: false; keyId: string; orderId: string; amount: number; currency: string; prefill: { name: string; email: string; contact: string } }

/** The decision of one organization. */
export interface TalentStatus { organizationId: string; organizationName: string; status: ApplicationStatus }

export interface TalentEntry {
  id: string
  fullName: string
  headline: string
  location: string
  completedAt: string
  skills: string[]
  score: number
  levelReached: Level | null
  finished: boolean
  /** Only of the recruiter's own organizations. */
  statuses: TalentStatus[]
}
/** Newest first. There is no rank, because the skills differ. */
export interface TalentPage { entries: TalentEntry[]; total: number; page: number; pageSize: number }

export interface TalentDecision extends TalentStatus {
  statusChange: { by: string | null; at: string } | null
  emails: StatusEmail[]
}
export interface TalentDetails {
  id: string
  candidate: { fullName: string; email: string; phone: string | null; headline: string; location: string }
  completedAt: string
  resumeName: string
  result: InterviewResult
  decisions: TalentDecision[]
}
