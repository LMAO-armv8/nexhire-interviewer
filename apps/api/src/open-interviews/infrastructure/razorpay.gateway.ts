import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Report } from '../../common/actor.js'
import { missingSettings } from '../../live/settings.js'
import type { PaymentGateway } from '../application/ports.js'
import { checkoutContent, isSigned } from '../domain/signature.js'

interface Settings { RAZORPAY_KEY_ID?: string; RAZORPAY_KEY_SECRET?: string; RAZORPAY_WEBHOOK_SECRET?: string; RAZORPAY_ENDPOINT: string }

const orderAnswer = z.object({ id: z.string().min(1) })
const paymentsAnswer = z.object({ items: z.array(z.object({ id: z.string(), amount: z.number().int(), currency: z.string(), status: z.string() })) })

/** Without its settings the API runs, and paying fails with a clear error. */
export class RazorpayGateway implements PaymentGateway {
  constructor(private readonly settings: Settings, private readonly report: Report) {}

  get keyId(): string { return this.setting('RAZORPAY_KEY_ID') }

  /** Without a payment an order costs nothing, so one that we could not store does no harm. */
  async createOrder({ interviewId, amount, currency }: { interviewId: string; amount: number; currency: string }): Promise<string> {
    return orderAnswer.parse(await this.ask('/orders', { amount, currency, receipt: randomUUID(), notes: { interview_id: interviewId } })).id
  }

  async received(orderId: string): Promise<{ id: string; amount: number; currency: string }[]> {
    return paymentsAnswer.parse(await this.ask(`/orders/${encodeURIComponent(orderId)}/payments`)).items.filter((p) => p.status === 'captured')
  }

  isCheckoutSigned(orderId: string, paymentId: string, signature: string): boolean {
    return isSigned(checkoutContent(orderId, paymentId), signature, this.setting('RAZORPAY_KEY_SECRET'))
  }

  isWebhookSigned(raw: Buffer, signature: string): boolean {
    return isSigned(raw, signature, this.setting('RAZORPAY_WEBHOOK_SECRET'))
  }

  private async ask(path: string, body?: unknown): Promise<unknown> {
    const login = Buffer.from(`${this.setting('RAZORPAY_KEY_ID')}:${this.setting('RAZORPAY_KEY_SECRET')}`).toString('base64')
    const response = await fetch(`${this.settings.RAZORPAY_ENDPOINT}${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Basic ${login}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`Razorpay answered ${response.status}`)
    return response.json()
  }

  private setting(name: 'RAZORPAY_KEY_ID' | 'RAZORPAY_KEY_SECRET' | 'RAZORPAY_WEBHOOK_SECRET'): string {
    const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = this.settings
    const value = this.settings[name]
    if (value === undefined) throw missingSettings(this.report, 'PAYMENT_NOT_CONFIGURED', 'Payment is not set up on this server.', { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET })
    return value
  }
}
