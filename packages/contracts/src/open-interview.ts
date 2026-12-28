import type { InterviewStatus } from './interview.js'

/** In paise, with and without a job. The server fixes the price, and each order keeps the one it was made with. */
export const INTERVIEW_PRICE = { amount: 29_900, currency: 'INR' } as const
/** How the questions are chosen. Fewer skills in the resume get more questions each. */
export const OPEN_INTERVIEW_QUESTIONS = { skills: 3, questionsPerSkill: 2 } as const
export const inRupees = (paise: number): string => `${paise / 100} rupees`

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
