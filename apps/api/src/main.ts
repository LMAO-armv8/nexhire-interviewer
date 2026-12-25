import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { NextFunction, Request, Response } from 'express'
import helmet from 'helmet'
import { AppModule } from './app.module.js'
import { ENV, type Env } from './config/env.js'
import { visitorAddress } from './security/visitor-address.js'

// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- NestJS documents a plain object here
const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] })
const env = app.get<Env>(ENV)

app.set('trust proxy', env.TRUST_PROXY_HOPS)
app.use(visitorAddress(env.FORWARDER_KEY))
app.use(helmet())
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})
app.useBodyParser('json', { limit: '32kb' })
app.setGlobalPrefix('api/v1')
app.enableShutdownHooks()
// No CORS: browsers reach the API through the web app on the same origin.
await app.listen(env.PORT)
