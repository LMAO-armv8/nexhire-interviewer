import { createHash, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import type { NextFunction, Request, Response } from 'express'

const digest = (value: string) => createHash('sha256').update(value).digest()

/**
 * Behind our own domain the last proxy is Cloudflare, so its address would stand for every visitor.
 * The forwarder names the visitor. Only its key makes that name count: the Cloud Run address stays public.
 */
export const visitorAddress = (key: string | undefined) => (req: Request, _res: Response, next: NextFunction): void => {
  const given = req.get('x-forwarder-key')
  const address = req.get('x-visitor-address')
  if (key && given && address && isIP(address) && timingSafeEqual(digest(given), digest(key))) req.headers['x-forwarded-for'] = address
  next()
}
