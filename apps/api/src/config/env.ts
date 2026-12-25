import { z } from 'zod'

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional())
const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.url().transform((v) => v.replace(/\/+$/, '')).optional())

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().transform((v) => new URL(v).origin),
  SUPABASE_URL: z.url().transform((v) => v.replace(/\/+$/, '')),
  SUPABASE_SECRET_KEY: z.string().min(20),
  SUPABASE_JWT_SECRET: optional,
  DATABASE_URL: z.string().startsWith('postgres'),
  DATABASE_CA_CERT: optional,
  /** Connections of one API process. All processes together must fit the database's limit. */
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  /** Without a bucket the API runs, but recording requests fail with a clear error. */
  STORAGE_BUCKET: optional,
  /** Local storage server for development and tests. Leave empty for Google Cloud. */
  STORAGE_ENDPOINT: optionalUrl,
  /** Without these the API runs, but preparing, joining and scoring fail with a clear error. */
  ENGINE_URL: optionalUrl,
  INTERNAL_API_SECRET: optional,
  LIVEKIT_URL: optionalUrl,
  LIVEKIT_API_KEY: optional,
  LIVEKIT_API_SECRET: optional,
  /** Must be the same for the engine. */
  LIVEKIT_AGENT_NAME: z.string().min(1).default('deepinterview-interviewer'),
  /** How long an interviewer may need to join a call. */
  INTERVIEWER_WAIT_SECONDS: z.coerce.number().int().min(1).default(60),
  /** How long no part may arrive before an unfinished recording counts as over. */
  RECORDING_QUIET_SECONDS: z.coerce.number().int().min(1).default(120),
  /** For emails to candidates about a decision. Without these they are reported as not sent. */
  RESEND_API_KEY: optional,
  MAIL_FROM: optional,
  /** Another address is only for tests. */
  RESEND_ENDPOINT: z.url().default('https://api.resend.com'),
  /** Lets candidates start and pay for interviews without a job. Those already paid work either way. */
  OPEN_INTERVIEWS: z.enum(['on', 'off']).default('off'),
  /** Without these the API runs, but paying fails with a clear error. */
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  /** Another address is only for tests. */
  RAZORPAY_ENDPOINT: z.url().default('https://api.razorpay.com/v1'),
  /** Shared with the forwarder of our own domain, infra/cloudflare. Without it nobody can name a visitor's address. */
  FORWARDER_KEY: optional,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
})

export type Env = z.infer<typeof schema>
export const ENV = Symbol('ENV')

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source)
  if (!result.success) {
    // Names only. Values may be secrets.
    const names = [...new Set(result.error.issues.map((i) => i.path.join('.')))].join(', ')
    throw new Error(`Missing or invalid environment variables: ${names}`)
  }
  if (result.data.NODE_ENV === 'production' && !result.data.WEB_ORIGIN.startsWith('https://')) {
    throw new Error('WEB_ORIGIN must use https in production')
  }
  if (result.data.NODE_ENV === 'production' && result.data.STORAGE_ENDPOINT) {
    throw new Error('STORAGE_ENDPOINT is only for local use')
  }
  if (result.data.NODE_ENV === 'production' && result.data.RESEND_ENDPOINT !== 'https://api.resend.com') {
    throw new Error('RESEND_ENDPOINT is only for local use')
  }
  if (result.data.NODE_ENV === 'production' && result.data.RAZORPAY_ENDPOINT !== 'https://api.razorpay.com/v1') {
    throw new Error('RAZORPAY_ENDPOINT is only for local use')
  }
  return result.data
}
