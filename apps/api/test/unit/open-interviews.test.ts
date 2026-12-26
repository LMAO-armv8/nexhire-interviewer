import { createHmac } from 'node:crypto'
import { CONSENT_TEXTS, OPEN_CONSENT_TEXTS } from '@app/contracts'
import { describe, expect, it } from 'vitest'
import { checkoutContent, isSigned } from '../../src/open-interviews/domain/signature.js'
import { readEvent } from '../../src/open-interviews/domain/webhook.js'

describe('Signatures', () => {
  // The rule on Razorpay's page: hmac_sha256(order_id + "|" + razorpay_payment_id, secret), as hex.
  const signature = createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex')
  it('accepts the right one only', () => {
    expect(isSigned(checkoutContent('order_1', 'pay_1'), signature, 'secret')).toBe(true)
    expect(isSigned(checkoutContent('order_2', 'pay_1'), signature, 'secret')).toBe(false)
    expect(isSigned(checkoutContent('order_1', 'pay_2'), signature, 'secret')).toBe(false)
    expect(isSigned(checkoutContent('order_1', 'pay_1'), signature, 'other')).toBe(false)
  })
  it.each(['', 'zz', signature.slice(0, 62), `${signature}00`, `${signature.slice(0, 63)}g`])('refuses "%s"', (wrong) => {
    expect(isSigned(checkoutContent('order_1', 'pay_1'), wrong, 'secret')).toBe(false)
  })
})

describe('Payment events', () => {
  const payment = { id: 'pay_1', order_id: 'order_1', amount: 29900, currency: 'INR', status: 'captured', refund_status: null, card: { name: 'Asha' } }
  const event = (name: string, change = {}) => readEvent(Buffer.from(JSON.stringify({ event: name, payload: { payment: { entity: { ...payment, ...change } } } })))
  const about = { orderId: 'order_1', paymentId: 'pay_1', amount: 29900, currency: 'INR' }

  it('keep only the ids and the amount', () => {
    expect(event('order.paid')).toEqual({ kind: 'PAID', ...about })
    expect(event('refund.processed', { refund_status: 'full' })).toEqual({ kind: 'REFUNDED', ...about })
  })
  it('that change nothing are left out', () => {
    for (const e of [event('refund.processed', { refund_status: 'partial' }), event('refund.created', { refund_status: 'full' }), event('payment.failed'), event('order.paid', { order_id: null })]) expect(e).toBeNull()
    expect(readEvent(Buffer.from('{"event":"payout.processed","payload":{}}'))).toBeNull()
  })
  it('that cannot be read are refused', () => {
    for (const body of ['', '[]', '{"event":"order.paid"}']) expect(() => readEvent(Buffer.from(body))).toThrow()
  })
})

it('the version of a consent text says which kind of interview it is for', () => {
  expect(OPEN_CONSENT_TEXTS.every((t) => t.version.startsWith('open-'))).toBe(true)
  expect(CONSENT_TEXTS.some((t) => t.version.startsWith('open-'))).toBe(false)
  // The database opens recordings to platform admins by this date.
  for (const { version, points } of [...CONSENT_TEXTS, ...OPEN_CONSENT_TEXTS]) {
    expect(points.some((p) => p.includes('administrators of this platform')), version).toBe(version.replace('open-', '') >= '2026-12-30')
  }
  // The owner wants no names of outside companies.
  expect(JSON.stringify(OPEN_CONSENT_TEXTS)).not.toMatch(/livekit|groq|soniox|google|supabase|razorpay/i)
})
