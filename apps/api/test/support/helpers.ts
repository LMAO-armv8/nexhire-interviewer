import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { API_PORT, readStackEnv } from './global-setup.js'

export const env = readStackEnv()
export const PASSWORD = 'Correct-horse-42'
export const NEW_PASSWORD = 'Different-horse-77'
export const admin = new pg.Pool({ connectionString: env.TEST_ADMIN_DATABASE_URL, max: 3 })
export const uniqueEmail = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`

type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Reply { status: number; body: Json; headers: Headers }

/** A browser-like client: keeps cookies and sends the web origin. */
export class Client {
  readonly cookies = new Map<string, string>()
  setCookies: string[] = []
  constructor(private readonly base = `http://127.0.0.1:${API_PORT}/api/v1`) {}
  readonly ip = `10.${rand()}.${rand()}.${rand()}`

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        origin: env.WEB_ORIGIN!, 'x-forwarded-for': this.ip, 'content-type': 'application/json',
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    this.setCookies = res.headers.getSetCookie()
    for (const c of this.setCookies) {
      const [pair] = c.split(';')
      const [name, value] = [pair!.slice(0, pair!.indexOf('=')), pair!.slice(pair!.indexOf('=') + 1)]
      if (value) this.cookies.set(name, value)
      else this.cookies.delete(name)
    }
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers }
  }
  get = (path: string) => this.send('GET', path)
  post = (path: string, body: unknown = {}) => this.send('POST', path, body)
  patch = (path: string, body: unknown) => this.send('PATCH', path, body)
}
const rand = () => Math.floor(Math.random() * 254) + 1

export async function mailCount(to: string): Promise<number> {
  const { messages } = (await (await fetch(`${env.TEST_MAIL_URL}/api/v1/messages`)).json())
  return messages.filter((m: Json) => m.To.some((t: Json) => t.Address === to)).length
}

interface Mail { From: string; ReplyTo: string; Subject: string; HTML: string; Text: string }
/** The emails to this address whose subject starts like this. */
export async function mailsTo(to: string, subject: string): Promise<Mail[]> {
  const { messages } = await (await fetch(`${env.TEST_MAIL_URL}/api/v1/messages?limit=500`)).json() as { messages: { ID: string; To: { Address: string }[]; Subject: string }[] }
  const hits = messages.filter((m) => m.To.some((t) => t.Address === to) && m.Subject.startsWith(subject))
  return Promise.all(hits.map(async (m) => (await fetch(`${env.TEST_MAIL_URL}/api/v1/message/${m.ID}`)).json()))
}
/** Makes the stand-in for Resend refuse every email, or accept again. */
export const refuseMail = (on: boolean) => fetch(`${env.TEST_MAIL_URL}/resend/${on ? 'refuse' : 'accept'}`, { method: 'POST' })

/** Reads a real email that Supabase Auth sent and returns the link in it. */
export async function linkFromMail(to: string, subject: string): Promise<{ url: URL; tokenHash: string }> {
  for (let i = 0; i < 60; i++) {
    const { messages } = (await (await fetch(`${env.TEST_MAIL_URL}/api/v1/messages`)).json())
    const hit = messages.find((m: Json) => m.Subject === subject && m.To.some((t: Json) => t.Address === to))
    if (hit) {
      const mail = (await (await fetch(`${env.TEST_MAIL_URL}/api/v1/message/${hit.ID}`)).json())
      const url = new URL(/href="([^"]+)"/.exec(mail.HTML)![1]!.replaceAll('&amp;', '&'))
      return { url, tokenHash: url.searchParams.get('token_hash')! }
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`No "${subject}" email for ${to}`)
}

export async function newCandidate(label = 'candidate') {
  const email = uniqueEmail(label)
  const client = new Client()
  const reg = await client.post('/auth/candidate/register', { fullName: 'Asha Rao', email, password: PASSWORD, confirmPassword: PASSWORD })
  if (reg.status !== 202) throw new Error(`register: ${JSON.stringify(reg.body)}`)
  const { tokenHash } = await linkFromMail(email, 'Confirm your email')
  const ver = await client.post('/auth/candidate/verify-email', { tokenHash })
  if (ver.status !== 200) throw new Error(`verify: ${JSON.stringify(ver.body)}`)
  const login = await client.post('/auth/candidate/login', { email, password: PASSWORD })
  if (login.status !== 200) throw new Error(`login: ${JSON.stringify(login.body)}`)
  return { client, email, id: login.body.user.id as string }
}

export async function acceptInvite(email: string) {
  const client = new Client()
  const { tokenHash } = await linkFromMail(email, 'Set up your account')
  const set = await client.post('/auth/admin/setup-password', { tokenHash, password: PASSWORD, confirmPassword: PASSWORD })
  if (set.status !== 204) throw new Error(`setup: ${JSON.stringify(set.body)}`)
  const login = await client.post('/auth/admin/login', { email, password: PASSWORD })
  if (login.status !== 200) throw new Error(`login: ${JSON.stringify(login.body)}`)
  return { client, email, id: login.body.user.id as string }
}
