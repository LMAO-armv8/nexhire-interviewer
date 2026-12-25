import { z } from 'zod'

export interface PaymentEvent { kind: 'PAID' | 'REFUNDED'; orderId: string; paymentId: string; amount: number; currency: string }

/** Only these fields are read. The rest, for example about the card, is neither stored nor logged. */
const payment = z.object({
  id: z.string(), order_id: z.string().nullable(), amount: z.number().int(), currency: z.string(), status: z.string(), refund_status: z.string().nullish(),
})
const body = z.object({ event: z.string(), payload: z.object({ payment: z.object({ entity: payment }).optional() }) })

/** Null for events that change nothing here, for example a partial refund. */
export function readEvent(raw: Buffer): PaymentEvent | null {
  const { event, payload } = body.parse(JSON.parse(raw.toString('utf8')))
  const entity = payload.payment?.entity
  if (!entity || entity.order_id === null) return null
  const about = { orderId: entity.order_id, paymentId: entity.id, amount: entity.amount, currency: entity.currency }
  if (event === 'order.paid') return { kind: 'PAID', ...about }
  if (event === 'refund.processed' && entity.refund_status === 'full') return { kind: 'REFUNDED', ...about }
  return null
}
