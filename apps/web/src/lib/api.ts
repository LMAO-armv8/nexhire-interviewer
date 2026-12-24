export type { Role, SessionUser } from '@app/contracts'

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}, readonly retryAfter?: number) {
    super(message)
  }
}

interface ErrorBody { error?: { code?: string; message?: string; fields?: Record<string, string>; retryAfter?: number } }

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'OFFLINE', 'We could not reach the server. Check your connection and try again.')
  }
}

// One refresh at a time, shared by requests that fail together.
let refreshing: Promise<boolean> | null = null
const refresh = () => (refreshing ??= send('POST', '/auth/refresh').then((r) => r.ok, () => false).finally(() => { refreshing = null }))

/** Calls the API. Tokens stay in httpOnly cookies; this code never sees them. */
export async function api<T = void>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  let res = await send(method, path, body)
  if (res.status === 401 && !path.startsWith('/auth/') && (await refresh())) res = await send(method, path, body)
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null) as unknown
  if (res.ok) return data as T
  const e = (data as ErrorBody | null)?.error
  throw new ApiError(res.status, e?.code ?? 'UNKNOWN', e?.message ?? 'Something went wrong. Please try again.', e?.fields, e?.retryAfter)
}

export function messageOf(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  if (error.code !== 'RATE_LIMITED' || !error.retryAfter) return error.message
  const minutes = Math.ceil(error.retryAfter / 60)
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}
