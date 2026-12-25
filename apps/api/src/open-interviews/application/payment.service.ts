import { type Checkout, OPEN_INTERVIEW_PRICE } from '@app/contracts'
import type { Actor, Report } from '../../common/actor.js'
import type { InterviewService } from '../../interviews/application/interview.service.js'
import { OpenInterviewError } from '../domain/errors.js'
import { readEvent } from '../domain/webhook.js'
import type { OpenInterviewRepository, PaymentGateway, PaymentOutcome } from './ports.js'

/** Decides when an interview counts as paid. The browser's word alone is never enough. */
export class PaymentService {
  constructor(
    private readonly open: OpenInterviewRepository, private readonly gateway: PaymentGateway,
    private readonly interviews: Pick<InterviewService, 'deleteFiles'>, private readonly available: boolean, private readonly report: Report,
  ) {}

  /** Finds a payment whose confirmation got lost, or prepares the payment window. */
  async checkout(actor: Actor, id: string): Promise<Checkout> {
    const { paid, order, payer } = await this.open.payment(actor, id)
    if (paid || (order && (await this.findPayment(order.id)))) return { paid: true }
    if (!this.available) throw new OpenInterviewError('NOT_AVAILABLE')
    const { amount, currency } = order ?? OPEN_INTERVIEW_PRICE
    return {
      paid: false, keyId: this.gateway.keyId, orderId: order?.id ?? (await this.newOrder(id)), amount, currency,
      prefill: { name: payer.name, email: payer.email, contact: payer.phone ?? '' },
    }
  }

  /** The signed answer of the payment window. It is made for the order, and we fixed the amount of the order. */
  async confirm(actor: Actor, id: string, { paymentId, signature }: { paymentId: string; signature: string }): Promise<void> {
    const { paid, order } = await this.open.payment(actor, id)
    if (paid) return
    if (!order || !this.gateway.isCheckoutSigned(order.id, paymentId, signature)) throw new OpenInterviewError('PAYMENT_NOT_VERIFIED')
    this.watch(`payment ${paymentId}`, await this.open.markPaid(order.id, { id: paymentId, amount: order.amount, currency: order.currency }))
  }

  /** Fails only when repeating can help or the sender is not Razorpay: Razorpay repeats a failed event for a day. */
  async webhook(raw: Buffer, signature: string, eventId: string): Promise<void> {
    if (!this.gateway.isWebhookSigned(raw, signature)) throw new OpenInterviewError('WEBHOOK_REFUSED')
    let event
    try {
      event = readEvent(raw)
    } catch {
      // The reason could quote personal data.
      this.report(`Could not read payment event ${eventId}`, new Error('unexpected content'))
      return
    }
    if (!event) return
    const { outcome, closedInterviewId } = await this.open.takeEvent(eventId, event)
    this.watch(`payment ${event.paymentId}`, outcome)
    // If this fails, the files go when the candidate opens the dashboard.
    if (closedInterviewId) await this.interviews.deleteFiles(closedInterviewId).catch((e: unknown) => this.report(`Could not delete the files of refunded interview ${closedInterviewId}`, e))
  }

  private async newOrder(interviewId: string): Promise<string> {
    try {
      const id = await this.gateway.createOrder({ interviewId, ...OPEN_INTERVIEW_PRICE })
      return await this.open.saveOrder(interviewId, { id, ...OPEN_INTERVIEW_PRICE })
    } catch (error) {
      this.report(`Could not create the order for interview ${interviewId}`, error)
      throw new OpenInterviewError('PAYMENT_UNAVAILABLE')
    }
  }

  private async findPayment(orderId: string): Promise<boolean> {
    try {
      for (const payment of await this.gateway.received(orderId)) {
        const outcome = await this.open.markPaid(orderId, payment)
        this.watch(`payment ${payment.id}`, outcome)
        if (outcome === 'PAID') return true
      }
    } catch (error) {
      // Razorpay does not take a second payment for a paid order.
      this.report(`Could not look for payments of order ${orderId}`, error)
    }
    return false
  }

  /** Someone paid and got nothing: the owner has to look at it. */
  private watch(about: string, outcome: PaymentOutcome): void {
    if (outcome === 'CLOSED' || outcome === 'UNKNOWN_ORDER' || outcome === 'WRONG_AMOUNT') this.report(`Check ${about} by hand`, new Error(outcome))
  }
}
