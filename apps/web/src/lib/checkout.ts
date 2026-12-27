import type { Checkout } from '@app/contracts'
import { ApiError } from './api'
import { BRAND } from './brand'

interface Answer { razorpay_payment_id: string; razorpay_signature: string }
interface Options { key: string; order_id: string; amount: number; currency: string; name: string; description: string; prefill: object; handler: (answer: Answer) => void; modal: { ondismiss: () => void } }
declare global { interface Window { Razorpay?: new (options: Options) => { open: () => void } } }

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

/** Only the payment page may load it, see next.config.ts. */
async function loadRazorpay(): Promise<NonNullable<Window['Razorpay']>> {
  if (!window.Razorpay) {
    await new Promise((done) => document.head.append(Object.assign(document.createElement('script'), { src: SCRIPT, onload: done, onerror: done })))
  }
  if (!window.Razorpay) throw new ApiError(0, 'CHECKOUT_BLOCKED', 'The payment window could not be loaded. Check your connection and turn off ad blockers for this page.')
  return window.Razorpay
}

/** Opens the payment window. Null when the candidate closes it. The API must check the answer. */
export async function payWith({ keyId, orderId, amount, currency, prefill }: Extract<Checkout, { paid: false }>, description: string): Promise<{ paymentId: string; signature: string } | null> {
  const Razorpay = await loadRazorpay()
  return new Promise((done) => new Razorpay({
    key: keyId, order_id: orderId, amount, currency, name: BRAND, description, prefill,
    handler: (a) => done({ paymentId: a.razorpay_payment_id, signature: a.razorpay_signature }),
    modal: { ondismiss: () => done(null) },
  }).open())
}
