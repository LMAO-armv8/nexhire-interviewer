import { createHmac, timingSafeEqual } from 'node:crypto'

/** Razorpay signs with HMAC SHA256 and sends the result as hex. */
export function isSigned(content: string | Buffer, signature: string, secret: string): boolean {
  const expected = createHmac('sha256', secret).update(content).digest()
  const given = Buffer.from(signature, 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** What the payment window signs. The order must come from our database, never from the browser. */
export const checkoutContent = (orderId: string, paymentId: string) => `${orderId}|${paymentId}`
