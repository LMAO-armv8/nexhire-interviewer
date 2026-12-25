import { readFileSync } from 'node:fs'
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common'
import pg from 'pg'
import type { AuthUser } from '../common/request.js'
import { ENV, type Env } from '../config/env.js'

export type Query = <T extends pg.QueryResultRow>(text: string, values?: unknown[]) => Promise<T[]>

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly pool: pg.Pool

  constructor(@Inject(ENV) env: Env) {
    this.pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: env.DATABASE_POOL_SIZE,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10_000,
      ssl: env.DATABASE_CA_CERT ? { ca: readFileSync(env.DATABASE_CA_CERT, 'utf8'), rejectUnauthorized: true } : undefined,
    })
    this.pool.on('error', (e) => new Logger('Database').error(`Idle connection failed: ${e.message}`))
  }

  /**
   * Calls app_private functions. The connection role has no table access.
   * `toError` turns a code raised by the function into the error of a feature.
   */
  async system<T extends pg.QueryResultRow>(text: string, values: unknown[] = [], toError?: (code: string) => Error): Promise<T[]> {
    try {
      return (await this.pool.query<T>(text, values)).rows
    } catch (error) {
      const code = raisedCode(error)
      throw code !== null && toError ? toError(code) : error
    }
  }

  /** Runs queries as the signed-in user, so Row Level Security applies. */
  async asUser<R>(user: Pick<AuthUser, 'authUserId' | 'sessionId'>, work: (query: Query) => Promise<R>): Promise<R> {
    const client = await this.pool.connect()
    let broken = false
    try {
      await client.query('begin')
      await client.query('set local role authenticated')
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: user.authUserId, role: 'authenticated', session_id: user.sessionId }),
      ])
      const result = await work(async (text, values = []) => (await client.query(text, values)).rows as never)
      await client.query('commit')
      return result
    } catch (error) {
      await client.query('rollback').catch(() => { broken = true })
      throw error
    } finally {
      // Never return a connection to the pool if its role could not be reset.
      client.release(broken)
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
  }
}

/** The row of a query that always returns one. */
export function only<T>(rows: T[]): T {
  const [row] = rows
  if (row === undefined) throw new Error('The database returned no row')
  return row
}

/** Code raised by a database function, for example USER_NOT_FOUND. */
export const raisedCode = (error: unknown): string | null =>
  error instanceof pg.DatabaseError && error.code === 'P0001' ? error.message : null

export const isUniqueViolation = (error: unknown): boolean => error instanceof pg.DatabaseError && error.code === '23505'
