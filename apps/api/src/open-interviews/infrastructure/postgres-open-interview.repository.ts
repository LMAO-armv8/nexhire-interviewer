import type { InterviewStatus } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { type DatabaseService, only } from '../../database/database.service.js'
import type { OpenInterviewRepository, OpenPayment, OwnOpenInterviewRecord, PaymentOutcome } from '../application/ports.js'
import { OpenInterviewError, type OpenInterviewErrorCode } from '../domain/errors.js'
import type { PaymentEvent } from '../domain/webhook.js'

interface OwnRow { id: string; status: InterviewStatus; created_at: Date; withdrawn_at: Date | null; files_deleted_at: Date | null; paid: boolean; refunded: boolean }
interface PaymentRow { order_id: string | null; amount: number; currency: string; paid: boolean; full_name: string; email: string; phone: string | null }

export class PostgresOpenInterviewRepository implements OpenInterviewRepository {
  constructor(private readonly db: DatabaseService) {}

  async own(actor: Actor): Promise<OwnOpenInterviewRecord[]> {
    return (await this.db.asUser(actor, (query) => query<OwnRow>(
      `select i.id, i.status, i.created_at, i.withdrawn_at, i.files_deleted_at, p.paid_at is not null as paid, p.refunded_at is not null as refunded
       from public.interviews i left join public.interview_payments p on p.interview_id = i.id
       where i.open_interview_id is not null order by i.created_at desc, i.id`))).map((r) => ({
      id: r.id, status: r.status, createdAt: r.created_at, withdrawnAt: r.withdrawn_at, filesDeletedAt: r.files_deleted_at, paid: r.paid, refunded: r.refunded,
    }))
  }

  start(actor: Actor, interviewId: string, resumeId: string, resumeName: string): Promise<string> {
    return this.value('select app_private.start_open_interview($1, $2, $3, $4) as v', [actor.id, interviewId, resumeId, resumeName])
  }

  replaceResume(actor: Actor, interviewId: string, resumeId: string, resumeName: string): Promise<string> {
    return this.value('select app_private.replace_open_resume($1, $2, $3, $4) as v', [actor.id, interviewId, resumeId, resumeName])
  }

  async payment(actor: Actor, interviewId: string): Promise<OpenPayment> {
    const r = only(await this.call<PaymentRow>('select * from app_private.get_open_payment($1, $2)', [actor.id, interviewId]))
    return {
      paid: r.paid, order: r.order_id === null ? null : { id: r.order_id, amount: r.amount, currency: r.currency },
      payer: { name: r.full_name, email: r.email, phone: r.phone },
    }
  }

  saveOrder(interviewId: string, { id, amount, currency }: { id: string; amount: number; currency: string }): Promise<string> {
    return this.value('select app_private.save_payment_order($1, $2, $3, $4) as v', [interviewId, id, amount, currency])
  }

  markPaid(orderId: string, { id, amount, currency }: { id: string; amount: number; currency: string }): Promise<PaymentOutcome> {
    return this.value('select app_private.mark_order_paid($1, $2, $3, $4) as v', [orderId, id, amount, currency])
  }

  async takeEvent(eventId: string, { kind, orderId, paymentId, amount, currency }: PaymentEvent): Promise<{ outcome: PaymentOutcome; closedInterviewId: string | null }> {
    const r = only(await this.call<{ outcome: PaymentOutcome; closed_interview_id: string | null }>(
      'select * from app_private.take_payment_event($1, $2, $3, $4, $5, $6)', [eventId, kind, orderId, paymentId, amount, currency]))
    return { outcome: r.outcome, closedInterviewId: r.closed_interview_id }
  }

  async checkScoring(actor: Actor, interviewId: string): Promise<void> {
    await this.call('select app_private.check_open_scoring($1, $2)', [actor.id, interviewId])
  }

  private async value<T extends string>(text: string, values: unknown[]): Promise<T> {
    return only(await this.call<{ v: T }>(text, values)).v
  }

  private call<T extends object>(text: string, values: unknown[]): Promise<T[]> {
    return this.db.system<T>(text, values, (code) => new OpenInterviewError(code as OpenInterviewErrorCode))
  }
}
