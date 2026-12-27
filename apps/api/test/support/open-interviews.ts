import { CURRENT_OPEN_CONSENT } from '@app/contracts'
import { admin, type Client, env, type Reply } from './helpers.js'
import { pdf } from './interviews.js'

export interface SignedEvent { body: string; headers: Record<string, string> }
interface Paid { paymentId: string; signature: string; event: SignedEvent }

const control = async <T>(name: string, body: unknown): Promise<T> => (await fetch(`${env.TEST_PAYMENTS_URL}/control/${name}`, { method: 'POST', body: JSON.stringify(body) })).json() as Promise<T>
/** What happens in the payment window. The amount and status let a test make a wrong payment. */
export const payAtRazorpay = (orderId: string, change: { amount?: number; status?: string } = {}) => control<Paid>('pay', { orderId, ...change })
/** What the owner does in the dashboard of Razorpay. */
export const refundAtRazorpay = async (paymentId: string, amount?: number) => (await control<{ event: SignedEvent }>('refund', { paymentId, amount })).event
export const razorpayDown = (down: boolean) => control('down', { down })
export const ordersAtRazorpay = () => control<{ id: string; amount: number; notes: { interview_id: string } }[]>('orders', {})

/** Razorpay sends no origin and no cookies. */
export async function deliver({ body, headers }: SignedEvent, base = 'http://127.0.0.1:4100/api/v1'): Promise<number> {
  return (await fetch(`${base}/payments/webhook`, { method: 'POST', headers, body })).status
}

export async function uploaded(client: Client, file: Buffer = pdf('Skills: SQL, Python, Kafka, Go')): Promise<{ uploadId: string; fileName: string }> {
  const { uploadId, upload } = (await client.post('/candidate/resume-uploads', { kind: 'pdf' })).body
  const put = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: new Uint8Array(file) })
  if (!put.ok) throw new Error(`upload: ${put.status}`)
  return { uploadId, fileName: 'Asha Rao.pdf' }
}
export const startOpen = async (client: Client, file?: Buffer): Promise<Reply> => client.post('/candidate/open-interviews', await uploaded(client, file))
export const agreeOpen = (client: Client, id: string) => client.post(`/interviews/${id}/consent`, { version: CURRENT_OPEN_CONSENT.version })

/** Started and agreed to, with an order. */
export async function ordered(client: Client, file?: Buffer): Promise<{ id: string; orderId: string }> {
  const { id } = (await startOpen(client, file)).body
  await agreeOpen(client, id)
  const { body } = await client.post(`/open-interviews/${id}/checkout`)
  return { id, orderId: body.orderId }
}
/** Pays for an interview that was agreed to, with or without a job. */
export async function pay(client: Client, id: string): Promise<string> {
  const { paymentId, signature } = await payAtRazorpay((await client.post(`/open-interviews/${id}/checkout`)).body.orderId)
  const { status } = await client.post(`/open-interviews/${id}/payment`, { paymentId, signature })
  if (status !== 204) throw new Error(`payment: ${status}`)
  return paymentId
}
export async function paidOpen(client: Client, file?: Buffer): Promise<{ id: string; paymentId: string }> {
  const { id, orderId } = await ordered(client, file)
  const { paymentId, signature } = await payAtRazorpay(orderId)
  const { status } = await client.post(`/open-interviews/${id}/payment`, { paymentId, signature })
  if (status !== 204) throw new Error(`payment: ${status}`)
  return { id, paymentId }
}
export const paymentOf = async (interviewId: string) =>
  (await admin.query('select order_id, payment_id, paid_at is not null as paid, refunded_at is not null as refunded from public.interview_payments where interview_id = $1', [interviewId])).rows[0]
