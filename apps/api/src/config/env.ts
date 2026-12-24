import { z } from 'zod'

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional())

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().transform((v) => new URL(v).origin),
  SUPABASE_URL: z.url().transform((v) => v.replace(/\/+$/, '')),
  SUPABASE_SECRET_KEY: z.string().min(20),
  SUPABASE_JWT_SECRET: optional,
  DATABASE_URL: z.string().startsWith('postgres'),
  DATABASE_CA_CERT: optional,
  /** Without a bucket the API runs, but recording requests fail with a clear error. */
  STORAGE_BUCKET: optional,
  /** Local storage server for development and tests. Leave empty for Google Cloud. */
  STORAGE_ENDPOINT: z.preprocess((v) => (v === '' ? undefined : v), z.url().transform((v) => v.replace(/\/+$/, '')).optional()),
  /** How long no part may arrive before an unfinished recording counts as over. */
  RECORDING_QUIET_SECONDS: z.coerce.number().int().min(1).default(120),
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
  return result.data
}
