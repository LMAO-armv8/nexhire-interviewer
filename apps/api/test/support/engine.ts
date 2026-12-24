import { execFile, spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import type { Assessment } from '@app/contracts'
import { env } from './helpers.js'

/** The engine's own login. */
export const engine = new pg.Pool({ connectionString: env.TEST_ENGINE_DATABASE_URL, max: 2 })

/** A prepared interview, as the engine stores it. */
export async function prepared(interviewId: string, changes: Record<string, unknown> = {}): Promise<void> {
  await engine.query('insert into engine.sessions (id) values ($1)', [interviewId])
  await change(interviewId, { status: 'ready', context: '{"answers":[]}', ...changes })
}
export async function change(interviewId: string, changes: Record<string, unknown>): Promise<void> {
  const columns = Object.keys(changes)
  await engine.query(`update engine.sessions set ${columns.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1`, [interviewId, ...Object.values(changes)])
}
/** What the engine writes when scoring ends. */
export const scored = (interviewId: string, assessment: Assessment) => change(interviewId, { status: 'complete', scorecard: JSON.stringify({ assessment }) })

export const ENGINE_FOLDER = resolve(import.meta.dirname, '../../../../engine/apps/agent')

/** Runs tests of the engine and returns what they print, also when they fail. */
export async function engineTests(args: string[], settings: Record<string, string>): Promise<string> {
  const command = ['run', '--directory', ENGINE_FOLDER, '--no-sync', '--with', 'pytest-xdist==3.8.0', 'pytest', '-q', '--tb=short', ...args]
  const run = promisify(execFile)('uv', command, { env: { ...process.env, ...settings } })
  return (await run.catch((error: unknown) => error as { stdout: string })).stdout
}

const SERVICES = 'http://127.0.0.1:4201'

/** Runs the engine with its worker on our database. Only the language model, speech to text and voice are stand-ins. */
export async function startEngine(): Promise<{ breakModel(broken: boolean): Promise<void>; stop(): Promise<void> }> {
  const port = new URL(env.ENGINE_URL!).port
  const engine = spawn('uv', ['run', '--directory', ENGINE_FOLDER, '--no-sync', 'python', '-m', 'tests.programs', port, new URL(SERVICES).port], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, ...env, ENGINE_DATABASE_URL: env.TEST_ENGINE_DATABASE_URL, CV_ORIGINS: env.STORAGE_ENDPOINT },
  })
  const exit = new Promise<void>((done) => engine.once('exit', () => done()))
  await Promise.race([new Promise((done) => engine.stdout.once('data', done)), exit.then(() => { throw new Error('The engine did not start') })])
  return {
    breakModel: async (broken) => { await fetch(`${SERVICES}/control`, { method: 'POST', body: JSON.stringify({ broken }) }) },
    stop: () => { engine.stdin.end(); return exit },
  }
}
