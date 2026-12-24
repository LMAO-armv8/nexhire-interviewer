import { Inject, Injectable } from '@nestjs/common'
import type { CookieOptions, Request, Response } from 'express'
import { ENV, type Env } from '../config/env.js'

const REFRESH_DAYS = 7

export interface TokenPair { access_token: string; refresh_token: string; expires_in: number }

/** Session tokens live only in httpOnly cookies, out of reach of page scripts. */
@Injectable()
export class SessionCookies {
  private readonly accessName: string
  private readonly refreshName: string
  private readonly base: CookieOptions

  constructor(@Inject(ENV) env: Env) {
    const secure = env.WEB_ORIGIN.startsWith('https://')
    // __Host- and __Secure- make browsers refuse the cookie without HTTPS.
    this.accessName = secure ? '__Host-access' : 'access'
    this.refreshName = secure ? '__Secure-refresh' : 'refresh'
    this.base = { httpOnly: true, secure, sameSite: 'lax' }
  }

  read(req: Request): { access?: string; refresh?: string } {
    const jar = parseCookies(req.headers.cookie)
    return { access: jar.get(this.accessName), refresh: jar.get(this.refreshName) }
  }

  set(res: Response, session: TokenPair): void {
    res.cookie(this.accessName, session.access_token, { ...this.base, path: '/', maxAge: session.expires_in * 1000 })
    res.cookie(this.refreshName, session.refresh_token, { ...this.base, path: '/api/v1/auth', maxAge: REFRESH_DAYS * 86_400_000 })
  }

  clear(res: Response): void {
    res.clearCookie(this.accessName, { ...this.base, path: '/' })
    res.clearCookie(this.refreshName, { ...this.base, path: '/api/v1/auth' })
  }
}

function parseCookies(header = ''): Map<string, string> {
  const jar = new Map<string, string>()
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 1) continue
    try { jar.set(part.slice(0, eq).trim(), decodeURIComponent(part.slice(eq + 1).trim())) } catch { /* malformed value */ }
  }
  return jar
}
