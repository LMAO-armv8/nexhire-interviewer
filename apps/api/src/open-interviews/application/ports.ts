import type { ApplicationStatus, OpenEmailStatus, OwnOpenInterview, TalentDetails, TalentPage } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import type { PaymentEvent } from '../domain/webhook.js'

export interface OwnOpenInterviewRecord extends Omit<OwnOpenInterview, 'createdAt' | 'deletionPending'> {
  createdAt: Date
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
}

/** `order` is null until the candidate wants to pay for the first time. */
export interface OpenPayment {
  paid: boolean
  order: { id: string; amount: number; currency: string } | null
  payer: { name: string; email: string; phone: string | null }
}

/** CLOSED: paid, but the interview can no longer start. UNKNOWN_ORDER and WRONG_AMOUNT change nothing. */
export type PaymentOutcome = 'PAID' | 'CLOSED' | 'UNKNOWN_ORDER' | 'WRONG_AMOUNT' | 'REFUNDED' | 'REPEATED'

export interface OpenInterviewRepository {
  own(actor: Actor): Promise<OwnOpenInterviewRecord[]>
  /** Returns the unfinished interview of this candidate if there is one, and else the new one. */
  start(actor: Actor, interviewId: string, resumeId: string, resumeName: string): Promise<string>
  /** Returns the id of the old resume. Fails once there are questions. */
  replaceResume(actor: Actor, interviewId: string, resumeId: string, resumeName: string): Promise<string>
  /** Fails unless this candidate may still take the interview. */
  payment(actor: Actor, interviewId: string): Promise<OpenPayment>
  /** Returns the order that counts: the first one of the interview. */
  saveOrder(interviewId: string, order: { id: string; amount: number; currency: string }): Promise<string>
  /** Only after a check that the payment is real. */
  markPaid(orderId: string, payment: { id: string; amount: number; currency: string }): Promise<PaymentOutcome>
  /** Each event has an effect once. Names the interview if it is closed. */
  takeEvent(eventId: string, event: PaymentEvent): Promise<{ outcome: PaymentOutcome; closedInterviewId: string | null }>
  /** Fails unless the answers are saved and nobody is scoring them. */
  checkScoring(actor: Actor, interviewId: string): Promise<void>
}

export interface TalentRepository {
  list(actor: Actor, skill: string, page: number): Promise<TalentPage>
  /** Null for anyone but recruiters, and until there is a score. */
  find(actor: Actor, interviewId: string): Promise<(TalentDetails & { resumeId: string }) | null>
  setStatus(actor: Actor, interviewId: string, organizationId: string, status: ApplicationStatus, ip: string | null): Promise<void>
  /** The email about this status, to be sent now. Null when it was sent or is being sent. */
  takeStatusEmail(actor: Actor, interviewId: string, organizationId: string, status: OpenEmailStatus): Promise<{ id: string; to: string; replyTo: string | null; candidateName: string; organizationName: string } | null>
  finishStatusEmail(emailId: string, sent: boolean): Promise<void>
  /** Fails if the entry cannot be stored. */
  logResumeOpened(actor: Actor, interviewId: string, ip: string | null): Promise<void>
}

export interface PaymentGateway {
  readonly keyId: string
  createOrder(order: { interviewId: string; amount: number; currency: string }): Promise<string>
  /** Payments of this order that Razorpay has received and not paid back. */
  received(orderId: string): Promise<{ id: string; amount: number; currency: string }[]>
  isCheckoutSigned(orderId: string, paymentId: string, signature: string): boolean
  isWebhookSigned(raw: Buffer, signature: string): boolean
}
